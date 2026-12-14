'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { validateSignal, buildIceConfig, createRateLimiter } = require('./rtc');

test('accepts valid offer/answer and rebuilds from known fields only', () => {
  const r = validateSignal({ type: 'offer', description: { type: 'offer', sdp: 'v=0', evil: 'x' }, extra: 1 });
  assert.deepEqual(r, { ok: true, value: { type: 'offer', description: { type: 'offer', sdp: 'v=0' } } });
});

test('rejects mismatched, empty, oversized or malformed descriptions', () => {
  assert.equal(validateSignal({ type: 'offer', description: { type: 'answer', sdp: 'v=0' } }).ok, false);
  assert.equal(validateSignal({ type: 'answer', description: { type: 'answer', sdp: '' } }).ok, false);
  assert.equal(validateSignal({ type: 'offer', description: { type: 'offer', sdp: 'a'.repeat(200_001) } }).ok, false);
  assert.equal(validateSignal({ type: 'offer' }).ok, false);
  assert.equal(validateSignal(null).ok, false);
  assert.equal(validateSignal({ type: 'hax' }).ok, false);
});

test('candidates: null end marker, valid, and invalid', () => {
  assert.equal(validateSignal({ type: 'candidate', candidate: null }).ok, true);
  const ok = validateSignal({ type: 'candidate', candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host', sdpMid: '0', sdpMLineIndex: 0, junk: 1 } });
  assert.deepEqual(ok.value.candidate, { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host', sdpMid: '0', sdpMLineIndex: 0 });
  assert.equal(validateSignal({ type: 'candidate', candidate: { candidate: 5 } }).ok, false);
  assert.equal(validateSignal({ type: 'candidate', candidate: { candidate: 'x', sdpMLineIndex: -1 } }).ok, false);
  assert.equal(validateSignal({ type: 'candidate', candidate: { candidate: 'x'.repeat(2001) } }).ok, false);
});

test('ICE config: default STUN only, no TURN', () => {
  const c = buildIceConfig({});
  assert.deepEqual(c.iceServers, [{ urls: ['stun:stun.l.google.com:19302'] }]);
  assert.equal(c.relayAvailable, false);
});

test('ICE config: STUN can be disabled for pure-LAN use', () => {
  assert.deepEqual(buildIceConfig({ STUN_URLS: '' }).iceServers, []);
});

test('ICE config: TURN_SECRET issues expiring HMAC credentials without exposing the secret', () => {
  const now = 1_700_000_000_000;
  const c = buildIceConfig({ STUN_URLS: '', TURN_URLS: 'turn:t.example:3478', TURN_SECRET: 's3cret', TURN_TTL_SECONDS: '600' }, '123456', now);
  const turn = c.iceServers[0];
  const [expiry] = turn.username.split(':');
  assert.equal(Number(expiry), 1_700_000_000 + 600);
  assert.equal(turn.credential, crypto.createHmac('sha1', 's3cret').update(turn.username).digest('base64'));
  assert.ok(!JSON.stringify(c).includes('s3cret'));
  assert.ok(!turn.username.includes('123456')); // session code is hashed, not leaked
  assert.equal(c.relayAvailable, true);
});

test('ICE config: static TURN credentials and incomplete TURN config', () => {
  const c = buildIceConfig({ STUN_URLS: '', TURN_URLS: 'turn:t:3478', TURN_USERNAME: 'u', TURN_CREDENTIAL: 'p' });
  assert.deepEqual(c.iceServers, [{ urls: ['turn:t:3478'], username: 'u', credential: 'p' }]);
  assert.equal(buildIceConfig({ STUN_URLS: '', TURN_URLS: 'turn:t:3478' }).iceServers.length, 0);
});

test('rate limiter blocks bursts and resets per window', () => {
  const rl = createRateLimiter(3, 1000);
  assert.deepEqual([1, 2, 3, 4].map(() => rl.allow('a', 0)), [true, true, true, false]);
  assert.equal(rl.allow('b', 0), true);
  assert.equal(rl.allow('a', 1001), true);
});
