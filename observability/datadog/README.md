# Observability as Code — Datadog (`us3.datadoghq.com`)

Este diretorio versiona o **Dashboard Executivo** e os **4 Monitores SLO Criticos** da plataforma PFM Core Banking para `dev` e `prod` (ADR-010):

- `dashboard-pfm-pulse-executive.json` — **PFM Pulse — Saude, SLOs & FinOps**
- `monitors-slo.json` — Monitores de latencia `p95 > 120ms` (`pfm-ingestion-bff-go`), `p95 > 40ms` (`pfm-forecast-engine-go`), erros `HTTP 5xx > 1%` (5m) e erros na Lambda `pfm-ai-worker-python` (`Errors > 0`).

## Ativacao com Um Clique (Protocolo Zero-Touch Secrets)

O envio de traces e logs pelos containers usa apenas `DD_API_KEY` (ja ativa no AWS Secrets Manager).  
Para criar/sincronizar Dashboards e Monitores via API Datadog (`us3.datadoghq.com`), cadastre a **Datadog Application Key** na organizacao GitHub:

```bash
gh secret set DD_APP_KEY --org Sorobanerp
```

Em seguida, o modulo opcional `terraform/modules/datadog-observability` (habilitado quando `var.datadog_app_key_secret_arn != ""`) ou a pipeline CI aplica os artefatos automaticamente em `dev` e `prod`.
