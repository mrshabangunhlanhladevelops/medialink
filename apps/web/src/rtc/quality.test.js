import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyQuality, describeRoute, kbps, lossPercent } from './quality.js';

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
