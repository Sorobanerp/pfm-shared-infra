locals {
  enabled = trimspace(var.datadog_app_key_secret_arn) != ""
  dashboard_json = replace(
    file("${path.module}/../../../observability/datadog/dashboard-pfm-pulse-executive.json"),
    "$env",
    var.environment
  )
  monitors_json = replace(
    file("${path.module}/../../../observability/datadog/monitors-slo.json"),
    "$env",
    var.environment
  )
}
