# MPE Private-AI Infrastructure Outputs
# AWS Terraform configuration outputs

# VPC Outputs
output "vpc_id" {
  description = "ID of the VPC"
  value       = module.vpc.vpc_id
}

output "vpc_cidr_block" {
  description = "CIDR block of the VPC"
  value       = module.vpc.vpc_cidr_block
}

output "private_subnet_ids" {
  description = "List of private subnet IDs"
  value       = module.vpc.private_subnets
}

output "public_subnet_ids" {
  description = "List of public subnet IDs"
  value       = module.vpc.public_subnets
}

output "database_subnet_ids" {
  description = "List of database subnet IDs"
  value       = module.vpc.database_subnets
}

output "database_subnet_group_name" {
  description = "Name of the database subnet group"
  value       = module.vpc.database_subnet_group
}

# EKS Cluster Outputs
output "cluster_endpoint" {
  description = "Endpoint for EKS control plane"
  value       = module.eks.cluster_endpoint
}

output "cluster_security_group_id" {
  description = "Security group IDs attached to the cluster control plane"
  value       = module.eks.cluster_security_group_id
}

output "cluster_certificate_authority_data" {
  description = "Base64 encoded certificate data required to communicate with the cluster"
  value       = module.eks.cluster_certificate_authority_data
}

output "cluster_arn" {
  description = "ARN of the EKS cluster"
  value       = module.eks.cluster_arn
}

output "cluster_iam_role_name" {
  description = "IAM role name associated with EKS cluster"
  value       = module.eks.cluster_iam_role_name
}

output "node_group_security_group_ids" {
  description = "Security group IDs attached to the cluster's nodes"
  value       = module.eks.node_security_group_id
}

output "node_group_iam_role_arn" {
  description = "IAM role ARN associated with EKS nodes"
  value       = module.eks.node_iam_role_arn
}

output "node_group_iam_role_name" {
  description = "IAM role name associated with EKS nodes"
  value       = module.eks.node_iam_role_name
}

# RDS Outputs
output "rds_instance_endpoint" {
  description = "RDS instance endpoint"
  value       = module.rds.db_instance_endpoint
}

output "rds_instance_endpoint_port" {
  description = "RDS instance endpoint port"
  value       = module.rds.db_instance_endpoint_port
}

output "rds_instance_arn" {
  description = "ARN of the RDS instance"
  value       = module.rds.db_instance_arn
}

output "rds_instance_id" {
  description = "ID of the RDS instance"
  value       = module.rds.db_instance_id
}

output "rds_instance_password" {
  description = "RDS instance master password"
  value       = random_password.db_password.result
  sensitive   = true
}

output "rds_reader_endpoint" {
  description = "RDS reader endpoint"
  value       = module.rds.db_instance_read_endpoint
}

# ElastiCache Redis Outputs
output "redis_primary_endpoint_address" {
  description = "Primary endpoint address for Redis cluster"
  value       = aws_elasticache_replication_group.redis.primary_endpoint_address
}

output "redis_reader_endpoint_address" {
  description = "Reader endpoint address for Redis cluster"
  value       = aws_elasticache_replication_group.redis.reader_endpoint_address
}

output "redis_auth_token" {
  description = "Auth token for Redis cluster"
  value       = random_password.redis_auth_token.result
  sensitive   = true
}

output "redis_port" {
  description = "Port number for Redis cluster"
  value       = aws_elasticache_replication_group.redis.port
}

# KMS Outputs
output "kms_key_arn" {
  description = "ARN of the KMS key for tenant encryption"
  value       = aws_kms_key.tenant_encryption.arn
}

output "kms_key_id" {
  description = "ID of the KMS key for tenant encryption"
  value       = aws_kms_key.tenant_encryption.key_id
}

output "kms_key_alias" {
  description = "Alias of the KMS key for tenant encryption"
  value       = aws_kms_key.tenant_encryption.alias
}

# S3 Outputs
output "audit_logs_bucket" {
  description = "Name of the S3 bucket for audit logs"
  value       = aws_s3_bucket.audit_logs.bucket
}

output "audit_logs_bucket_arn" {
  description = "ARN of the S3 bucket for audit logs"
  value       = aws_s3_bucket.audit_logs.arn
}

