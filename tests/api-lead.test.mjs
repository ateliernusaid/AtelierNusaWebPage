import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/lead.js';

const ENV = { AGENT_WEBHOOK_URL: 'https://agent.example.com', AGENT_WEBHOOK_KEY: 'test-key' };

let fetchCalls = [];
let fetchResponse = { ok: true, status: 200, json: async () => ({ success: true, leadId: 'test-lead' }) };

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    setStatusCalled: false,
    status(code) { this.statusCode = code; this.setStatusCalled = true; return this; },
    setHeader() {},
    json(payload) { this.body = payload; return this; },
  };
}

function setup({ env = ENV, forwardedFor = '203.0.113.10', body = {} } = {}) {
  for (const key of ['AGENT_WEBHOOK_URL', 'AGENT_WEBHOOK_KEY']) {
    if (env[key]) process.env[key] = env[key];
    else delete process.env[key];
  }
  fetchCalls = [];
  globalThis.fetch = async (url, init) => {
    fetchCalls.push({ url: String(url), init });
    return fetchResponse;
  };
  const req = { method: 'POST', headers: { 'x-forwarded-for': forwardedFor }, body };
  return { req, res: mockRes() };
}

test('rejects non-POST methods with 405', async () => {
  const { res } = setup();
  const result = await handler({ method: 'GET', headers: {} }, res);
  assert.equal(result.statusCode, 405);
});

test('falls back to the first-party relay when webhook env is not configured', async () => {
  const { req, res } = setup({ env: {}, body: { name: 'Relay Fallback' } });
  const result = await handler(req, res);
  assert.equal(result.statusCode, 200);
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://tracker.ateliernusa.id/relay/lead');
  assert.equal(fetchCalls[0].init.headers['X-Webhook-Key'], undefined);
});

test('rejects payloads with no contact field (400)', async () => {
  const { req, res } = setup({ body: { page: '/x' } });
  const result = await handler(req, res);
  assert.equal(result.statusCode, 400);
});

test('honeypot filled: accepts silently without calling the webhook', async () => {
  const { req, res } = setup({ body: { name: 'Bot', website: 'http://spam.example' }, forwardedFor: '198.51.100.1' });
  const result = await handler(req, res);
  assert.equal(result.statusCode, 202);
  assert.deepEqual(result.body, { success: true, accepted: false });
  assert.equal(fetchCalls.length, 0);
});

test('rejects invalid phone formats (400)', async () => {
  for (const phone of ['abc', 'call me maybe at home', '<script>alert(1)</script>1234567890123456789012345']) {
    const { req, res } = setup({ body: { name: 'A', phone }, forwardedFor: '198.51.100.2' });
    const result = await handler(req, res);
    assert.equal(result.statusCode, 400, `phone="${phone}" should be rejected`);
  }
});

test('rejects invalid email formats (400)', async () => {
  const { req, res } = setup({ body: { email: 'not-an-email' }, forwardedFor: '198.51.100.3' });
  const result = await handler(req, res);
  assert.equal(result.statusCode, 400);
});

test('accepts a valid lead and forwards qualification and attribution fields', async () => {
  const { req, res } = setup({ body: {
    name: 'Andi',
    phone: '+62 851-9064-5078',
    message: 'Villa di Senggigi',
    location: 'Senggigi',
    stage: 'Sudah punya lahan',
    projectType: 'Villa / Premium',
    budget: 'Rp1–3 miliar',
    cta_id: 'homepage_form_submit',
    build_id: 'release-contract',
    session_id: 'session-valid-lead',
    page: '/',
    landing_page: '/',
    referrer: 'https://www.google.com/',
    lead_source: 'instagram/social',
    form_id: 'homepage-lead-form',
    form_name: 'homepage',
    utm_source: 'instagram',
    fbclid: 'fbclid-api-contract',
  }, forwardedFor: '198.51.100.4' });
  const result = await handler(req, res);
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.body, { success: true, leadId: 'test-lead' });
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://tracker.ateliernusa.id/relay/lead');
  assert.equal(fetchCalls[0].init.headers['X-Webhook-Key'], 'test-key');
  const sent = JSON.parse(fetchCalls[0].init.body);
  assert.equal(sent.name, 'Andi');
  assert.equal(sent.location, 'Senggigi');
  assert.equal(sent.stage, 'Sudah punya lahan');
  assert.equal(sent.budget, 'Rp1–3 miliar');
  assert.equal(sent.page, '/');
  assert.equal(sent.referrer, 'https://www.google.com/');
  assert.equal(sent.cta_id, 'homepage_form_submit');
  assert.equal(sent.build_id, 'release-contract');
  assert.equal(sent.session_id, 'session-valid-lead');
  assert.equal(sent.utm_source, 'instagram');
  assert.equal(sent.landing_page, '/');
  assert.equal(sent.lead_source, 'instagram/social');
  assert.equal(sent.form_id, 'homepage-lead-form');
  assert.equal(sent.form_name, 'homepage');
  assert.equal(sent.fbclid, 'fbclid-api-contract');
});

test('accepts the additive cta_id field and forwards it to the agent', async () => {
  const { req, res } = setup({ body: { name: 'Cta Test', ctaId: 'cost_guide_form_submit' }, forwardedFor: '198.51.100.40' });
  const result = await handler(req, res);
  assert.equal(result.statusCode, 200);
  const sent = JSON.parse(fetchCalls[0].init.body);
  assert.equal(sent.cta_id, 'cost_guide_form_submit');
});

