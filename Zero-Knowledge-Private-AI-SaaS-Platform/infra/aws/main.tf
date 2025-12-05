# MPE Private-AI Infrastructure - AWS Nitro Enclaves
# Production-grade Terraform configuration

terraform {
  required_version = ">= 1.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.0"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.0"
    }
  }
}

# Provider configuration
provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "mpe-private-ai"
      Environment = var.environment
      ManagedBy   = "terraform"
      Owner       = var.org_name
    }
  }
}

# Variables
variable "aws_region" {
  description = "AWS region for deployment"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "Environment must be dev, staging, or prod."
  }
}

variable "org_name" {
  description = "Organization name for resource tagging"
  type        = string
  default     = "mpe-ai"
}

variable "cluster_name" {
  description = "EKS cluster name"
  type        = string
  default     = "mpe-private-ai-cluster"
}

variable "vpc_cidr" {
  description = "CIDR block for VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets"
  type        = list(string)
  default     = ["10.0.101.0/24", "10.0.102.0/24", "10.0.103.0/24"]
}

variable "database_subnet_cidrs" {
  description = "CIDR blocks for database subnets"
  type        = list(string)
  default     = ["10.0.51.0/24", "10.0.52.0/24", "10.0.53.0/24"]
}

variable "enclave_instance_types" {
  description = "EC2 instance types supporting Nitro Enclaves"
  type        = list(string)
  default     = ["m5.large", "m5.xlarge", "c5.xlarge", "c5.2xlarge"]
}

variable "min_enclave_nodes" {
  description = "Minimum number of enclave nodes"
  type        = number
  default     = 2
}

variable "max_enclave_nodes" {
  description = "Maximum number of enclave nodes for auto-scaling"
  type        = number
  default     = 10
}

variable "desired_enclave_nodes" {
  description = "Desired number of enclave nodes"
  type        = number
  default     = 3
}

# Data sources
data "aws_availability_zones" "available" {
  state = "available"
}

# VPC and networking
module "vpc" {
  source = "./modules/vpc"

  name = "${var.org_name}-${var.environment}-vpc"
  cidr = var.vpc_cidr

  azs             = slice(data.aws_availability_zones.available.names, 0, 3)
  private_subnets = var.private_subnet_cidrs
  public_subnets  = var.public_subnet_cidrs
  database_subnets = var.database_subnet_cidrs

  enable_nat_gateway = true
  enable_vpn_gateway = false
  enable_dns_hostnames = true
  enable_dns_support = true

  tags = {
    Name = "${var.org_name}-${var.environment}-vpc"
  }
}

# EKS cluster
module "eks" {
  source = "./modules/eks"

  cluster_name    = var.cluster_name
  cluster_version = "1.28"

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  # Cluster authentication
  enable_cluster_creator_admin_permissions = true

  # Fargate profiles for serverless components
  fargate_profiles = {
    control-plane = {
      name = "control-plane"
      selectors = [
        {
          namespace = "mpe-ai"
          labels = {
            Component = "control-plane"
          }
        }
      ]
    }
    inference-server = {
      name = "inference-server"
      selectors = [
        {
          namespace = "mpe-ai"
          labels = {
            Component = "inference-server"
          }
        }
      ]
    }
    audit-service = {
      name = "audit-service"
      selectors = [
        {
          namespace = "mpe-ai"
          labels = {
            Component = "audit-service"
          }
        }
      ]
    }
  }

  # Managed node groups for enclave runtime
  managed_node_groups = {
    enclave-nodes = {
      name = "enclave-nodes-${var.environment}"

      instance_types = var.enclave_instance_types
      capacity_type  = "SPOT"  # Use spot instances for cost optimization

      min_size     = var.min_enclave_nodes
      max_size     = var.max_enclave_nodes
      desired_size = var.desired_enclave_nodes

      k8s_labels = {
        Component = "enclave-runtime"
        TEE-Type  = "nitro-enclave"
      }

      taint = [{
        key    = "mpe.ai/component"
        value  = "enclave-runtime"
        effect = "NO_SCHEDULE"
      }]

      update_config = {
        max_unavailable_percentage = 25
      }

      # Enable Nitro Enclaves
      block_device_mappings = {
        xvda = {
          device_name = "/dev/xvda"
          ebs = {
            volume_size           = 50
            volume_type          = "gp3"
            iops                 = 3000
            throughput           = 150
            encrypted            = true
            delete_on_termination = true
          }
        }
      }
    }
  }

