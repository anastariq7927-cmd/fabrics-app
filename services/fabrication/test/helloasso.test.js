// HelloAsso client and payment rules, against a fake HelloAsso API (no network, no credentials).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  createCheckoutIntent,
  getCheckoutIntent,
  helloAssoConfig,
  paymentOutcome,
  resetHelloAssoToken,
  splitName,
} from '../src/helloasso.js';
import { paymentDecision, returnUrls, toCents } from '../src/payments.js';

// ---------- Fake HelloAsso ----------
const fake = {
  tokenCalls: [],
  created: [],
  intents: new Map(),
  expiresIn: 1799,
  rejectPayer: false,
  revokeNext: false,
};
let server;
let issued = 0;

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => resolve(data));
  });
}

before(async () => {
  server = http.createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const raw = await readBody(req);
    if (req.url === '/oauth2/token') {
      const form = Object.fromEntries(new URLSearchParams(raw));
      fake.tokenCalls.push(form.grant_type);
      if (form.grant_type === 'client_credentials' && (form.client_id !== 'id' || form.client_secret !== 'secret'))
        return send(401, { error: 'invalid_client' });
      issued += 1;
      return send(200, { access_token: `t${issued}`, refresh_token: `r${issued}`, token_type: 'bearer', expires_in: fake.expiresIn });
    }
    if (!req.headers.authorization?.startsWith('Bearer t')) return send(401, {});
    if (fake.revokeNext) {
      fake.revokeNext = false;
      return send(401, { message: 'token revoked' });
    }
    const base = '/v5/organizations/fabrics-metz/checkout-intents';
    if (req.method === 'POST' && req.url === base) {
      const body = JSON.parse(raw);
      if (fake.rejectPayer && body.payer) return send(400, { errors: [{ message: 'payer.lastName invalid' }] });
      fake.created.push(body);
      const id = 1000 + fake.created.length;
      fake.intents.set(String(id), { id, redirectUrl: `https://checkout.example/${id}`, metadata: body.metadata });
      return send(200, { id, redirectUrl: `https://checkout.example/${id}` });
    }
    const m = req.url.match(/^\/v5\/organizations\/fabrics-metz\/checkout-intents\/(\d+)$/);
    if (req.method === 'GET' && m) return fake.intents.has(m[1]) ? send(200, fake.intents.get(m[1])) : send(404, {});
    send(404, {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  Object.assign(process.env, {
    HELLOASSO_API_URL: `http://127.0.0.1:${server.address().port}`,
    HELLOASSO_CLIENT_ID: 'id',
    HELLOASSO_CLIENT_SECRET: 'secret',
    HELLOASSO_ORG_SLUG: 'fabrics-metz',
    HELLOASSO_ENV: 'sandbox',
  });
});

after(() => server.close());

beforeEach(() => {
  resetHelloAssoToken();
  fake.tokenCalls = [];
  fake.created = [];
  fake.expiresIn = 1799;
  fake.rejectPayer = false;
  fake.revokeNext = false;
});

const checkout = (extra = {}) => ({
  amountCents: 5970,
  itemName: 'FabriCS FAB-2026-0012',
  returnUrl: 'https://site.example/fr/fabrication/suivi/abc?payment=return',
  backUrl: 'https://site.example/fr/fabrication/suivi/abc?payment=back',
  errorUrl: 'https://site.example/fr/fabrication/suivi/abc?payment=error',
  payer: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' },
  metadata: { payment_id: '00000000-0000-0000-0000-000000000001', reference: 'FAB-2026-0012' },
  ...extra,
});

// ---------- Configuration ----------

test('config: sandbox by default, enabled only with id, secret and organization', () => {
  const config = helloAssoConfig();
  assert.equal(config.env, 'sandbox');
  assert.equal(config.enabled, true);
  const saved = process.env.HELLOASSO_ORG_SLUG;
  delete process.env.HELLOASSO_ORG_SLUG;
  assert.equal(helloAssoConfig().enabled, false);
  process.env.HELLOASSO_ORG_SLUG = saved;
});

// ---------- OAuth2 ----------

test('token: one client-credentials request for several API calls', async () => {
  const config = helloAssoConfig();
  await createCheckoutIntent(config, checkout());
  await createCheckoutIntent(config, checkout());
  assert.deepEqual(fake.tokenCalls, ['client_credentials']);
});

test('token: concurrent calls share a single token request', async () => {
  const config = helloAssoConfig();
  await Promise.all([1, 2, 3].map(() => createCheckoutIntent(config, checkout())));
  assert.deepEqual(fake.tokenCalls, ['client_credentials']);
});

test('token: an expired access token is renewed with the refresh token', async () => {
  fake.expiresIn = 30; // already inside the 60 s safety margin
  const config = helloAssoConfig();
  await createCheckoutIntent(config, checkout());
  await createCheckoutIntent(config, checkout());
  assert.deepEqual(fake.tokenCalls, ['client_credentials', 'refresh_token']);
});

test('token: a token revoked by HelloAsso is replaced once and the call retried', async () => {
  const config = helloAssoConfig();
  await createCheckoutIntent(config, checkout());
  fake.revokeNext = true;
  const intent = await createCheckoutIntent(config, checkout());
  assert.ok(intent.redirectUrl);
  assert.equal(fake.tokenCalls.length, 2);
});

test('token: wrong credentials fail with the HTTP status', async () => {
  process.env.HELLOASSO_CLIENT_SECRET = 'wrong';
  try {
    await assert.rejects(createCheckoutIntent(helloAssoConfig(), checkout()), (err) => err.status === 401);
  } finally {
    process.env.HELLOASSO_CLIENT_SECRET = 'secret';
  }
});

// ---------- Checkout ----------

test('checkout: sends the exact amount in cents, no donation, our metadata', async () => {
  const intent = await createCheckoutIntent(helloAssoConfig(), checkout());
  const body = fake.created[0];
  assert.equal(body.totalAmount, 5970);
  assert.equal(body.initialAmount, 5970);
  assert.equal(body.containsDonation, false);
  assert.equal(body.metadata.reference, 'FAB-2026-0012');
  assert.equal(body.payer.email, 'ada@example.com');
  assert.match(intent.redirectUrl, /^https:\/\/checkout\.example\//);
});

test('checkout: payer refused by HelloAsso → created again without the payer', async () => {
  fake.rejectPayer = true;
  const intent = await createCheckoutIntent(helloAssoConfig(), checkout());
  assert.ok(intent.id);
  assert.equal(fake.created.length, 1);
  assert.equal(fake.created[0].payer, undefined);
});

test('checkout: reads an intent back', async () => {
  const config = helloAssoConfig();
  const { id } = await createCheckoutIntent(config, checkout());
  const intent = await getCheckoutIntent(config, id);
  assert.equal(intent.id, id);
  assert.equal(intent.order, undefined);
});

// ---------- Outcome ----------

test('outcome: no order means not paid', () => {
  assert.deepEqual(paymentOutcome({ id: 1 }), { paid: false });
});

test('outcome: an order whose payments are not authorized is not paid', () => {
  assert.equal(paymentOutcome({ order: { id: 9, payments: [{ state: 'Refused', amount: 5970 }] } }).paid, false);
});

test('outcome: authorized payments → paid, amount in cents and order id', () => {
  const out = paymentOutcome({ order: { id: 9, payments: [{ state: 'Authorized', amount: 5970, date: '2026-12-11T10:00:00Z' }] } });
  assert.deepEqual(out, { paid: true, orderId: 9, paidCents: 5970, paidAt: '2026-12-11T10:00:00Z' });
});

// ---------- Payment rules ----------

const quoted = { status: 'quoted', quote: { total: 59.7 } };
const payment = { amount_cents: 5970 };

test('decision: exact payment of the current quote moves the request to paid', () => {
  assert.deepEqual(paymentDecision({ payment, request: quoted, outcome: { paid: true, paidCents: 5970 } }), {
    paid: true,
    advance: true,
    mismatch: false,
  });
});

test('decision: a tip on top of the amount is fine', () => {
  assert.equal(paymentDecision({ payment, request: quoted, outcome: { paid: true, paidCents: 6170 } }).advance, true);
});

test('decision: less than asked → not advanced, flagged for the team', () => {
  const d = paymentDecision({ payment, request: quoted, outcome: { paid: true, paidCents: 1000 } });
  assert.equal(d.advance, false);
  assert.equal(d.mismatch, true);
});

test('decision: the quote changed after the checkout was opened → flagged, not advanced', () => {
  const d = paymentDecision({ payment, request: { status: 'quoted', quote: { total: 80 } }, outcome: { paid: true, paidCents: 5970 } });
  assert.deepEqual([d.advance, d.mismatch], [false, true]);
});

test('decision: request already marked paid by hand → nothing to change, no alert', () => {
  const d = paymentDecision({ payment, request: { status: 'paid', quote: { total: 59.7 } }, outcome: { paid: true, paidCents: 5970 } });
  assert.deepEqual([d.advance, d.mismatch], [false, false]);
});

test('decision: not paid → nothing happens', () => {
  assert.deepEqual(paymentDecision({ payment, request: quoted, outcome: { paid: false } }), { paid: false, advance: false, mismatch: false });
});

test('cents: euro amounts with float noise round to the right cent', () => {
  assert.equal(toCents(19.9 * 3), 5970);
  assert.equal(toCents(0.1 + 0.2), 30);
});

test('return URLs point to the tracking page in the request language', () => {
  process.env.PUBLIC_SITE_URL = 'https://fabrics.example/';
  const urls = returnUrls({ locale: 'pt', tracking_token: 'abc' });
  assert.equal(urls.returnUrl, 'https://fabrics.example/pt/fabrication/suivi/abc?payment=return');
  assert.equal(urls.errorUrl, 'https://fabrics.example/pt/fabrication/suivi/abc?payment=error');
});

test('names: split for HelloAsso, a single word is not enough', () => {
  assert.deepEqual(splitName('Ada King Lovelace'), { firstName: 'Ada King', lastName: 'Lovelace' });
  assert.equal(splitName('Ada'), null);
});
