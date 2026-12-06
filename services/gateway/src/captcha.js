// ALTCHA proof-of-work captcha for the public forms: self-hosted, no cookies, no third party
// (nothing about the visitor leaves our server). Enabled when ALTCHA_HMAC_KEY is set.
//
// The browser fetches a signed challenge from GET /api/captcha/challenge, solves it in a Web
// Worker and sends the result in the `x-altcha` header with the form. Each solution is accepted
// once (replay protection) and expires after CHALLENGE_TTL_MS.
import crypto from 'node:crypto';
import { Router } from 'express';
import { createChallenge, randomInt, verifySolution } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { HttpError, asyncHandler } from '@fabrics/shared';

const KEY = process.env.ALTCHA_HMAC_KEY ?? '';
export const captchaEnabled = KEY.length > 0;
if (process.env.NODE_ENV === 'production' && captchaEnabled && KEY.length < 32) {
  throw new Error('ALTCHA_HMAC_KEY must be at least 32 characters');
}

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
// Separate secret for the derived-key signature, derived from the main one.
const KEY_SIGNATURE_SECRET = crypto.createHmac('sha256', KEY || 'disabled').update('altcha-key-signature').digest('hex');
const ALGORITHM = 'PBKDF2/SHA-256';

// Solutions already used, kept until their challenge expires.
const used = new Map();
function markUsed(signature) {
  const now = Date.now();
  for (const [sig, expires] of used) if (expires < now) used.delete(sig);
  if (used.has(signature)) return false;
  used.set(signature, now + CHALLENGE_TTL_MS);
  return true;
}

export const captchaRouter = Router();

captchaRouter.get('/', (_req, res) => res.json({ enabled: captchaEnabled }));

captchaRouter.get(
  '/challenge',
  asyncHandler(async (_req, res) => {
    if (!captchaEnabled) throw new HttpError(404, 'Captcha disabled');
    const challenge = await createChallenge({
      algorithm: ALGORITHM,
      cost: 1_000,
      counter: randomInt(2_000, 5_000),
      deriveKey,
      expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      hmacSignatureSecret: KEY,
      hmacKeySignatureSecret: KEY_SIGNATURE_SECRET,
    });
    res.set('Cache-Control', 'no-store');
    res.json(challenge);
  }),
);

function decodePayload(header) {
  try {
    const payload = JSON.parse(Buffer.from(String(header), 'base64').toString('utf8'));
    return payload?.challenge && payload?.solution ? payload : null;
  } catch {
    return null;
  }
}

/** Middleware for the public form endpoints: rejects the request without a valid, unused solution. */
export function requireCaptcha(req, _res, next) {
  if (!captchaEnabled) return next();
  const payload = decodePayload(req.headers['x-altcha']);
  if (!payload) return next(new HttpError(400, 'Captcha required'));
  verifySolution({
    challenge: payload.challenge,
    solution: payload.solution,
    deriveKey,
    hmacSignatureSecret: KEY,
    hmacKeySignatureSecret: KEY_SIGNATURE_SECRET,
  })
    .then((result) => {
      if (!result.verified) return next(new HttpError(400, 'Captcha invalid or expired'));
      if (!markUsed(payload.challenge.signature ?? JSON.stringify(payload.challenge))) {
        return next(new HttpError(400, 'Captcha already used'));
      }
      next();
    })
    .catch(() => next(new HttpError(400, 'Captcha invalid or expired')));
}