  tags = {
    Environment = var.environment
    Project     = "mpe-private-ai"
  }
}

# Security groups
resource "aws_security_group" "enclave_sg" {
  name_prefix = "${var.org_name}-${var.environment}-enclave-"
  vpc_id      = module.vpc.vpc_id

  description = "Security group for enclave instances"

  ingress {
    from_port   = 8001
    to_port     = 8001
    protocol    = "tcp"
    cidr_blocks = [module.vpc.vpc_cidr]
    description = "Enclave inference port"
  }

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [module.vpc.vpc_cidr]
    description = "SSH access"
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
    description = "All outbound traffic"
  }

  tags = {
    Name        = "${var.org_name}-${var.environment}-enclave-sg"
    Environment = var.environment
  }
}

# KMS keys for encryption
resource "aws_kms_key" "tenant_encryption" {
  description             = "KMS key for tenant data encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "Enable IAM User Permissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "Allow enclave instances to use key"
        Effect = "Allow"
        Principal = {
          AWS = module.eks.node_iam_role_arn
        }
        Action = [
          "kms:Encrypt",
          "kms:Decrypt",
          "kms:GenerateDataKey*",
          "kms:CreateGrant",
          "kms:DescribeKey"
        ]
        Resource = "*"
      }
    ]
  })

  tags = {
    Name        = "${var.org_name}-${var.environment}-tenant-encryption"
    Environment = var.environment
  }
}

# RDS for PostgreSQL
module "rds" {
  source = "./modules/rds"

  identifier = "${var.org_name}-${var.environment}-postgresql"

  engine         = "postgres"
  engine_version = "15.4"
  instance_class = "db.r6g.xlarge"

  allocated_storage     = 100
  max_allocated_storage = 1000
  storage_encrypted     = true
  kms_key_id           = aws_kms_key.tenant_encryption.arn

  db_name  = "mpe_ai"
  username = "postgres"
  password = random_password.db_password.result

  vpc_security_group_ids = [aws_security_group.rds_sg.id]
  db_subnet_group_name   = module.vpc.database_subnet_group

  backup_retention_period = 30
  backup_window          = "03:00-04:00"
  maintenance_window     = "sun:04:00-sun:05:00"

  performance_insights_enabled = true
  monitoring_interval         = 60
  monitoring_role_arn        = aws_iam_role.rds_enhanced_monitoring.arn

  skip_final_snapshot = var.environment == "dev"
  deletion_protection = var.environment == "prod"

  tags = {
    Environment = var.environment
    Project     = "mpe-private-ai"
  }
}

# ElastiCache for Redis
resource "aws_elasticache_subnet_group" "redis" {
  name       = "${var.org_name}-${var.environment}-redis-subnet-group"
  subnet_ids = module.vpc.private_subnets
}

resource "aws_security_group" "redis_sg" {
  name_prefix = "${var.org_name}-${var.environment}-redis-"
  vpc_id      = module.vpc.vpc_id

  description = "Security group for ElastiCache Redis"

  ingress {
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [module.eks.node_security_group_id]
    description     = "Redis access from EKS nodes"
  }

  tags = {
    Name        = "${var.org_name}-${var.environment}-redis-sg"
    Environment = var.environment
  }
}

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id         = "${var.org_name}-${var.environment}-redis"
  description                  = "Redis cluster for MPE Private-AI"
  port                         = 6379
  parameter_group_name         = "default.redis7"
  node_type                    = "cache.r6g.large"
  num_cache_clusters           = 3
  automatic_failover_enabled   = true
  multi_az_enabled            = true

  subnet_group_name  = aws_elasticache_subnet_group.redis.name
  security_group_ids = [aws_security_group.redis_sg.id]

  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                 = random_password.redis_auth_token.result

  backup_retention_limit = 7
  snapshot_window       = "03:00-05:00"

  log_delivery_configuration {
    destination      = aws_cloudwatch_log_group.redis_slow.name
    destination_type = "cloudwatch-logs"
    log_format      = "text"
    log_type        = "slow-log"
  }

  tags = {
    Environment = var.environment
    Project     = "mpe-private-ai"
  }
}

