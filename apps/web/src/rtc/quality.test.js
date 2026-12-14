import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyQuality, describeRoute, kbps, lossPercent } from './quality.js';
import { parseControlMessage, streamStarted, streamStopped } from './protocol.js';

test('classifyQuality thresholds', () => {
  assert.equal(classifyQuality({}), 'unknown');
  assert.equal(classifyQuality({ rttMs: 20, lossPct: 0 }), 'good');
  assert.equal(classifyQuality({ rttMs: 150 }), 'fair');
  assert.equal(classifyQuality({ rttMs: 20, lossPct: 3 }), 'fair');
  assert.equal(classifyQuality({ rttMs: 400 }), 'poor');
  assert.equal(classifyQuality({ lossPct: 9 }), 'poor');
});

test('route labels and arithmetic helpers', () => {
  assert.equal(describeRoute('host'), 'Direct (local network)');
  assert.equal(describeRoute('relay'), 'Relayed (TURN)');
  assert.equal(describeRoute(null), 'Connecting…');
  assert.equal(kbps(250_000, 2000), 1000);
  assert.equal(kbps(10, 0), null);
  assert.equal(lossPercent(1, 99), 1);
  assert.equal(lossPercent(0, 0), null);
});

test('control messages round-trip and reject junk', () => {
  const started = streamStarted({ id: 'm1', kind: 'video', title: 'Clip' });
  assert.deepEqual(parseControlMessage(JSON.stringify(started)), started);
  assert.deepEqual(parseControlMessage(JSON.stringify(streamStopped())), streamStopped());
  assert.equal(parseControlMessage('not json'), null);
  assert.equal(parseControlMessage(JSON.stringify({ type: 'STREAM_STARTED', payload: { kind: 'exe', mediaId: 'a', title: 'b' } })), null);
  assert.equal(parseControlMessage(JSON.stringify({ type: 'DELETE_ALL' })), null);
  assert.equal(parseControlMessage('x'.repeat(5000)), null);
  const long = parseControlMessage(JSON.stringify(streamStarted({ id: 'm', kind: 'audio', title: 'a'.repeat(500) })));
  assert.equal(long.payload.title.length, 200);
});
