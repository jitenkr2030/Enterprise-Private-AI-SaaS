# RDS Module for MPE Private-AI Infrastructure
# Terraform module for creating production-grade RDS PostgreSQL instance

terraform {
  required_version = ">= 1.0"
  
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

# Variables
variable "identifier" {
  description = "The name of the RDS instance, if omitted Terraform will assign a random, unique name"
  type        = string
}

variable "engine" {
  description = "The database engine to use"
  type        = string
  default     = "postgres"
}

variable "engine_version" {
  description = "The engine version to use"
  type        = string
  default     = "15.4"
}

variable "instance_class" {
  description = "The instance type of the RDS instance"
  type        = string
  default     = "db.r6g.xlarge"
}

variable "allocated_storage" {
  description = "The amount of storage in gibibytes (GiB) to allocate for the DB instance"
  type        = number
  default     = 100
}

variable "max_allocated_storage" {
  description = "The upper limit to which Amazon RDS can automatically scale the storage in gibibytes (GiB)"
  type        = number
  default     = 1000
}

variable "storage_type" {
  description = "The storage type for the RDS instance"
  type        = string
  default     = "gp3"
}

variable "storage_encrypted" {
  description = "Specifies whether the DB instance is encrypted"
  type        = bool
  default     = true
}

variable "kms_key_id" {
  description = "The ARN for the KMS encryption key"
  type        = string
  default     = null
}

variable "db_name" {
  description = "The name of the database to create when the DB instance is created"
  type        = string
  default     = "mpe_ai"
}

variable "username" {
  description = "Username for the master DB user"
  type        = string
  default     = "postgres"
}

variable "password" {
  description = "Password for the master DB user"
  type        = string
  sensitive   = true
}

variable "vpc_security_group_ids" {
  description = "List of VPC security groups to associate with the DB instance"
  type        = list(string)
  default     = []
}

variable "db_subnet_group_name" {
  description = "Name of the DB subnet group to use"
  type        = string
  default     = null
}

variable "parameter_group_name" {
  description = "Name of the DB parameter group to associate"
  type        = string
  default     = null
}

variable "option_group_name" {
  description = "Name of the option group to associate with the instance"
  type        = string
  default     = null
}

variable "backup_retention_period" {
  description = "The days to retain backups for"
  type        = number
  default     = 30
}

variable "backup_window" {
  description = "The daily time range during which automated backups are created"
  type        = string
  default     = "03:00-04:00"
}

variable "maintenance_window" {
  description = "The weekly time range during which system maintenance can occur"
  type        = string
  default     = "sun:04:00-sun:05:00"
}

variable "multi_az" {
  description = "Specifies if the DB instance is a Multi-AZ deployment"
  type        = bool
  default     = true
}

variable "publicly_accessible" {
  description = "Specifies whether the DB instance is publicly accessible"
  type        = bool
  default     = false
}

variable "performance_insights_enabled" {
  description = "Specifies whether Performance Insights are enabled"
  type        = bool
  default     = true
}

variable "performance_insights_kms_key_id" {
  description = "The ARN for the KMS encryption key to encrypt Performance Insights data"
  type        = string
  default     = null
}

variable "monitoring_interval" {
  description = "The interval, in seconds, between points when Enhanced Monitoring metrics are collected"
  type        = number
  default     = 60
}

variable "monitoring_role_arn" {
  description = "The ARN for the IAM role that permits RDS to send enhanced monitoring metrics to CloudWatch Logs"
  type        = string
  default     = null
}

variable "skip_final_snapshot" {
  description = "Skip final snapshot when deleting RDS instance"
  type        = bool
  default     = false
}

variable "final_snapshot_identifier" {
  description = "The name of your final DB snapshot when this DB instance is deleted"
  type        = string
  default     = null
}

variable "deletion_protection" {
  description = "Specifies if the instance should have deletion protection enabled"
  type        = bool
  default     = false
}

variable "restore_to_point_in_time" {
  description = "Restore to point in time configuration"
  type = object({
    restore_time                = number
    source_instance_identifier  = string
  })
  default = null
}

variable "copy_tags_to_snapshot" {
  description = "Copy all DB instance tags to snapshots"
  type        = bool
  default     = true
}

variable "tags" {
  description = "A map of tags to add to all resources"
  type        = map(string)
  default     = {}
}

# Locals
locals {
  final_snapshot_identifier = var.final_snapshot_identifier != null ? var.final_snapshot_identifier : "${var.identifier}-final-snapshot"
  
  # Merge default tags with provided tags
  common_tags = merge(var.tags, {
    Name = var.identifier
  })
}

# Data sources
data "aws_caller_identity" "current" {}

data "aws_region" "current" {}

data "aws_partition" "current" {}

# DB subnet group
resource "aws_db_subnet_group" "this" {
  count = var.db_subnet_group_name == null ? 1 : 0

  name       = var.identifier
  subnet_ids = var.subnet_ids

  tags = local.common_tags
}

# DB parameter group
resource "aws_db_parameter_group" "this" {
  count = var.parameter_group_name == null ? 1 : 0

  family = var.engine == "postgres" ? "postgres${var.engine_version}" : var.engine_family
  name   = var.identifier

  parameter {
    name  = "shared_preload_libraries"
    value = "pg_stat_statements"
  }

  parameter {
    name  = "log_statement"
    value = "all"
  }

  parameter {
    name  = "log_min_duration_statement"
    value = "1000"
  }

  tags = local.common_tags
}

# DB instance
resource "aws_db_instance" "this" {
  identifier = var.identifier

  engine              = var.engine
  engine_version      = var.engine_version
  instance_class      = var.instance_class
  allocated_storage   = var.allocated_storage
  max_allocated_storage = var.max_allocated_storage
  storage_type        = var.storage_type
  storage_encrypted   = var.storage_encrypted
  kms_key_id         = var.kms_key_id != null ? var.kms_key_id : null

  db_name  = var.db_name
  username = var.username
  password = var.password

  vpc_security_group_ids = var.vpc_security_group_ids
  db_subnet_group_name   = var.db_subnet_group_name != null ? var.db_subnet_group_name : aws_db_subnet_group.this[0].name

  parameter_group_name = var.parameter_group_name != null ? var.parameter_group_name : aws_db_parameter_group.this[0].name

  backup_retention_period = var.backup_retention_period
  backup_window          = var.backup_window
  maintenance_window     = var.maintenance_window

  multi_az               = var.multi_az
  publicly_accessible    = var.publicly_accessible

  performance_insights_enabled = var.performance_insights_enabled
  performance_insights_kms_key_id = var.performance_insights_kms_key_id != null ? var.performance_insights_kms_key_id : null

  monitoring_interval = var.monitoring_interval
  monitoring_role_arn = var.monitoring_role_arn

  skip_final_snapshot = var.skip_final_snapshot
  deletion_protection = var.deletion_protection

  copy_tags_to_snapshot = var.copy_tags_to_snapshot

  tags = local.common_tags

  dynamic "restore_to_point_in_time" {
    for_each = var.restore_to_point_in_time != null ? [var.restore_to_point_in_time] : []
    content {
      restore_time                = restore_to_point_in_time.value.restore_time
      source_instance_identifier  = restore_to_point_in_time.value.source_instance_identifier
    }
  }

  depends_on = [aws_db_parameter_group.this]
}

# Enhanced monitoring IAM role (optional)
resource "aws_iam_role" "enhanced_monitoring" {
  count = var.monitoring_role_arn == null ? 1 : 0

  name = "${var.identifier}-enhanced-monitoring"

  assume_role_policy = jsonencode({
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "monitoring.rds.${data.aws_partition.current.dns_suffix}"
        }
      },
    ]
    Version = "2012-10-17"
  })

  tags = local.common_tags
}

