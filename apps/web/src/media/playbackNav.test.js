import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRelative as r } from './playbackNav.js';

const q = ['a', 'b', 'c'];
test('NEXT moves forward, starts the queue when idle, stops at the end', () => {
  assert.deepEqual(r({ queue: q, currentId: 'a', delta: 1 }), { action: 'play', id: 'b' });
  assert.deepEqual(r({ queue: q, currentId: null, delta: 1 }), { action: 'play', id: 'a' });
  assert.deepEqual(r({ queue: q, currentId: 'zzz', delta: 1 }), { action: 'play', id: 'a' }); // playing something not queued
  assert.deepEqual(r({ queue: q, currentId: 'c', delta: 1 }), { action: 'none', error: 'END_OF_QUEUE' });
  assert.deepEqual(r({ queue: [], currentId: null, delta: 1 }), { action: 'none', error: 'EMPTY_QUEUE' });
});
test('PREVIOUS restarts after 3s, otherwise goes back, restarts at the first item', () => {
  assert.deepEqual(r({ queue: q, currentId: 'b', delta: -1, position: 10 }), { action: 'restart' });
  assert.deepEqual(r({ queue: q, currentId: 'b', delta: -1, position: 1 }), { action: 'play', id: 'a' });
  assert.deepEqual(r({ queue: q, currentId: 'a', delta: -1, position: 0 }), { action: 'restart' });
  assert.deepEqual(r({ queue: q, currentId: 'zzz', delta: -1 }), { action: 'restart' });
  assert.deepEqual(r({ queue: q, currentId: null, delta: -1 }), { action: 'none', error: 'NOTHING_PLAYING' });
  assert.deepEqual(r({ queue: q, currentId: 'b', delta: -1, position: null }), { action: 'play', id: 'a' }); // images have no position
});
