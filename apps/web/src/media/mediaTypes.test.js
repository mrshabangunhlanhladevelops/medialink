import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyMedia, createId, formatBytes, formatDuration, getExtension, resolveMimeType } from './mediaTypes.js';

test('classifies by MIME type first', () => {
  assert.equal(classifyMedia({ name: 'x.bin', type: 'video/mp4' }), 'video');
  assert.equal(classifyMedia({ name: 'x.bin', type: 'audio/mpeg' }), 'audio');
  assert.equal(classifyMedia({ name: 'x.bin', type: 'image/png' }), 'image');
});

test('falls back to extension when Android reports no MIME type', () => {
  assert.equal(classifyMedia({ name: 'Movie.MKV', type: '' }), 'video');
  assert.equal(classifyMedia({ name: 'song.flac', type: '' }), 'audio');
  assert.equal(classifyMedia({ name: 'photo.HEIC', type: '' }), 'image');
});

test('rejects non-media', () => {
  assert.equal(classifyMedia({ name: 'notes.txt', type: 'text/plain' }), null);
  assert.equal(classifyMedia({ name: 'archive', type: '' }), null);
  assert.equal(classifyMedia({}), null);
});

test('extension and mime helpers', () => {
  assert.equal(getExtension('a.b.MP4'), 'mp4');
  assert.equal(getExtension('.hidden'), '');
  assert.equal(resolveMimeType({ name: 'a.mkv', type: '' }), 'video/x-matroska');
  assert.equal(resolveMimeType({ name: 'a.mp4', type: 'video/mp4' }), 'video/mp4');
});

test('formats sizes and durations', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 ** 3), '5.0 GB');
  assert.equal(formatBytes(NaN), '—');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(3725), '1:02:05');
  assert.equal(formatDuration(null), '—');
});

test('createId works without crypto.randomUUID and yields unique ids', () => {
  const ids = new Set(Array.from({ length: 500 }, () => createId('m')));
  assert.equal(ids.size, 500);
});
