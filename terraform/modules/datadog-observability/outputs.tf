output "datadog_observability_enabled" {
  description = "Whether Datadog Dashboard/Monitors API provisioning is active (requires DD_APP_KEY)"
  value       = local.enabled
}

output "dashboard_definition_sha256" {
  description = "SHA-256 checksum of the rendered Datadog Executive Dashboard JSON"
  value       = sha256(local.dashboard_json)
}

output "monitors_definition_sha256" {
  description = "SHA-256 checksum of the rendered Datadog SLO Monitors JSON"
  value       = sha256(local.monitors_json)
}