# CloudWatch log groups
resource "aws_cloudwatch_log_group" "application" {
  name              = "/mpe-ai/${var.environment}/application"
  retention_in_days = 90
  kms_key_id        = aws_kms_key.tenant_encryption.arn
}

resource "aws_cloudwatch_log_group" "audit" {
  name              = "/mpe-ai/${var.environment}/audit"
  retention_in_days = 2557  # 7 years for compliance
  kms_key_id        = aws_kms_key.tenant_encryption.arn
}

resource "aws_cloudwatch_log_group" "redis_slow" {
  name              = "/mpe-ai/${var.environment}/redis-slow"
  retention_in_days = 30
}

# S3 bucket for audit logs
resource "aws_s3_bucket" "audit_logs" {
  bucket = "${var.org_name}-${var.environment}-audit-logs-${random_id.bucket_suffix.hex}"

  force_destroy = var.environment == "dev"
}

resource "aws_s3_bucket_public_access_block" "audit_logs" {
  bucket                  = aws_s3_bucket.audit_logs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "audit_logs" {
  bucket = aws_s3_bucket.audit_logs.id

  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.tenant_encryption.arn
      sse_algorithm     = "aws:kms"
    }
  }
}

# IAM roles and policies
resource "aws_iam_role" "enclave_instance" {
  name = "${var.org_name}-${var.environment}-enclave-instance"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ec2.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "enclave_instance_ssm" {
  role       = aws_iam_role.enclave_instance.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy_attachment" "enclave_instance_efs" {
  role       = aws_iam_role.enclave_instance.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonElasticFileSystemClientReadWriteAccess"
}

# Random passwords
resource "random_password" "db_password" {
  length  = 32
  special = true
}

resource "random_password" "redis_auth_token" {
  length  = 32
  special = false
}

resource "random_id" "bucket_suffix" {
  byte_length = 4
}

# Data sources
data "aws_caller_identity" "current" {}

data "aws_iam_role" "rds_enhanced_monitoring" {
  name = "rds-enhanced-monitoring-${var.environment}"
}

# Security group for RDS
resource "aws_security_group" "rds_sg" {
  name_prefix = "${var.org_name}-${var.environment}-rds-"
  vpc_id      = module.vpc.vpc_id

  description = "Security group for RDS PostgreSQL"

  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [module.eks.node_security_group_id]
    description     = "PostgreSQL access from EKS nodes"
  }

  tags = {
    Name        = "${var.org_name}-${var.environment}-rds-sg"
    Environment = var.environment
  }
}

# Output values
output "cluster_endpoint" {
  description = "Endpoint for EKS control plane"
  value       = module.eks.cluster_endpoint
}

output "cluster_security_group_id" {
  description = "Security group ids attached to the cluster control plane"
  value       = module.eks.cluster_security_group_id
}

output "rds_endpoint" {
  description = "RDS instance endpoint"
  value       = module.rds.db_instance_endpoint
}

output "redis_endpoint" {
  description = "Redis cluster endpoint"
  value       = aws_elasticache_replication_group.redis.primary_endpoint_address
}

output "audit_logs_bucket" {
  description = "S3 bucket for audit logs"
  value       = aws_s3_bucket.audit_logs.bucket
}

output "kms_key_arn" {
  description = "KMS key ARN for encryption"
  value       = aws_kms_key.tenant_encryption.arn
}
