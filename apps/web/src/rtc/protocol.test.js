import test from 'node:test';
import assert from 'node:assert/strict';
import { ack, command, parseControlMessage as parse, routeOf, status, streamStarted, streamStopped } from './protocol.js';
import { ControlChannel } from './ControlChannel.js';

const j = JSON.stringify;

test('routes: source / output / query', () => {
  for (const t of ['PLAY', 'PAUSE', 'STOP', 'SEEK', 'NEXT', 'PREVIOUS']) assert.equal(routeOf(t), 'source');
  for (const t of ['SET_VOLUME', 'MUTE']) assert.equal(routeOf(t), 'output');
  assert.equal(routeOf('GET_STATUS'), 'query');
  assert.equal(routeOf('FORMAT_DISK'), null);
});

test('valid commands round-trip with ids', () => {
  assert.deepEqual(parse(j(command('PLAY', { mediaId: 'media-001', position: 0 }, 'c1'))), { type: 'PLAY', payload: { mediaId: 'media-001', position: 0 }, id: 'c1' });
  assert.deepEqual(parse(j(command('SEEK', { position: 12.5 }))), { type: 'SEEK', payload: { position: 12.5 } });
  assert.deepEqual(parse(j(command('SET_VOLUME', { volume: 0.4 }))), { type: 'SET_VOLUME', payload: { volume: 0.4 } });
  assert.deepEqual(parse(j(command('MUTE', { muted: true }))), { type: 'MUTE', payload: { muted: true } });
  assert.deepEqual(parse(j(command('PAUSE', { junk: 1 }))), { type: 'PAUSE', payload: {} });
});

test('invalid payloads are flagged, never executed', () => {
  for (const bad of [command('SEEK', { position: -1 }), command('SEEK', { position: 'x' }), command('SEEK', {}), command('SEEK', { position: Infinity }),
    command('SET_VOLUME', { volume: 1.5 }), command('SET_VOLUME', { volume: NaN }), command('MUTE', { muted: 'yes' }), command('PLAY', { mediaId: 5 }), command('PLAY', { position: -3 })]) {
    assert.equal(parse(j(bad)).type, 'INVALID_COMMAND', j(bad));
  }
});

test('garbage and unknown types are rejected', () => {
  for (const raw of ['nope', '{}', j({ type: 5 }), j({ type: 'DROP_TABLE' }), 'x'.repeat(5000), null, 12]) assert.equal(parse(raw), null);
});

test('status validation (both roles) drops bad fields entirely', () => {
  const ok = parse(j(status('controller', { state: 'playing', mediaId: 'm', kind: 'video', position: 3.2, duration: 60, buffering: false })));
  assert.deepEqual(ok.payload, { role: 'controller', state: 'playing', mediaId: 'm', kind: 'video', position: 3.2, duration: 60, buffering: false });
  assert.deepEqual(parse(j(status('player', { volume: 0.5, muted: false, buffering: true, connection: 'connected' }))).payload, { role: 'player', volume: 0.5, muted: false, buffering: true, connection: 'connected' });
  assert.equal(parse(j(status('player', { volume: 2 }))), null);
  assert.equal(parse(j(status('hacker', {}))), null);
  assert.equal(parse(j(status('controller', { state: 'exploding' }))), null);
  assert.equal(parse(j(status('controller', { position: -1 }))), null);
});

test('ack parsing requires an id; stream metadata still works', () => {
  assert.deepEqual(parse(j(ack('c9', true))), { type: 'ACK', id: 'c9', payload: { ok: true } });
  assert.deepEqual(parse(j(ack('c9', false, 'TIMEOUT'))).payload, { ok: false, error: 'TIMEOUT' });
  assert.equal(parse(j({ type: 'ACK', payload: { ok: true } })), null);
  assert.deepEqual(parse(j(streamStopped())), streamStopped());
  const s = streamStarted({ id: 'm1', kind: 'audio', title: 'a'.repeat(500) });
  assert.equal(parse(j(s)).payload.title.length, 200);
  assert.equal(parse(j({ type: 'STREAM_STARTED', payload: { kind: 'exe', mediaId: 'a', title: 'b' } })), null);
});

/* ---------- ControlChannel with an in-memory pair of channels ---------- */
function pair() {
  const mk = () => ({ readyState: 'open', onmessage: null, peer: null, send(text) { setTimeout(() => this.peer.onmessage?.({ data: text }), 0); } });
  const a = mk(), b = mk(); a.peer = b; b.peer = a; return [a, b];
}

test('request/ACK round trip and handler errors', async () => {
  const [ca, cb] = pair();
  const seen = [];
  const A = new ControlChannel(ca, {}, { prefix: 'a' });
  const B = new ControlChannel(cb, { onCommand: async (m) => { seen.push(m); return m.type === 'SEEK' ? { ok: false, error: 'NOT_SEEKABLE' } : m.type === 'MUTE' ? (() => { throw new Error('boom'); })() : { ok: true }; } }, { prefix: 'b' });
  assert.deepEqual(await A.request('PAUSE'), { ok: true });
  assert.deepEqual(await A.request('SEEK', { position: 5 }), { ok: false, error: 'NOT_SEEKABLE' });
  assert.deepEqual(await A.request('MUTE', { muted: true }), { ok: false, error: 'FAILED' });
  assert.deepEqual(await A.request('SET_VOLUME', { volume: 9 }), { ok: false, error: 'INVALID_PAYLOAD' });
  assert.equal(seen.length, 3);        // the invalid one never reached the handler
  B.close();
});

test('unanswered request times out; closed channel reports NOT_CONNECTED', async () => {
  const [ca, cb] = pair();
  const A = new ControlChannel(ca, {});
  new ControlChannel(cb, { onCommand: () => new Promise(() => {}) });
  assert.deepEqual(await A.request('PLAY', {}, 30), { ok: false, error: 'TIMEOUT' });
  ca.readyState = 'closed';
  assert.deepEqual(await A.request('PAUSE'), { ok: false, error: 'NOT_CONNECTED' });
});

test('status and meta are delivered; flood beyond 60 msgs/sec is dropped', async () => {
  const [ca, cb] = pair();
  const got = { status: 0, meta: 0 };
  const A = new ControlChannel(ca, {});
  new ControlChannel(cb, { onStatus: () => { got.status += 1; }, onMeta: () => { got.meta += 1; } }, { now: () => 5000 });
  A.send(streamStopped());
  for (let i = 0; i < 100; i += 1) A.send(status('player', { volume: 1 }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(got.meta, 1);
  assert.equal(got.status, 59); // 60 allowed per window including the meta message
});
