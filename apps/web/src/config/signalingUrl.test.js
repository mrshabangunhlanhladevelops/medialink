import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSignalingUrl as r } from './signalingUrl.js';

test('explicit env override wins and trailing slash is removed', () => {
  assert.equal(r({ VITE_SIGNALING_URL: 'https://x.example/' }, { protocol: 'http:', hostname: 'localhost' }), 'https://x.example');
});
test('Codespaces forwarded port maps 5173 to 3001', () => {
  assert.equal(r({}, { protocol: 'https:', hostname: 'super-memory-4jg49rx9x99wfjv5w-5173.app.github.dev' }), 'https://super-memory-4jg49rx9x99wfjv5w-3001.app.github.dev');
});
test('localhost and LAN addresses use the same host on port 3001', () => {
  assert.equal(r({}, { protocol: 'http:', hostname: 'localhost' }), 'http://localhost:3001');
  assert.equal(r({}, { protocol: 'http:', hostname: '192.168.1.20' }), 'http://192.168.1.20:3001');
});
test('missing location falls back to localhost', () => {
  assert.equal(r({}, {}), 'http://localhost:3001');
});
