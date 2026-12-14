import test from 'node:test';
import assert from 'node:assert/strict';
import { initialLibraryState as S0, libraryReducer as r, selectCounts, selectQueueNeighbours, selectVisibleItems } from './libraryReducer.js';

const item = (id, over = {}) => ({
  id, fingerprint: `fp-${id}`, name: `${id}.mp4`, title: id, kind: 'video', size: 100, lastModified: 1, addedAt: 1,
  metadata: { duration: null, width: null, height: null }, status: 'pending', ...over
});
const withItems = (...items) => r(S0, { type: 'ADD_ITEMS', items });

test('ADD_ITEMS ignores duplicate fingerprints', () => {
  let s = withItems(item('a'), item('b'));
  s = r(s, { type: 'ADD_ITEMS', items: [item('c', { fingerprint: 'fp-a' })] });
  assert.deepEqual(s.order, ['a', 'b']);
});

test('UPDATE_ITEM merges metadata without losing fields', () => {
  let s = withItems(item('a'));
  s = r(s, { type: 'UPDATE_ITEM', id: 'a', patch: { status: 'ready', metadata: { duration: 12 } } });
  assert.equal(s.byId.a.status, 'ready');
  assert.deepEqual(s.byId.a.metadata, { duration: 12, width: null, height: null });
});

test('REMOVE_ITEMS cleans selection, queue and preview', () => {
  let s = withItems(item('a'), item('b'));
  s = r(s, { type: 'TOGGLE_SELECT', id: 'a' });
  s = r(s, { type: 'QUEUE_ADD', ids: ['a', 'b'] });
  s = r(s, { type: 'SET_PREVIEW', id: 'a' });
  s = r(s, { type: 'REMOVE_ITEMS', ids: ['a'] });
  assert.deepEqual([s.order, s.selection, s.queue, s.previewId], [['b'], [], ['b'], null]);
});

test('selection toggles and select-many ignores unknown ids', () => {
  let s = withItems(item('a'), item('b'));
  s = r(s, { type: 'SELECT_MANY', ids: ['a', 'b', 'ghost'] });
  assert.deepEqual(s.selection, ['a', 'b']);
  s = r(s, { type: 'TOGGLE_SELECT', id: 'a' });
  assert.deepEqual(s.selection, ['b']);
});

test('queue: unique adds, move, remove, shuffle only accepts permutations', () => {
  let s = withItems(item('a'), item('b'), item('c'));
  s = r(s, { type: 'QUEUE_ADD', ids: ['a', 'b', 'a', 'ghost'] });
  assert.deepEqual(s.queue, ['a', 'b']);
  s = r(s, { type: 'QUEUE_ADD', ids: ['c'] });
  s = r(s, { type: 'QUEUE_MOVE', from: 2, to: 0 });
  assert.deepEqual(s.queue, ['c', 'a', 'b']);
  assert.equal(r(s, { type: 'QUEUE_MOVE', from: 0, to: 9 }), s);
  assert.equal(r(s, { type: 'QUEUE_SET', queue: ['a', 'a', 'b'] }), s);       // not a permutation
  assert.deepEqual(r(s, { type: 'QUEUE_SET', queue: ['b', 'c', 'a'] }).queue, ['b', 'c', 'a']);
  s = r(s, { type: 'QUEUE_REMOVE', id: 'a' });
  assert.deepEqual(s.queue, ['c', 'b']);
});

test('filter, search and sort selectors', () => {
  let s = withItems(
    item('Zebra', { name: 'Zebra.mp4', title: 'Zebra', size: 10 }),
    item('apple', { name: 'apple.mp3', title: 'apple', kind: 'audio', size: 30, metadata: { duration: 90 } }),
    item('Beach', { name: 'Beach.jpg', title: 'Beach', kind: 'image', size: 20 })
  );
  assert.deepEqual(selectCounts(s), { all: 3, video: 1, audio: 1, image: 1 });
  s = r(s, { type: 'SET_SORT', sort: 'name' });
  assert.deepEqual(selectVisibleItems(s).map((i) => i.id), ['apple', 'Beach', 'Zebra']);
  s = r(s, { type: 'SET_SORT', sort: 'size' });
  assert.deepEqual(selectVisibleItems(s).map((i) => i.id), ['apple', 'Beach', 'Zebra']);
  s = r(s, { type: 'SET_KIND', kind: 'image' });
  assert.deepEqual(selectVisibleItems(s).map((i) => i.id), ['Beach']);
  s = r(s, { type: 'SET_KIND', kind: 'all' });
  s = r(s, { type: 'SET_QUERY', query: ' ZEB ' });
  assert.deepEqual(selectVisibleItems(s).map((i) => i.id), ['Zebra']);
});

test('queue neighbours for previewed item', () => {
  let s = withItems(item('a'), item('b'), item('c'));
  s = r(s, { type: 'QUEUE_ADD', ids: ['a', 'b', 'c'] });
  s = r(s, { type: 'SET_PREVIEW', id: 'b' });
  assert.deepEqual(selectQueueNeighbours(s), { index: 1, previous: 'a', next: 'c' });
  s = r(s, { type: 'SET_PREVIEW', id: 'zzz' });
  assert.equal(selectQueueNeighbours(s).index, -1);
});
