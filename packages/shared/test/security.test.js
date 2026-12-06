import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERSON_NAME, escapeLike, safeEqual, internalToken } from '../src/index.js';

test('person names accept real names in any alphabet', () => {
  for (const name of ['Jean-Pierre', 'Anaïs O’Neil', "D'Artagnan", 'José da Silva Jr.', 'J. R. R. Tolkien', 'Zoë', '李小龍', 'Ελένη']) {
    assert.ok(PERSON_NAME.test(name), name);
  }
});

test('person names reject links, digits and markup', () => {
  for (const name of ['http://evil.example', 'www.evil.fr', 'Jean 06 12 34', '<b>x</b>', 'a@b.c', '-dash', ' ']) {
    assert.ok(!PERSON_NAME.test(name), name);
  }
});

test('escapeLike makes wildcards literal', () => {
  assert.equal(escapeLike(String.raw`a%b_c\d`), String.raw`a\%b\_c\\d`);
  assert.equal(escapeLike('plain@mail.fr'), 'plain@mail.fr');
});

test('safeEqual compares secrets and fails closed', () => {
  assert.equal(safeEqual('secret-token', 'secret-token'), true);
  assert.equal(safeEqual('secret-token', 'secret-tokeN'), false);
  assert.equal(safeEqual('secret', 'secret-token'), false);
  assert.equal(safeEqual(undefined, undefined), false);
  assert.equal(safeEqual('', ''), false);
});

test('internalToken refuses a weak token in production only', () => {
  const saved = { env: process.env.NODE_ENV, token: process.env.INTERNAL_TOKEN };
  try {
    process.env.INTERNAL_TOKEN = 'short';
    process.env.NODE_ENV = 'production';
    assert.throws(() => internalToken(), /at least 32/);
    process.env.INTERNAL_TOKEN = 'x'.repeat(32);
    assert.equal(internalToken(), 'x'.repeat(32));
    process.env.NODE_ENV = 'development';
    process.env.INTERNAL_TOKEN = 'short';
    assert.equal(internalToken(), 'short');
  } finally {
    process.env.NODE_ENV = saved.env;
    if (saved.token === undefined) delete process.env.INTERNAL_TOKEN;
    else process.env.INTERNAL_TOKEN = saved.token;
  }
});
