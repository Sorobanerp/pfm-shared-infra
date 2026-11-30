output "ecs_cluster_id" {
  description = "ECS Cluster ID"
  value       = aws_ecs_cluster.pfm_pilot.id
}

output "ecs_cluster_name" {
  description = "ECS Cluster Name"
  value       = aws_ecs_cluster.pfm_pilot.name
}

output "ecs_cluster_arn" {
  description = "ECS Cluster ARN"
  value       = aws_ecs_cluster.pfm_pilot.arn
}

output "cloud_map_namespace_id" {
  description = "Cloud Map / Service Connect Namespace ID"
  value       = aws_service_discovery_private_dns_namespace.pfm_internal.id
}

output "cloud_map_namespace_arn" {
  description = "Cloud Map / Service Connect Namespace ARN"
  value       = aws_service_discovery_private_dns_namespace.pfm_internal.arn
}

output "cloud_map_namespace_name" {
  description = "Cloud Map / Service Connect Namespace Name (pfm.internal)"
  value       = aws_service_discovery_private_dns_namespace.pfm_internal.name
}

output "ecs_tasks_security_group_id" {
  description = "Security Group ID for ECS tasks"
  value       = aws_security_group.ecs_tasks.id
}

output "alb_security_group_id" {
  description = "Public ALB Security Group ID"
  value       = aws_security_group.alb.id
}

output "alb_access_logs_bucket_id" {
  description = "S3 Bucket ID for ALB Access Logs"
  value       = aws_s3_bucket.alb_access_logs.id
}

output "alb_dns_name" {
  description = "Public ALB DNS Name"
  value       = try(aws_lb.public[0].dns_name, "")
}

output "bff_target_group_arn" {
  description = "ALB Target Group ARN for pfm-ingestion-bff-go"
  value       = try(aws_lb_target_group.ingestion_bff[0].arn, "")
}
