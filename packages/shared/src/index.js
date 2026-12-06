import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { createClient } from '@supabase/supabase-js';

// Every service reads the single .env at the repo root (docker-compose injects env directly).
const rootEnv = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env');
dotenv.config({ path: rootEnv });

export const LOCALES = ['fr', 'en', 'pt'];

// Private Storage bucket holding the design files sent with fabrication requests.
export const FAB_BUCKET = 'fab-files';

// A person's name: letters (any alphabet), spaces, apostrophes, dots and hyphens. Rejects digits,
// URLs and markup, so the name cannot carry a phishing link into the emails we send. A dot must be
// followed by a space or end the name ("J. R. R." yes, "evil.example" no).
export const PERSON_NAME = /^(?!.*\.[\p{L}\p{M}])[\p{L}\p{M}][\p{L}\p{M}' .\-’]*$/u;

/** Compares two secrets in constant time (false when either is missing). */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const left = crypto.createHash('sha256').update(a).digest();
  const right = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(left, right) && a.length === b.length;
}

/** INTERNAL_TOKEN guards service-to-service calls: refuse to start without a strong one in production. */
export function internalToken() {
  const token = process.env.INTERNAL_TOKEN ?? '';
  if (process.env.NODE_ENV === 'production' && token.length < 32) {
    throw new Error('INTERNAL_TOKEN must be set to a random value of at least 32 characters');
  }
  return token;
}

/** Escapes LIKE wildcards so user input matches literally in an ilike filter. */
export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Appends an entry to the read audit trail (public.admin_access_log) as the signed-in admin.
 * The insert runs under RLS, so only admins can write and only as themselves.
 */
export async function logAccess(db, actorEmail, action, subject) {
  const { error } = await db.from('admin_access_log').insert({ actor_email: actorEmail ?? null, action, subject: String(subject).slice(0, 254) });
  if (error) throw error;
}
export const DEFAULT_LOCALE = 'fr';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

// Service role: bypasses RLS. Only for writes that anonymous visitors trigger (contact form).
let serviceClient;
export function supabaseService() {
  serviceClient ??= createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), clientOptions);
  return serviceClient;
}

// Publishable key: subject to RLS, enough for public reads.
let publicClient;
export function supabasePublic() {
  publicClient ??= createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_PUBLISHABLE_KEY'), clientOptions);
  return publicClient;
}

// Acts as the signed-in user, so RLS (private.is_admin()) decides what they can touch.
export function supabaseAsUser(accessToken) {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_PUBLISHABLE_KEY'), {
    ...clientOptions,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

// Links built by supabase-js start with SUPABASE_URL. On a self-hosted server that is the internal
// gateway (http://supabase-api:8000), which browsers cannot reach, so links handed to the browser
// are rewritten to SUPABASE_PUBLIC_URL (proxied by Caddy). Unchanged when it is not set.
export function toPublicSupabaseUrl(url) {
  const publicBase = process.env.SUPABASE_PUBLIC_URL?.replace(/\/+$/, '');
  const internalBase = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  if (!url || !publicBase || !internalBase || publicBase === internalBase) return url;
  return url.startsWith(internalBase) ? publicBase + url.slice(internalBase.length) : url;
}

export function bearerToken(req) {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

export function resolveLocale(value) {
  return LOCALES.includes(value) ? value : DEFAULT_LOCALE;
}

// Picks one language out of a {fr,en,pt} jsonb column, falling back to French.
export function t(field, locale) {
  if (!field || typeof field !== 'object') return field ?? null;
  return field[locale] || field[DEFAULT_LOCALE] || null;
}

export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(new HttpError(400, 'Invalid request', result.error.flatten().fieldErrors));
    }
    req[source === 'body' ? 'body' : 'validated'] = result.data;
    next();
  };
}

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createService(name) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.get('/health', (_req, res) => res.json({ service: name, status: 'ok', time: new Date().toISOString() }));

  const listen = (port) => {
    app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
    app.use((err, _req, res, _next) => {
      const status = err.status ?? 500;
      if (status >= 500) console.error(`[${name}]`, err);
      res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message, details: err.details });
    });
    // Outside Docker the services only listen on this machine: on a shared network (school Wi-Fi)
    // nobody else can reach the internal services. LISTEN_HOST=0.0.0.0 overrides it.
    const host = process.env.LISTEN_HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
    return app.listen(port, host, () => console.log(`[${name}] listening on ${host}:${port}`));
  };

  return { app, listen };
}
