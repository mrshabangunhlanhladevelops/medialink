/**
 * MediaLink control protocol (DataChannel label "control"). JSON messages: { type, payload, id? }.
 * Shared by the web and (later) React Native clients, so it has no DOM/React imports.
 *
 * Who executes a command (the "route"):
 *   source  PLAY PAUSE STOP SEEK NEXT PREVIOUS   -> the Controller (it owns the media file and clock)
 *   output  SET_VOLUME MUTE                      -> the Player     (it owns the speakers)
 *   query   GET_STATUS                           -> whoever receives it answers with a STATUS
 * Either device may send any command (e.g. a Player remote button sends PAUSE to the Controller);
 * a device that receives a command for the other route answers ACK { ok:false, error:'WRONG_TARGET' }.
 *
 * Other messages: STATUS (role 'controller' = source state, role 'player' = output state),
 *                 ACK (reply to a command carrying an id), STREAM_STARTED / STREAM_STOPPED (what is playing).
 */
export const CONTROL_LABEL = 'control';
export const MAX_MESSAGE_BYTES = 4096;

export const COMMANDS = Object.freeze({
  PLAY: 'PLAY', PAUSE: 'PAUSE', STOP: 'STOP', SEEK: 'SEEK',
  SET_VOLUME: 'SET_VOLUME', MUTE: 'MUTE', NEXT: 'NEXT', PREVIOUS: 'PREVIOUS', GET_STATUS: 'GET_STATUS'
});

const SOURCE = new Set(['PLAY', 'PAUSE', 'STOP', 'SEEK', 'NEXT', 'PREVIOUS']);
const OUTPUT = new Set(['SET_VOLUME', 'MUTE']);
export const routeOf = (type) => (SOURCE.has(type) ? 'source' : OUTPUT.has(type) ? 'output' : type === 'GET_STATUS' ? 'query' : null);

const KINDS = new Set(['video', 'audio', 'image']);
const STATES = new Set(['idle', 'playing', 'paused', 'ended']);
const CONNECTIONS = new Set(['new', 'connecting', 'connected', 'disconnected', 'failed', 'closed']);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 80;

/** Validate a command payload; returns a cleaned payload or null. */
export function validateCommandPayload(type, p) {
  const payload = p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  switch (type) {
    case 'PLAY': {
      const out = {};
      if (payload.mediaId !== undefined) { if (!isId(payload.mediaId)) return null; out.mediaId = payload.mediaId; }
      if (payload.position !== undefined) { if (!isNum(payload.position) || payload.position < 0 || payload.position > 1e7) return null; out.position = payload.position; }
      return out;
    }
    case 'SEEK':
      return isNum(payload.position) && payload.position >= 0 && payload.position <= 1e7 ? { position: payload.position } : null;
    case 'SET_VOLUME':
      return isNum(payload.volume) && payload.volume >= 0 && payload.volume <= 1 ? { volume: payload.volume } : null;
    case 'MUTE':
      return typeof payload.muted === 'boolean' ? { muted: payload.muted } : null;
    case 'PAUSE': case 'STOP': case 'NEXT': case 'PREVIOUS': case 'GET_STATUS':
      return {};
    default:
      return null;
  }
}

export const command = (type, payload = {}, id) => (id ? { type, payload, id } : { type, payload });
export const ack = (id, ok, error) => ({ type: 'ACK', payload: ok ? { ok: true } : { ok: false, error: String(error || 'FAILED').slice(0, 60) }, id });
export const status = (role, fields) => ({ type: 'STATUS', payload: { role, ...fields } });
export const streamStarted = ({ id, kind, title }) => ({ type: 'STREAM_STARTED', payload: { mediaId: id, kind, title } });
export const streamStopped = () => ({ type: 'STREAM_STOPPED', payload: {} });

function cleanStatus(p) {
  if (p.role !== 'controller' && p.role !== 'player') return null;
  const out = { role: p.role };
  if (p.state !== undefined) { if (!STATES.has(p.state)) return null; out.state = p.state; }
  if (p.mediaId !== undefined) { if (p.mediaId !== null && !isId(p.mediaId)) return null; out.mediaId = p.mediaId; }
  if (p.kind !== undefined) { if (p.kind !== null && !KINDS.has(p.kind)) return null; out.kind = p.kind; }
  for (const key of ['position', 'duration']) {
    if (p[key] !== undefined) { if (p[key] !== null && !(isNum(p[key]) && p[key] >= 0)) return null; out[key] = p[key]; }
  }
  if (p.volume !== undefined) { if (!(isNum(p.volume) && p.volume >= 0 && p.volume <= 1)) return null; out.volume = p.volume; }
  for (const key of ['muted', 'buffering']) {
    if (p[key] !== undefined) { if (typeof p[key] !== 'boolean') return null; out[key] = p[key]; }
  }
  if (p.connection !== undefined) { if (!CONNECTIONS.has(p.connection)) return null; out.connection = p.connection; }
  return out;
}

/** Parse + validate any incoming message. Returns null for anything unexpected (never throws). */
export function parseControlMessage(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES) return null;
  let msg;
  try { msg = JSON.parse(raw); } catch { return null; }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return null;
  const id = typeof msg.id === 'string' && msg.id.length > 0 && msg.id.length <= 40 ? msg.id : undefined;
  const p = msg.payload && typeof msg.payload === 'object' ? msg.payload : {};

  if (msg.type === 'STREAM_STOPPED') return { type: 'STREAM_STOPPED', payload: {} };
  if (msg.type === 'STREAM_STARTED') {
    if (!KINDS.has(p.kind) || typeof p.mediaId !== 'string' || typeof p.title !== 'string') return null;
    return { type: 'STREAM_STARTED', payload: { mediaId: p.mediaId.slice(0, 80), kind: p.kind, title: p.title.slice(0, 200) } };
  }
  if (msg.type === 'STATUS') { const s = cleanStatus(p); return s ? { type: 'STATUS', payload: s } : null; }
  if (msg.type === 'ACK') {
    if (!id) return null;
    return { type: 'ACK', id, payload: p.ok === true ? { ok: true } : { ok: false, error: typeof p.error === 'string' ? p.error.slice(0, 60) : 'FAILED' } };
  }
  if (routeOf(msg.type)) {
    const clean = validateCommandPayload(msg.type, p);
    if (!clean) return { type: 'INVALID_COMMAND', id, payload: { command: msg.type } };
    return id ? { type: msg.type, payload: clean, id } : { type: msg.type, payload: clean };
  }
  return null;
}
