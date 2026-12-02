variable "environment" {
  description = "Target environment (dev or prod)"
  type        = string
}

variable "datadog_site" {
  description = "Datadog SaaS site (us3.datadoghq.com)"
  type        = string
  default     = "us3.datadoghq.com"
}

variable "datadog_app_key_secret_arn" {
  description = "Optional Secrets Manager ARN for Datadog Application Key; when empty, module stays dormant (Zero-Touch)"
  type        = string
  default     = ""
}
