// HelloAsso API v5 client (Checkout): OAuth2 client credentials, checkout intents.
// Docs: https://dev.helloasso.com/docs/int%C3%A9grer-le-paiement-sur-votre-site
//
// Configuration (server .env only, never in the front-end):
//   HELLOASSO_ENV            sandbox (default) | production
//   HELLOASSO_CLIENT_ID      API key of the association ("Mon compte > Intégrations et API")
//   HELLOASSO_CLIENT_SECRET
//   HELLOASSO_ORG_SLUG       e.g. fabrics-metz (from the association's HelloAsso URL)
//   HELLOASSO_API_URL        optional override of the API host (tests)

// An unreachable HelloAsso must not keep the payer waiting long (the page then offers the quote link).
const TIMEOUT_MS = 8000;
const DEFAULT_HOSTS = { sandbox: 'https://api.helloasso-sandbox.com', production: 'https://api.helloasso.com' };

export class HelloAssoError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export function helloAssoConfig() {
  const env = process.env.HELLOASSO_ENV === 'production' ? 'production' : 'sandbox';
  const config = {
    env,
    baseUrl: (process.env.HELLOASSO_API_URL || DEFAULT_HOSTS[env]).replace(/\/$/, ''),
    clientId: process.env.HELLOASSO_CLIENT_ID ?? '',
    clientSecret: process.env.HELLOASSO_CLIENT_SECRET ?? '',
    orgSlug: process.env.HELLOASSO_ORG_SLUG ?? '',
  };
  config.enabled = Boolean(config.clientId && config.clientSecret && config.orgSlug);
  return config;
}

// ---------- OAuth2 ----------
// The auth API allows only 50 token requests per hour: the access token (30 min) is cached and
// renewed with the refresh token (30 days, rotated on every use). One request at a time.
let token = null; // { access, refresh, expiresAt, refreshExpiresAt, key }
let pending = null;

/** Forgets the cached token (tests, or after the credentials change). */
export function resetHelloAssoToken() {
  token = null;
  pending = null;
}

async function requestToken(config, form) {
  const res = await fetch(`${config.baseUrl}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.access_token) throw new HelloAssoError(res.status, 'HelloAsso authentication failed', body);
  const now = Date.now();
  return {
    access: body.access_token,
    refresh: body.refresh_token ?? null,
    expiresAt: now + (Number(body.expires_in) || 1799) * 1000,
    refreshExpiresAt: now + 29 * 24 * 3600 * 1000,
    key: config.clientId,
  };
}

async function getToken(config) {
  const now = Date.now();
  if (token && token.key === config.clientId && token.expiresAt - 60_000 > now) return token.access;
  pending ??= (async () => {
    try {
      if (token?.refresh && token.key === config.clientId && token.refreshExpiresAt > now) {
        try {
          token = await requestToken(config, { grant_type: 'refresh_token', refresh_token: token.refresh });
          return token.access;
        } catch {
          // Refresh token revoked or expired: fall back to the client credentials below.
        }
      }
      token = await requestToken(config, {
        grant_type: 'client_credentials',
        client_id: config.clientId,
        client_secret: config.clientSecret,
      });
      return token.access;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

async function call(config, method, path, body, retried = false) {
  const access = await getToken(config);
  const res = await fetch(`${config.baseUrl}/v5${path}`, {
    method,
    headers: { authorization: `Bearer ${access}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // A token revoked on HelloAsso's side: get a fresh one once.
  if (res.status === 401 && !retried) {
    token = null;
    return call(config, method, path, body, true);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new HelloAssoError(res.status, `HelloAsso ${method} ${path} answered ${res.status}`, data);
  return data;
}

// ---------- Checkout ----------

const org = (config) => `/organizations/${encodeURIComponent(config.orgSlug)}`;

/**
 * Creates a checkout intent and returns { id, redirectUrl }. The redirect URL is valid 15 minutes.
 * HelloAsso checks payer names and e-mail; if it refuses them, the checkout is created without
 * the payer (they type their details on HelloAsso instead).
 */
export async function createCheckoutIntent(config, { amountCents, itemName, returnUrl, backUrl, errorUrl, payer, metadata }) {
  const body = {
    totalAmount: amountCents,
    initialAmount: amountCents,
    itemName: itemName.slice(0, 250),
    backUrl,
    errorUrl,
    returnUrl,
    containsDonation: false,
    metadata,
  };
  try {
    return await call(config, 'POST', `${org(config)}/checkout-intents`, payer ? { ...body, payer } : body);
  } catch (err) {
    if (payer && err instanceof HelloAssoError && err.status === 400) {
      return call(config, 'POST', `${org(config)}/checkout-intents`, body);
    }
    throw err;
  }
}

export function getCheckoutIntent(config, id) {
  return call(config, 'GET', `${org(config)}/checkout-intents/${encodeURIComponent(id)}`);
}

/**
 * Reads the outcome of a checkout intent. HelloAsso only returns `order` once the payment is
 * authorized; its payments say how much was actually charged.
 */
export function paymentOutcome(intent) {
  const order = intent?.order;
  if (!order) return { paid: false };
  const authorized = (order.payments ?? []).filter((p) => p.state === 'Authorized');
  if (authorized.length === 0) return { paid: false };
  // Amount charged, in cents. It may include the payer's optional tip to HelloAsso, so callers
  // compare it with ">=" against the amount asked for.
  const paidCents = authorized.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const paidAt = authorized.map((p) => p.date).filter(Boolean).sort()[0] ?? new Date().toISOString();
  return { paid: true, orderId: order.id ?? null, paidCents, paidAt };
}

/** Splits a full name into the first/last name HelloAsso expects. */
export function splitName(fullName) {
  const parts = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return null;
  return { firstName: parts.slice(0, -1).join(' ').slice(0, 255), lastName: parts.at(-1).slice(0, 255) };
}