resource "aws_iam_role_policy_attachment" "enhanced_monitoring" {
  count = var.monitoring_role_arn == null ? 1 : 0

  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"
  role       = aws_iam_role.enhanced_monitoring[0].name
}

# CloudWatch Log Group for PostgreSQL logs
resource "aws_cloudwatch_log_group" "postgresql" {
  name              = "/aws/rds/instance/${var.identifier}/postgresql"
  retention_in_days = 30
  kms_key_id       = var.kms_key_id

  tags = local.common_tags
}

# CloudWatch Log Group for PostgreSQL audit logs
resource "aws_cloudwatch_log_group" "postgresql_audit" {
  name              = "/aws/rds/instance/${var.identifier}/postgresql-audit"
  retention_in_days = 90
  kms_key_id       = var.kms_key_id

  tags = local.common_tags
}

# Database activity stream (optional - requires additional configuration)
resource "aws_db_activity_stream" "this" {
  count = var.engine == "postgres" && var.engine_version >= "13.7" ? 1 : 0

  db_name  = var.db_name
  db_arn   = aws_db_instance.this.arn
  kms_key_id = var.kms_key_id
  mode    = "ASYNC"

  tags = local.common_tags

  depends_on = [aws_db_instance.this]
}

# DB event subscription for monitoring
resource "aws_db_event_subscription" "this" {
  name      = "${var.identifier}-events"
  sns_topic = var.sns_topic_arn

  source_type = "db-instance"
  source_ids  = [aws_db_instance.this.id]

  event_categories = [
    "availability",
    "backup",
    "configuration change",
    "creation",
    "deletion",
    "failover",
    "failure",
    "maintenance",
    "notification",
    "recovery",
    "restoration",
    "security",
    "storage"
  ]

  tags = local.common_tags

  depends_on = [aws_db_instance.this]
}

