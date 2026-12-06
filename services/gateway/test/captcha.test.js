// End-to-end check of the ALTCHA flow: challenge → proof of work → verification, plus replay
// and tampering. The module reads ALTCHA_HMAC_KEY at import time, so it is set first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveChallenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';

process.env.ALTCHA_HMAC_KEY = 'test-key-'.padEnd(40, 'x');
const { captchaRouter, requireCaptcha, captchaEnabled } = await import('../src/captcha.js');

async function newChallenge() {
  const layer = captchaRouter.stack.find((l) => l.route?.path === '/challenge');
  let body;
  await layer.route.stack[0].handle({}, { set() {}, json: (b) => (body = b) }, (err) => {
    if (err) throw err;
  });
  return body;
}

function check(header) {
  return new Promise((resolve) => requireCaptcha({ headers: { 'x-altcha': header } }, {}, (err) => resolve(err ?? null)));
}

const encode = (payload) => Buffer.from(JSON.stringify(payload)).toString('base64');

test('captcha is enabled when a key is configured', () => {
  assert.equal(captchaEnabled, true);
});

test('a solved challenge is accepted once, then refused (replay)', async () => {
  const challenge = await newChallenge();
  const solution = await solveChallenge({ challenge, deriveKey });
  assert.ok(solution, 'challenge solvable');
  const header = encode({ challenge, solution });
  assert.equal(await check(header), null);
  const replay = await check(header);
  assert.equal(replay?.status, 400);
  assert.match(replay.message, /already used/);
});

test('missing, malformed or tampered payloads are refused', async () => {
  assert.equal((await check(undefined))?.status, 400);
  assert.equal((await check('not-base64-json'))?.status, 400);
  const challenge = await newChallenge();
  const solution = await solveChallenge({ challenge, deriveKey });
  const tampered = { ...challenge, parameters: { ...challenge.parameters, cost: 1 } };
  assert.equal((await check(encode({ challenge: tampered, solution })))?.status, 400);
  // The server checks the derived key against its own HMAC signature: a forged key is refused.
  const forged = { ...solution, derivedKey: solution.derivedKey.replace(/^./, (c) => (c === '0' ? '1' : '0')) };
  assert.equal((await check(encode({ challenge, solution: forged })))?.status, 400);
});
