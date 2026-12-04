import http from 'k6/http';
import { check, sleep } from 'k6';
import encoding from 'k6/encoding';

// =============================================================================
// PFM Core Banking — Controlled Dev Stress Baseline (7 min total, max 20 VUs)
// - Keeps GET /health out of the burst loop to preserve Grafana Loki 50GB quota
// - Propagates W3C traceparent on every request for Grafana Cloud Tempo/Loki
// =============================================================================

const BASE_URL = __ENV.PFM_ALB_URL || 'http://pfm-public-alb-dev-370209409.us-east-2.elb.amazonaws.com';
const TENANT_ID = __ENV.PFM_TENANT_ID || '11111111-1111-1111-1111-111111111111';

function buildDevJwt() {
  const header = encoding.b64encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'rawurl');
  const payload = encoding.b64encode(
    JSON.stringify({
      sub: '11111111-1111-1111-1111-111111111112',
      tenant_id: TENANT_ID,
      role: 'OWNER',
      email: 'dantas@pfm.local',
      exp: Math.floor(Date.now() / 1000) + 7200,
    }),
    'rawurl',
  );
  const sig = encoding.b64encode('k6-dev-stress-baseline-sig', 'rawurl');
  return `${header}.${payload}.${sig}`;
}

const JWT_TOKEN = __ENV.PFM_JWT || buildDevJwt();

function randomHex(len) {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * 16)];
  }
  return out;
}

function makeHeaders(extra = {}) {
  const traceId = randomHex(32);
  const spanId = randomHex(16);
  return Object.assign(
    {
      Authorization: `Bearer ${JWT_TOKEN}`,
      'X-Tenant-ID': TENANT_ID,
      'Content-Type': 'application/json',
      traceparent: `00-${traceId}-${spanId}-01`,
    },
    extra,
  );
}

export const options = {
  discardResponseBodies: true,
  scenarios: {
    dev_controlled_stress: {
      executor: 'ramping-vus',
      startVUs: 2,
      stages: [
        { duration: '2m', target: 2 },   // Stage 1: Warm-up (Valkey / HikariCP)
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

const SAC_PAYLOAD = JSON.stringify({
  tenant_id: TENANT_ID,
  contract_id: 'ctr-k6-sac-01',
  amortization_system: 'SAC',
  prepayment_strategy: 'REDUCE_TERM',
  outstanding_balance: '250000.00',
  remaining_installments: 240,
  monthly_interest_rate: '0.0085',
  monthly_insurance_and_fees: '45.00',
  extra_amortization_amount: '15000.00',
});

const PRICE_PAYLOAD = JSON.stringify({
  tenant_id: TENANT_ID,
  contract_id: 'ctr-k6-price-01',
  amortization_system: 'PRICE',
  prepayment_strategy: 'REDUCE_INSTALLMENT',
  outstanding_balance: '120000.00',
  remaining_installments: 120,
  monthly_interest_rate: '0.0095',
  monthly_insurance_and_fees: '30.00',
  extra_amortization_amount: '10000.00',
});

export default function () {
  const iter = __ITER;
  const mod = iter % 10;

  // Weighted realistic mix (40% Dashboard, 30% SAC/Price Forecast+Valkey, 20% RN01 Transactions, 10% RN04 NFC-e)
  if (mod < 4) {
    const scope = mod % 2 === 0 ? 'FAMILY' : 'HOLDER_DANTAS';
    const res = http.get(`${BASE_URL}/api/v1/dashboard?scope=${scope}`, {
      headers: makeHeaders(),
      tags: { service: 'bff', endpoint: 'dashboard' },
      timeout: '10s',
    });
    check(res, { 'dashboard 200': (r) => r.status === 200 });
  } else if (mod < 7) {
    const payload = mod % 2 === 0 ? SAC_PAYLOAD : PRICE_PAYLOAD;
    const res = http.post(`${BASE_URL}/api/v1/contracts/simulate`, payload, {
      headers: makeHeaders(),
      tags: { service: 'bff', endpoint: 'contracts_simulate' },
      timeout: '10s',
    });
    check(res, { 'simulate 200': (r) => r.status === 200 });
  } else if (mod < 9) {
    const txPayload = JSON.stringify({
      description: `Compra k6 VU${__VU}-${iter}`,
      amount: '149.90',
      transaction_date: '2026-12-04',
      competence_month: '2026-12',
      payment_method: 'CREDIT_CARD',
      installments: mod === 7 ? 3 : 1,
      card_last4: '4421',
    });
    const res = http.post(`${BASE_URL}/api/v1/transactions`, txPayload, {
      headers: makeHeaders(),
      tags: { service: 'bff', endpoint: 'transactions_rn01' },
      timeout: '10s',
    });
    check(res, { 'transaction 201': (r) => r.status === 201 || r.status === 200 });
  } else {
    const suffix = String((__VU * 100000 + iter) % 999999).padStart(6, '0');
    const nfcePayload = JSON.stringify({
      access_key: `35261212345678000199650010000001231000${suffix}`,
      merchant_name: 'Supermercado Stress k6',
      total_amount: '52.50',
      issued_at: '2026-12-04',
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
      headers: makeHeaders(),
      tags: { service: 'bff', endpoint: 'receipts_nfce_rn04' },
      timeout: '10s',
    });
    check(res, { 'nfce 200': (r) => r.status === 200 || r.status === 201 });
  }

  sleep(0.5);
}
