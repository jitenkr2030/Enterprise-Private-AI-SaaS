# EKS Module for MPE Private-AI Infrastructure
# Terraform module for creating production-grade EKS cluster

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
  }
}

# Variables
variable "cluster_name" {
  description = "Name of the EKS cluster"
  type        = string
}

variable "cluster_version" {
  description = "Kubernetes version to use for the cluster"
  type        = string
  default     = "1.28"
}

variable "vpc_id" {
  description = "ID of the VPC where the cluster will be deployed"
  type        = string
}

variable "subnet_ids" {
  description = "List of subnet IDs for the cluster"
  type        = list(string)
}

variable "enable_cluster_creator_admin_permissions" {
  description = "Indicates if the cluster creator should be granted administrator permissions"
  type        = bool
  default     = true
}

variable "endpoint_private_access" {
  description = "Enable private access to the cluster endpoint"
  type        = bool
  default     = true
}

variable "endpoint_public_access" {
  description = "Enable public access to the cluster endpoint"
  type        = bool
  default     = true
variable "public_access_cidrs" {
  description = "List of CIDR blocks which can access the Amazon EKS public API server endpoint"
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "encryption_key" {
  description = "KMS key ARN to encrypt Kubernetes secrets"
  type        = string
  default     = null
}

variable "fargate_profiles" {
  description = "Configuration for EKS Fargate profiles"
  type = map(object({
    name = string
    selectors = list(object({
      namespace = string
      labels    = map(string)
    }))
  }))
  default = {}
}

variable "managed_node_groups" {
  description = "Configuration for EKS managed node groups"
  type = map(object({
    name = string
    instance_types = list(string)
    capacity_type  = string
    min_size       = number
    max_size       = number
    desired_size   = number
    k8s_labels     = map(string)
    taints = list(object({
      key    = string
      value  = string
      effect = string
    }))
    update_config = object({
      max_unavailable_percentage = number
    })
    block_device_mappings = map(object({
      device_name = string
      ebs = object({
        volume_size           = number
        volume_type          = string
        iops                 = number
        throughput           = number
        encrypted            = bool
        delete_on_termination = bool
      })
    }))
  }))
  default = {}
}

variable "iam_role_name" {
  description = "Name to use for the IAM role for the cluster"
  type        = string
  default     = null
}

variable "node_iam_role_name" {
  description = "Name to use for the IAM role for the node group"
  type        = string
  default     = null
}

variable "tags" {
  description = "A map of tags to add to all resources"
  type        = map(string)
  default     = {}
}

variable "vpc_cni" {
  description = "Configuration for VPC CNI"
  type = object({
    enable_network_policy = bool
    enable_ipv6          = bool
  })
  default = {
    enable_network_policy = false
    enable_ipv6          = false
  }
}

variable "enable_irsa" {
  description = "Enable IAM Roles for Service Accounts"
  type        = bool
  default     = true
}

# Locals
locals {
  cluster_iam_role_name = var.iam_role_name != null ? var.iam_role_name : "${var.cluster_name}-cluster"
  node_iam_role_name    = var.node_iam_role_name != null ? var.node_iam_role_name : "${var.cluster_name}-node"
  
  # Merge default tags with provided tags
  common_tags = merge(var.tags, {
    Name = var.cluster_name
  })
}

# Data sources
data "aws_caller_identity" "current" {}

data "aws_partition" "current" {}

data "aws_eks_cluster_auth" "cluster" {
  name = aws_eks_cluster.this.name
}

# IAM role for EKS cluster
resource "aws_iam_role" "cluster" {
  name = local.cluster_iam_role_name

  assume_role_policy = jsonencode({
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "eks.${data.aws_partition.current.dns_suffix}"
        }
      },
    ]
    Version = "2012-10-17"
  })

  tags = local.common_tags
}

resource "aws_iam_role_policy_attachment" "cluster_AmazonEKSClusterPolicy" {
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/AmazonEKSClusterPolicy"
  role       = aws_iam_role.cluster.name
}

resource "aws_iam_role_policy_attachment" "cluster_AmazonEKSVPCResourceController" {
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/AmazonEKSVPCResourceController"
  role       = aws_iam_role.cluster.name
}

# IAM role for EKS node group
resource "aws_iam_role" "node" {
  name = local.node_iam_role_name

  assume_role_policy = jsonencode({
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ec2.${data.aws_partition.current.dns_suffix}"
        }
      },
    ]
    Version = "2012-10-17"
  })

  tags = local.common_tags
}