test('upstream failure is masked as 502 without leaking the upstream body', async () => {
  fetchResponse = { ok: false, status: 500, json: async () => ({ internal: 'secret' }) };
  try {
    const { req, res } = setup({ body: { name: 'Budi' }, forwardedFor: '198.51.100.5' });
    const result = await handler(req, res);
    assert.equal(result.statusCode, 502);
    assert.ok(!JSON.stringify(result.body).includes('secret'));
  } finally {
    fetchResponse = { ok: true, status: 200, json: async () => ({}) };
  }
});
test('rejects a 2xx upstream response without a successful acknowledgment', async () => {
  fetchResponse = { ok: true, status: 200, json: async () => ({}) };
  try {
    const { req, res } = setup({ body: { name: 'No Ack' }, forwardedFor: '198.51.100.6' });
    const result = await handler(req, res);
    assert.equal(result.statusCode, 502);
    assert.ok(!JSON.stringify(result.body).includes('internal'));
  } finally {
    fetchResponse = { ok: true, status: 200, json: async () => ({ success: true, leadId: 'test-lead' }) };
  }
});

test('tries the relay before the configured host so a dead host costs nothing', async () => {
  const { req, res } = setup({ body: { name: 'Order Check' }, forwardedFor: '198.51.100.7' });
  globalThis.fetch = async (url) => {
    fetchCalls.push({ url: String(url) });
    return { ok: true, status: 200, json: async () => ({ success: true, leadId: 'relay-lead' }) };
  };
  const result = await handler(req, res);
  assert.equal(result.statusCode, 200);
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, 'https://tracker.ateliernusa.id/relay/lead');
});

test('falls through to the configured host when the relay rejects the lead', async () => {
  const { req, res } = setup({ body: { name: 'Network Fallback' }, forwardedFor: '198.51.100.9' });
  globalThis.fetch = async (url) => {
    fetchCalls.push({ url: String(url) });
    if (String(url).startsWith('https://tracker.ateliernusa.id')) throw new Error('ETIMEDOUT');
    return { ok: true, status: 200, json: async () => ({ success: true, leadId: 'direct-lead' }) };
  };
  const result = await handler(req, res);
  assert.equal(result.statusCode, 200);
  assert.equal(fetchCalls.length, 2);
  assert.equal(fetchCalls[1].url, 'https://agent.example.com/webhook/lead');
});

test('reports 502 when every candidate rejects the lead', async () => {
  const { req, res } = setup({ body: { name: 'All Fail' }, forwardedFor: '198.51.100.8' });
  globalThis.fetch = async (url) => {
    fetchCalls.push({ url: String(url) });
    return { ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) };
  };
  const result = await handler(req, res);
  assert.equal(result.statusCode, 502);
});

test('probe requests require and preserve an explicit dry-run acknowledgment', async () => {
  fetchResponse = { ok: true, status: 200, json: async () => ({ success: true, dry_run: true }) };
  try {
    const { req, res } = setup({ body: { name: 'PROD-PROBE', __probe: true }, forwardedFor: '198.51.100.10' });
    const result = await handler(req, res);
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.body, { success: true, dry_run: true, accepted: false });
    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, 'https://tracker.ateliernusa.id/relay/lead');
    assert.equal(JSON.parse(fetchCalls[0].init.body).source, 'e2e_test');
  } finally {
    fetchResponse = { ok: true, status: 200, json: async () => ({ success: true, leadId: 'test-lead' }) };
  }
});

test('a real submission is never downgraded to the dry-run source', async () => {
  const { req, res } = setup({ body: { name: 'Real Lead', phone: '+628123456789' }, forwardedFor: '198.51.100.11' });
  await handler(req, res);
  const sent = JSON.parse(fetchCalls[0].init.body);
  assert.equal(sent.source, 'website');
});

test('rate-limits a single IP after 5 requests per minute', async () => {
  const ip = '192.0.2.99';
  let last;
  for (let i = 0; i < 6; i++) {
    const { req, res } = setup({ body: { name: 'Spam' + i }, forwardedFor: ip });
    last = await handler(req, res);
  }
  assert.equal(last.statusCode, 429);
});

test('ordinary requests reject false success without a stored lead ID or with a dry-run flag', async () => {
  try {
    for (const [index, body] of [{ success: true }, { success: true, dry_run: true, leadId: 'not-real' }].entries()) {
      fetchResponse = { ok: true, status: 200, json: async () => body };
      const { req, res } = setup({ body: { name: 'Contract only' }, forwardedFor: `198.51.100.${60 + index}` });
      assert.equal((await handler(req, res)).statusCode, 502);
    }
  } finally {
    fetchResponse = { ok: true, status: 200, json: async () => ({ success: true, leadId: 'test-lead' }) };
  }
});

test('probe rejects an acknowledgment that does not explicitly confirm dry-run', async () => {
  const { req, res } = setup({ body: { name: 'Contract only', __probe: true }, forwardedFor: '198.51.100.62' });
  assert.equal((await handler(req, res)).statusCode, 502);
});

test('internal traffic is acknowledged without contacting any upstream', async () => {
  const { req, res } = setup({ body: { traffic_kind: 'internal' }, forwardedFor: '198.51.100.63' });
  const result = await handler(req, res);
  assert.equal(result.body.dry_run, true);
  assert.equal(result.body.accepted, false);
  assert.equal(fetchCalls.length, 0);
});