output "audit_logs_bucket_domain_name" {
  description = "Domain name of the S3 bucket for audit logs"
  value       = aws_s3_bucket.audit_logs.bucket_domain_name
}

# CloudWatch Log Groups Outputs
output "application_log_group_name" {
  description = "Name of the CloudWatch log group for application logs"
  value       = aws_cloudwatch_log_group.application.name
}

output "audit_log_group_name" {
  description = "Name of the CloudWatch log group for audit logs"
  value       = aws_cloudwatch_log_group.audit.name
}

output "redis_slow_log_group_name" {
  description = "Name of the CloudWatch log group for Redis slow logs"
  value       = aws_cloudwatch_log_group.redis_slow.name
}

# Security Group Outputs
output "enclave_security_group_id" {
  description = "ID of the security group for enclave instances"
  value       = aws_security_group.enclave_sg.id
}

output "rds_security_group_id" {
  description = "ID of the security group for RDS"
  value       = aws_security_group.rds_sg.id
}

output "redis_security_group_id" {
  description = "ID of the security group for Redis"
  value       = aws_security_group.redis_sg.id
}

# IAM Outputs
output "enclave_instance_role_arn" {
  description = "ARN of the IAM role for enclave instances"
  value       = aws_iam_role.enclave_instance.arn
}

output "enclave_instance_role_name" {
  description = "Name of the IAM role for enclave instances"
  value       = aws_iam_role.enclave_instance.name
}

# Network Connectivity Outputs
output "nat_gateway_ids" {
  description = "List of NAT Gateway IDs"
  value       = module.vpc.nat_gateways
}

output "internet_gateway_id" {
  description = "ID of the Internet Gateway"
  value       = module.vpc.internet_gateway_id
}

# Deployment Information
output "deployment_info" {
  description = "Summary of deployment information"
  value = {
    environment = var.environment
    region      = var.aws_region
    cluster_name = var.cluster_name
    vpc_id      = module.vpc.vpc_id
    rds_endpoint = module.rds.db_instance_endpoint
    redis_endpoint = aws_elasticache_replication_group.redis.primary_endpoint_address
    audit_bucket = aws_s3_bucket.audit_logs.bucket
  }
}

# Kubernetes Configuration
output "kubeconfig" {
  description = "kubectl config command to access the cluster"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${var.cluster_name}"
}

# AWS CLI commands for accessing services
output "access_commands" {
  description = "Useful AWS CLI commands for accessing deployed services"
  value = {
    connect_to_rds = "psql -h ${module.rds.db_instance_endpoint} -U postgres -d mpe_ai"
    connect_to_redis = "redis-cli -h ${aws_elasticache_replication_group.redis.primary_endpoint_address} -p ${aws_elasticache_replication_group.redis.port}"
    describe_cluster = "aws eks describe-cluster --region ${var.aws_region} --name ${var.cluster_name}"
    list_nodes = "kubectl get nodes -o wide"
    get_pods = "kubectl get pods -n mpe-ai"
  }
}

# Compliance and Security Outputs
output "compliance_summary" {
  description = "Summary of compliance and security configurations"
  value = {
    encryption_at_rest = "RDS: ${module.rds.storage_encrypted}, S3: ${aws_s3_bucket.audit_logs.id}"
    encryption_in_transit = "mTLS enabled, TLS 1.2+ required"
    kms_key_rotation = aws_kms_key.tenant_encryption.enable_key_rotation
    audit_logging = "CloudWatch + S3 with ${var.log_retention_days} days retention"
    network_isolation = "Private subnets with NAT Gateway"
  }
}

# Cost and Monitoring Information
output "cost_summary" {
  description = "Estimated costs and monitoring setup"
  value = {
    instance_types = var.node_groups
    spot_instances = var.enable_spot_instances
    auto_scaling = var.enable_auto_scaling
    monitoring_enabled = var.enable_detailed_monitoring
    backup_retention = {
      rds = "${var.db_backup_retention_period} days"
      redis = "${var.redis_backup_retention_limit} days"
      logs = "${var.log_retention_days} days"
    }
  }
}