resource "aws_iam_role_policy_attachment" "node_AmazonEKSWorkerNodePolicy" {
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/AmazonEKSWorkerNodePolicy"
  role       = aws_iam_role.node.name
}

resource "aws_iam_role_policy_attachment" "node_AmazonEKS_CNI_Policy" {
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/AmazonEKS_CNI_Policy"
  role       = aws_iam_role.node.name
}

resource "aws_iam_role_policy_attachment" "node_AmazonEC2ContainerRegistryReadOnly" {
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly"
  role       = aws_iam_role.node.name
}

# EKS cluster
resource "aws_eks_cluster" "this" {
  name     = var.cluster_name
  role_arn = aws_iam_role.cluster.arn
  version  = var.cluster_version

  vpc_config {
    subnet_ids                          = var.subnet_ids
    endpoint_private_access             = var.endpoint_private_access
    endpoint_public_access              = var.endpoint_public_access
    public_access_cidrs                 = var.endpoint_public_access ? var.public_access_cidrs : null
    
    encryption_config {
      provider = {
        key_arn = var.encryption_key
      }
      resources = ["secrets"]
    }
  }

  depends_on = [
    aws_iam_role_policy_attachment.cluster_AmazonEKSClusterPolicy,
    aws_iam_role_policy_attachment.cluster_AmazonEKSVPCResourceController,
  ]

  tags = local.common_tags
}

# EKS managed node groups
resource "aws_eks_node_group" "this" {
  for_each = var.managed_node_groups

  cluster_name    = aws_eks_cluster.this.name
  node_group_name = each.value.name
  node_role       = aws_iam_role.node.arn
  subnet_ids      = var.subnet_ids

  instance_types = each.value.instance_types
  capacity_type  = each.value.capacity_type
  ami_type       = "AL2_x86_64"

  scaling_config {
    min_size     = each.value.min_size
    max_size     = each.value.max_size
    desired_size = each.value.desired_size
  }

  labels = each.value.k8s_labels

  dynamic "taint" {
    for_each = each.value.taints
    content {
      key    = taint.value.key
      value  = taint.value.value
      effect = taint.value.effect
    }
  }

  update_config {
    max_unavailable_percentage = each.value.update_config.max_unavailable_percentage
  }

  dynamic "block_device_mapping" {
    for_each = each.value.block_device_mappings
    content {
      device_name = block_device_mapping.value.device_name

      ebs {
        volume_size           = block_device_mapping.value.ebs.volume_size
        volume_type          = block_device_mapping.value.ebs.volume_type
        iops                 = block_device_mapping.value.ebs.iops
        throughput           = block_device_mapping.value.ebs.throughput
        encrypted            = block_device_mapping.value.ebs.encrypted
        delete_on_termination = block_device_mapping.value.ebs.delete_on_termination
      }
    }
  }

  tags = merge(local.common_tags, each.value.k8s_labels)

  depends_on = [
    aws_iam_role_policy_attachment.node_AmazonEKSWorkerNodePolicy,
    aws_iam_role_policy_attachment.node_AmazonEKS_CNI_Policy,
    aws_iam_role_policy_attachment.node_AmazonEC2ContainerRegistryReadOnly,
  ]
}

# EKS Fargate profiles
resource "aws_eks_fargate_profile" "this" {
  for_each = var.fargate_profiles

  cluster_name   = aws_eks_cluster.this.name
  fargate_profile_name = each.value.name
  role_arn       = aws_iam_role.node.arn
  subnet_ids     = var.subnet_ids

  dynamic "selector" {
    for_each = each.value.selectors
    content {
      namespace = selector.value.namespace
      labels    = selector.value.labels
    }
  }

  tags = local.common_tags

  depends_on = [
    aws_iam_role_policy_attachment.node_AmazonEKSWorkerNodePolicy,
    aws_iam_role_policy_attachment.node_AmazonEKS_CNI_Policy,
    aws_iam_role_policy_attachment.node_AmazonEC2ContainerRegistryReadOnly,
  ]
}

