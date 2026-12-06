import http from 'k6/http';
import { check, sleep } from 'k6';
import encoding from 'k6/encoding';

// =============================================================================
// PFM Core Banking — Controlled Dev Stress Baseline (6 min total, max 20 VUs)
// - Stage 1: 1m @ 2 VUs (Warm-up Valkey / HikariCP)
// - Stage 2: 3m @ 10 VUs (Sustained moderate load)
// - Stage 3: 2m @ 20 VUs (Controlled dev peak, gracefulRampDown: 15s)
// - Keeps GET /health out of the burst loop to preserve Grafana Loki 50GB quota
// - Distributes synthetic tenant IDs per VU for read/simulation traffic so no
//   single tenant exceeds the BFF's 120 req/min rate limiter guardrail
// =============================================================================

const BASE_URL = __ENV.PFM_ALB_URL || 'http://pfm-public-alb-dev-370209409.us-east-2.elb.amazonaws.com';
const PRIMARY_TENANT_ID = __ENV.PFM_TENANT_ID || '11111111-1111-1111-1111-111111111111';

function tenantForVu(vu) {
  if (vu <= 1) {
    return PRIMARY_TENANT_ID;
  }
  const suffix = String(vu).padStart(12, '0');
  return `11111111-1111-4111-8111-${suffix}`;
}

function buildJwtForTenant(tenantId) {
  const header = encoding.b64encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'rawurl');
  const payload = encoding.b64encode(
    JSON.stringify({
      sub: '11111111-1111-1111-1111-111111111112',
      tenant_id: tenantId,
      role: 'OWNER',
      email: 'dantas@pfm.local',
      exp: Math.floor(Date.now() / 1000) + 7200,
    }),
    'rawurl',
  );
  const sig = encoding.b64encode('k6-dev-stress-baseline-sig', 'rawurl');
  return `${header}.${payload}.${sig}`;
}

function randomHex(len) {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * 16)];
  }
  return out;
}

function makeHeaders(tenantId) {
  const traceId = randomHex(32);
  const spanId = randomHex(16);
  const token = __ENV.PFM_JWT || buildJwtForTenant(tenantId);
  return {
    Authorization: `Bearer ${token}`,
    'X-Tenant-ID': tenantId,
    'Content-Type': 'application/json',
    traceparent: `00-${traceId}-${spanId}-01`,
  };
}

export const options = {
  discardResponseBodies: true,
  scenarios: {
    dev_controlled_stress: {
      executor: 'ramping-vus',
      startVUs: 2,
      stages: [
        { duration: '1m', target: 2 },   // Stage 1: Warm-up (Valkey / HikariCP)
        { duration: '3m', target: 10 },  // Stage 2: Moderate sustained load
        { duration: '2m', target: 20 },  // Stage 3: Controlled dev peak (20 VUs)
      ],
      gracefulRampDown: '15s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{service:bff}': ['p(95)<120'],
  },
};

export default function () {
  const iter = __ITER;
  const mod = iter % 10;
  const vuTenant = tenantForVu(__VU);

  if (__VU === 1 && mod === 7) {
    // Primary seeded tenant writes real RN01 transaction to RDS PostgreSQL 16
    const txPayload = JSON.stringify({
      description: `Compra k6 VU1-${iter}`,
      amount: '149.90',
      transaction_date: '2026-12-05',
      competence_month: '2026-12',
      payment_method: 'CREDIT_CARD',
      installments: 3,
      card_last4: '4421',
    });
    const res = http.post(`${BASE_URL}/api/v1/transactions`, txPayload, {
      headers: makeHeaders(PRIMARY_TENANT_ID),
      tags: { service: 'bff', endpoint: 'transactions_rn01' },
      timeout: '10s',
    });
    check(res, { 'transaction 201': (r) => r.status === 201 || r.status === 200 });
  } else if (__VU === 1 && mod === 9) {
    // Primary seeded tenant exercises RN04 NFC-e inflation check
    const suffix = String((iter + 1000) % 999999).padStart(6, '0');
    const nfcePayload = JSON.stringify({
      access_key: `35261212345678000199650010000001231000${suffix}`,
      merchant_name: 'Supermercado Stress k6',
      total_amount: '52.50',
      issued_at: '2026-12-05',
      items: [
        {
          ean: '7891000100103',
          description: 'Cafe 500g',
          quantity: '1',
          unit_price: '26.25',
          total_price: '26.25',
        },
      ],
    });
    const res = http.post(`${BASE_URL}/api/v1/receipts/nfce`, nfcePayload, {
      headers: makeHeaders(PRIMARY_TENANT_ID),
      tags: { service: 'bff', endpoint: 'receipts_nfce_rn04' },
      timeout: '10s',
    });
    check(res, { 'nfce 200': (r) => r.status === 200 || r.status === 201 });
  } else if (mod < 5) {
    // Forecast Engine SAC/Price via gRPC + Valkey
    const simPayload = JSON.stringify(
      mod % 2 === 0
        ? {
            tenant_id: vuTenant,
            contract_id: 'ctr-k6-sac-01',
            amortization_system: 'SAC',
            prepayment_strategy: 'REDUCE_TERM',
            outstanding_balance: '250000.00',
            remaining_installments: 240,
            monthly_interest_rate: '0.0085',
            monthly_insurance_and_fees: '45.00',
            extra_amortization_amount: '15000.00',
          }
        : {
            tenant_id: vuTenant,
            contract_id: 'ctr-k6-price-01',
            amortization_system: 'PRICE',
            prepayment_strategy: 'REDUCE_INSTALLMENT',
            outstanding_balance: '120000.00',
            remaining_installments: 120,
            monthly_interest_rate: '0.0095',
            monthly_insurance_and_fees: '30.00',
            extra_amortization_amount: '10000.00',
          },
    );
    const res = http.post(`${BASE_URL}/api/v1/contracts/simulate`, simPayload, {
      headers: makeHeaders(vuTenant),
      tags: { service: 'bff', endpoint: 'contracts_simulate' },
      timeout: '10s',
    });
    check(res, { 'simulate 200': (r) => r.status === 200 });
  } else {
    // Dashboard aggregation via Core Ledger RDS RLS
    const scope = mod % 2 === 0 ? 'FAMILY' : 'HOLDER_DANTAS';
    const res = http.get(`${BASE_URL}/api/v1/dashboard?scope=${scope}`, {
      headers: makeHeaders(vuTenant),
      tags: { service: 'bff', endpoint: 'dashboard' },
      timeout: '10s',
    });
    check(res, { 'dashboard 200': (r) => r.status === 200 });
  }

  // Pacing <= 100 req/min per VU (< 120 req/min per-tenant Rate Limiter)
  sleep(0.65);
}
