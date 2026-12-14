// Minimal control-channel messages used in Phase 3 so the player knows what is being streamed.
// The full remote-command protocol (PLAY, PAUSE, SEEK, ...) is Phase 4 and will extend this file.
export const CONTROL_LABEL = 'control';
const KINDS = new Set(['video', 'audio', 'image']);

export const streamStarted = ({ id, kind, title }) => ({ type: 'STREAM_STARTED', payload: { mediaId: id, kind, title } });
export const streamStopped = () => ({ type: 'STREAM_STOPPED', payload: {} });

/** Parse + validate an incoming control message. Returns null for anything unexpected. */
export function parseControlMessage(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) return null;
  let msg;
  try { msg = JSON.parse(raw); } catch { return null; }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return null;
  const p = msg.payload && typeof msg.payload === 'object' ? msg.payload : {};
  if (msg.type === 'STREAM_STOPPED') return { type: 'STREAM_STOPPED', payload: {} };
  if (msg.type === 'STREAM_STARTED') {
    if (!KINDS.has(p.kind) || typeof p.mediaId !== 'string' || typeof p.title !== 'string') return null;
    return { type: 'STREAM_STARTED', payload: { mediaId: p.mediaId.slice(0, 80), kind: p.kind, title: p.title.slice(0, 200) } };
  }
  return null;
}