# IRSA for cluster autoscaler (optional)
resource "aws_iam_role" "cluster_autoscaler" {
  count = var.enable_irsa ? 1 : 0

  name = "${var.cluster_name}-cluster-autoscaler"

  assume_role_policy = jsonencode({
    Statement = [
      {
        Action = "sts:AssumeRoleWithWebIdentity"
        Effect = "Allow"
        Principal = {
          Federated = "arn:${data.aws_partition.current.partition}:iam::${data.aws_caller_identity.current.account_id}:oidc-provider/${aws_eks_cluster.this.identity[0].oidc[0].issuer}"
        }
        Condition = {
          StringEquals = {
            "${aws_eks_cluster.this.identity[0].oidc[0].issuer}:aud" = "sts.amazonaws.com"
            "${aws_eks_cluster.this.identity[0].oidc[0].issuer}:sub" = "system:serviceaccount:kube-system:cluster-autoscaler"
          }
        }
      },
    ]
    Version = "2012-10-17"
  })

  tags = local.common_tags
}

resource "aws_iam_role_policy_attachment" "cluster_autoscaler" {
  count = var.enable_irsa ? 1 : 0

  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/service-role/AmazonEKSClusterAutoscalerPolicy"
  role       = aws_iam_role.cluster_autoscaler[0].name
}

# Security group for EKS cluster
resource "aws_security_group" "cluster" {
  name        = "${var.cluster_name}-cluster"
  description = "EKS cluster security group"
  vpc_id      = var.vpc_id

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = [var.vpc_id != null ? var.vpc_cidr : "0.0.0.0/0"]
    description = "HTTPS access"
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
    description = "All outbound traffic"
  }

  tags = local.common_tags

  depends_on = [aws_eks_cluster.this]
}

# Security group for EKS nodes
resource "aws_security_group" "node" {
  name        = "${var.cluster_name}-node"
  description = "EKS node security group"
  vpc_id      = var.vpc_id

  ingress {
    from_port       = 1025
    to_port         = 65535
    protocol        = "tcp"
    security_groups = [aws_security_group.cluster.id]
    description     = "Node port range"
  }

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
    description = "Cluster API server access"
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
    description = "All outbound traffic"
  }

  tags = local.common_tags
}

# Outputs
output "cluster_arn" {
  description = "ARN of the EKS cluster"
  value       = aws_eks_cluster.this.arn
}

output "cluster_endpoint" {
  description = "Endpoint for EKS control plane"
  value       = aws_eks_cluster.this.endpoint
}

output "cluster_identity" {
  description = "Identity provider information for the cluster"
  value       = aws_eks_cluster.this.identity
}

output "cluster_certificate_authority_data" {
  description = "Base64 encoded certificate data required to communicate with the cluster"
  value       = aws_eks_cluster.this.certificate_authority[0].data
  sensitive   = true
}

output "cluster_security_group_id" {
  description = "Security group ids attached to the cluster control plane"
  value       = aws_security_group.cluster.id
}

output "node_security_group_id" {
  description = "Security group ids attached to the cluster's nodes"
  value       = aws_security_group.node.id
}

output "node_iam_role_arn" {
  description = "ARN of the IAM role associated with EKS nodes"
  value       = aws_iam_role.node.arn
}

output "node_iam_role_name" {
  description = "Name of the IAM role associated with EKS nodes"
  value       = aws_iam_role.node.name
}

output "cluster_iam_role_arn" {
  description = "ARN of the IAM role associated with EKS cluster"
  value       = aws_iam_role.cluster.arn
}

output "cluster_iam_role_name" {
  description = "Name of the IAM role associated with EKS cluster"
  value       = aws_iam_role.cluster.name
}

output "fargate_iam_role_arn" {
  description = "ARN of the IAM role associated with Fargate profiles"
  value       = aws_iam_role.node.arn
}

output "cluster_autoscaler_iam_role_arn" {
  description = "ARN of the IAM role for cluster autoscaler"
  value       = var.enable_irsa ? aws_iam_role.cluster_autoscaler[0].arn : null
}

output "cluster_version" {
  description = "Kubernetes version of the EKS cluster"
  value       = aws_eks_cluster.this.version
}

output "cluster_status" {
  description = "Status of the EKS cluster"
  value       = aws_eks_cluster.this.status
}

output "cluster_oidc_issuer_url" {
  description = "OpenID Connect issuer URL for the cluster"
  value       = aws_eks_cluster.this.identity[0].oidc[0].issuer
}

output "node_group_names" {
  description = "Names of the managed node groups"
  value       = keys(aws_eks_node_group.this)
}

output "fargate_profile_names" {
  description = "Names of the Fargate profiles"
  value       = keys(aws_eks_fargate_profile.this)
}