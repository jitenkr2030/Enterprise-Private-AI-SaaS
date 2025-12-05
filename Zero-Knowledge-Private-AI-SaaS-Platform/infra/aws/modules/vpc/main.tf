# VPC Module for MPE Private-AI Infrastructure
# Terraform module for creating production-grade VPC infrastructure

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
variable "name" {
  description = "Name to be used on all resources as identifier"
  type        = string
}

variable "cidr" {
  description = "The CIDR block for the VPC. Default value is a valid CIDR, but not acceptable by AWS on creation"
  type        = string
  default     = "10.0.0.0/16"
}

variable "azs" {
  description = "A list of availability zones names or ids"
  type        = list(string)
}

variable "private_subnets" {
  description = "A list of private subnets inside the VPC"
  type        = list(string)
}

variable "public_subnets" {
  description = "A list of public subnets inside the VPC"
  type        = list(string)
}

variable "database_subnets" {
  description = "A list of database subnets inside the VPC"
  type        = list(string)
}

variable "enable_nat_gateway" {
  description = "Should be true if you want to provision NAT Gateways for private subnets outbound internet access"
  type        = bool
  default     = true
}

variable "single_nat_gateway" {
  description = "Should be true if you want to provision a single shared NAT Gateway across all of your private networks"
  type        = bool
  default     = false
}

variable "enable_vpn_gateway" {
  description = "Should be true if you want to provision a VPN Gateway to your VPC"
  type        = bool
  default     = false
}

variable "enable_dns_hostnames" {
  description = "Should be true if you want to use private DNS within the VPC"
  type        = bool
  default     = true
}

variable "enable_dns_support" {
  description = "Should be true if you want to use VPC DNS support"
  type        = bool
  default     = true
}

variable "tags" {
  description = "A map of tags to add to all resources"
  type        = map(string)
  default     = {}
}

# Data sources
data "aws_availability_zones" "available" {
  state = "available"
}

# Locals
locals {
  azs = var.azs != null ? var.azs : slice(data.aws_availability_zones.available.names, 0, 3)
  
  nat_gateway_ids = toset([
    for k, v in aws_nat_gateway.this : k
    if var.enable_nat_gateway
  ])
}

# VPC
resource "aws_vpc" "this" {
  cidr_block           = var.cidr
  enable_dns_hostnames = var.enable_dns_hostnames
  enable_dns_support   = var.enable_dns_support

  tags = merge(
    {
      Name = var.name
    },
    var.tags
  )
}

# Internet Gateway
resource "aws_internet_gateway" "this" {
  count  = var.public_subnets != null && length(var.public_subnets) > 0 ? 1 : 0
  vpc_id = aws_vpc.this.id

  tags = merge(
    {
      Name = "${var.name}-igw"
    },
    var.tags
  )
}

# Egress Only Internet Gateway
resource "aws_egress_only_internet_gateway" "this" {
  count = var.public_subnets != null && length(var.public_subnets) > 0 ? 1 : 0
  vpc_id = aws_vpc.this.id

  tags = merge(
    {
      Name = "${var.name}-eigw"
    },
    var.tags
  )
}

# Public subnets
resource "aws_subnet" "public" {
  count = var.public_subnets != null ? length(var.public_subnets) : 0

  vpc_id                  = aws_vpc.this.id
  cidr_block              = var.public_subnets[count.index]
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = true

  tags = merge(
    {
      Name      = "${var.name}-public-${local.azs[count.index]}"
      SubnetType = "Public"
    },
    var.tags
  )
}

# Private subnets
resource "aws_subnet" "private" {
  count = var.private_subnets != null ? length(var.private_subnets) : 0

  vpc_id            = aws_vpc.this.id
  cidr_block        = var.private_subnets[count.index]
  availability_zone = local.azs[count.index]

  tags = merge(
    {
      Name      = "${var.name}-private-${local.azs[count.index]}"
      SubnetType = "Private"
    },
    var.tags
  )
}

# Database subnets
resource "aws_subnet" "database" {
  count = var.database_subnets != null ? length(var.database_subnets) : 0

  vpc_id            = aws_vpc.this.id
  cidr_block        = var.database_subnets[count.index]
  availability_zone = local.azs[count.index]

  tags = merge(
    {
      Name      = "${var.name}-database-${local.azs[count.index]}"
      SubnetType = "Database"
    },
    var.tags
  )
}

# Database subnet group
resource "aws_db_subnet_group" "this" {
  count = var.database_subnets != null ? 1 : 0

  name       = lower(var.name)
  subnet_ids = aws_subnet.database[*].id

  tags = merge(
    {
      Name = "${var.name}-db-subnet-group"
    },
    var.tags
  )
}

# Elasticache subnet group
resource "aws_elasticache_subnet_group" "this" {
  count = var.database_subnets != null ? 1 : 0

  name       = lower(var.name)
  subnet_ids = aws_subnet.database[*].id

  tags = merge(
    {
      Name = "${var.name}-cache-subnet-group"
    },
    var.tags
  )
}

# Public route table
resource "aws_route_table" "public" {
  count  = var.public_subnets != null && length(var.public_subnets) > 0 ? 1 : 0
  vpc_id = aws_vpc.this.id

  tags = merge(
    {
      Name = "${var.name}-public-rt"
    },
    var.tags
  )
}