# Outputs
output "db_instance_endpoint" {
  description = "DNS address of the DB instance"
  value       = aws_db_instance.this.endpoint
}

output "db_instance_endpoint_port" {
  description = "Port number of the DB instance"
  value       = aws_db_instance.this.port
}

output "db_instance_arn" {
  description = "ARN of the DB instance"
  value       = aws_db_instance.this.arn
}

output "db_instance_id" {
  description = "ID of the DB instance"
  value       = aws_db_instance.this.id
}

output "db_instance_status" {
  description = "Status of the DB instance"
  value       = aws_db_instance.this.status
}

output "db_instance_password" {
  description = "The master password of the DB instance"
  value       = aws_db_instance.this.password
  sensitive   = true
}

output "db_instance_username" {
  description = "The master username of the DB instance"
  value       = aws_db_instance.this.username
  sensitive   = true
}

output "db_instance_port" {
  description = "The port of the DB instance"
  value       = aws_db_instance.this.port
}

output "db_instance_resource_id" {
  description = "The RDS Resource ID of this instance"
  value       = aws_db_instance.this.resource_id
}

output "db_instance_availability_zone" {
  description = "The availability zone of the instance"
  value       = aws_db_instance.this.availability_zone
}

output "db_instance_multi_az" {
  description = "Specifies if the instance is a Multi-AZ deployment"
  value       = aws_db_instance.this.multi_az
}

output "db_instance_publicly_accessible" {
  description = "Specifies if the instance is publicly accessible"
  value       = aws_db_instance.this.publicly_accessible
}

output "db_instance_storage_encrypted" {
  description = "Specifies whether the DB instance is encrypted"
  value       = aws_db_instance.this.storage_encrypted
}

output "db_subnet_group_name" {
  description = "Name of the DB subnet group"
  value       = var.db_subnet_group_name != null ? var.db_subnet_group_name : aws_db_subnet_group.this[0].name
}

output "db_parameter_group_name" {
  description = "Name of the DB parameter group"
  value       = var.parameter_group_name != null ? var.parameter_group_name : aws_db_parameter_group.this[0].name
}

output "enhanced_monitoring_role_arn" {
  description = "ARN of the enhanced monitoring IAM role"
  value       = var.monitoring_role_arn != null ? var.monitoring_role_arn : aws_iam_role.enhanced_monitoring[0].arn
}

output "postgresql_log_group_name" {
  description = "Name of the CloudWatch log group for PostgreSQL logs"
  value       = aws_cloudwatch_log_group.postgresql.name
}

output "postgresql_audit_log_group_name" {
  description = "Name of the CloudWatch log group for PostgreSQL audit logs"
  value       = aws_cloudwatch_log_group.postgresql_audit.name
}