# Public route
resource "aws_route" "public" {
  count                  = var.public_subnets != null && length(var.public_subnets) > 0 ? 1 : 0
  route_table_id         = aws_route_table.public[0].id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.this[0].id
}

# Public route table associations
resource "aws_route_table_association" "public" {
  count          = var.public_subnets != null ? length(var.public_subnets) : 0
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public[0].id
}

# NAT Gateway
resource "aws_nat_gateway" "this" {
  count = var.enable_nat_gateway ? (var.single_nat_gateway ? 1 : length(var.private_subnets)) : 0

  allocation_id = aws_eip.nat[count.index].id
  subnet_id     = var.public_subnets[count.index]

  tags = merge(
    {
      Name = "${var.name}-nat-${count.index + 1}"
    },
    var.tags
  )

  depends_on = [aws_internet_gateway.this]
}

# EIP for NAT Gateway
resource "aws_eip" "nat" {
  count = var.enable_nat_gateway ? (var.single_nat_gateway ? 1 : length(var.private_subnets)) : 0

  domain = "vpc"

  tags = merge(
    {
      Name = "${var.name}-eip-nat-${count.index + 1}"
    },
    var.tags
  )

  depends_on = [aws_internet_gateway.this]
}

# Private route table
resource "aws_route_table" "private" {
  count  = var.private_subnets != null ? length(var.private_subnets) : 0
  vpc_id = aws_vpc.this.id

  tags = merge(
    {
      Name = "${var.name}-private-rt-${local.azs[count.index]}"
    },
    var.tags
  )
}

# Private route
resource "aws_route" "private" {
  count                  = var.private_subnets != null && var.enable_nat_gateway ? length(var.private_subnets) : 0
  route_table_id         = aws_route_table.private[count.index].id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.this[count.index].id
}

# Private route table associations
resource "aws_route_table_association" "private" {
  count          = var.private_subnets != null ? length(var.private_subnets) : 0
  subnet_id      = aws_subnet.private[count.index].id
  route_table_id = aws_route_table.private[count.index].id
}

# VPN Gateway
resource "aws_vpn_gateway" "this" {
  count = var.enable_vpn_gateway ? 1 : 0

  vpc_id = aws_vpc.this.id

  tags = merge(
    {
      Name = "${var.name}-vgw"
    },
    var.tags
  )
}

# VPN Gateway route
resource "aws_vpn_gateway_route_propagation" "public" {
  count             = var.enable_vpn_gateway ? 1 : 0
  vpn_gateway_id    = aws_vpn_gateway.this[0].id
  route_table_id    = aws_route_table.public[0].id
  depends_on        = [aws_vpn_gateway.this]
}

# VPC Endpoint for S3
resource "aws_vpc_endpoint" "s3" {
  count = 1

  vpc_id            = aws_vpc.this.id
  service_name      = "com.amazonaws.${data.aws_region.current.name}.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = concat(aws_route_table.private[*].id, aws_route_table.public[*].id)

  tags = merge(
    {
      Name = "${var.name}-s3-endpoint"
    },
    var.tags
  )
}

# Data sources
data "aws_region" "current" {}

# Outputs
output "vpc_id" {
  description = "ID of the VPC"
  value       = aws_vpc.this.id
}

output "vpc_cidr_block" {
  description = "CIDR block of the VPC"
  value       = aws_vpc.this.cidr_block
}

output "vpc_arn" {
  description = "ARN of the VPC"
  value       = aws_vpc.this.arn
}

output "public_subnets" {
  description = "IDs of the public subnets"
  value       = aws_subnet.public[*].id
}

output "private_subnets" {
  description = "IDs of the private subnets"
  value       = aws_subnet.private[*].id
}

output "database_subnets" {
  description = "IDs of the database subnets"
  value       = aws_subnet.database[*].id
}

output "database_subnet_group" {
  description = "Name of the database subnet group"
  value       = var.database_subnets != null ? aws_db_subnet_group.this[0].name : null
}

output "cache_subnet_group" {
  description = "Name of the cache subnet group"
  value       = var.database_subnets != null ? aws_elasticache_subnet_group.this[0].name : null
}

output "internet_gateway_id" {
  description = "ID of the Internet Gateway"
  value       = var.public_subnets != null && length(var.public_subnets) > 0 ? aws_internet_gateway.this[0].id : null
}

output "nat_gateways" {
  description = "IDs of the NAT Gateways"
  value       = var.enable_nat_gateway ? aws_nat_gateway.this[*].id : []
}

output "eips" {
  description = "Elastic IPs allocated to the NAT Gateways"
  value       = var.enable_nat_gateway ? aws_eip.nat[*].id : []
}

output "public_route_table_ids" {
  description = "IDs of the public route tables"
  value       = var.public_subnets != null && length(var.public_subnets) > 0 ? [aws_route_table.public[0].id] : []
}

output "private_route_table_ids" {
  description = "IDs of the private route tables"
  value       = var.private_subnets != null ? aws_route_table.private[*].id : []
}

output "vpc_endpoint_s3_id" {
  description = "ID of VPC Endpoint for S3"
  value       = aws_vpc_endpoint.s3[0].id
}