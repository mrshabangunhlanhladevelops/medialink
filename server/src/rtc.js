'use strict';
const crypto = require('crypto');

// Limits keep a paired (but possibly hostile) peer from using the relay as a data pipe.
const MAX_SDP_BYTES = 200_000;
const MAX_CANDIDATE_BYTES = 2_000;
const MAX_FIELD = 256;

const isStr = (v, max = MAX_FIELD) => typeof v === 'string' && v.length <= max;

/**
 * Validate an incoming signalling message and return a clean copy rebuilt from known fields only.
 * Shapes:
 *   { type: 'offer'|'answer', description: { type, sdp } }
 *   { type: 'candidate', candidate: null | { candidate, sdpMid, sdpMLineIndex, usernameFragment } }
 */
function validateSignal(msg) {
  if (!msg || typeof msg !== 'object') return { ok: false, error: 'Invalid signalling message.' };
  const { type } = msg;
  if (type === 'offer' || type === 'answer') {
    const d = msg.description;
    if (!d || d.type !== type || !isStr(d.sdp, MAX_SDP_BYTES) || d.sdp.length === 0) {
      return { ok: false, error: 'Invalid session description.' };
    }
    return { ok: true, value: { type, description: { type, sdp: d.sdp } } };
  }
  if (type === 'candidate') {
    const c = msg.candidate;
    if (c === null) return { ok: true, value: { type, candidate: null } }; // end-of-candidates
    if (!c || typeof c !== 'object' || !isStr(c.candidate, MAX_CANDIDATE_BYTES)) {
      return { ok: false, error: 'Invalid ICE candidate.' };
    }
    const sdpMid = c.sdpMid == null ? null : c.sdpMid;
    const idx = c.sdpMLineIndex == null ? null : c.sdpMLineIndex;
    if ((sdpMid !== null && !isStr(sdpMid)) || (idx !== null && !(Number.isInteger(idx) && idx >= 0 && idx < 64))) {
      return { ok: false, error: 'Invalid ICE candidate.' };
    }
    const value = { type, candidate: { candidate: c.candidate, sdpMid, sdpMLineIndex: idx } };
    if (isStr(c.usernameFragment)) value.candidate.usernameFragment = c.usernameFragment;
    return { ok: true, value };
  }
  return { ok: false, error: 'Unknown signalling message type.' };
}

/**
 * ICE servers for one paired session.
 *   STUN_URLS        comma list, default Google STUN. Set to an empty string to disable.
 *   TURN_URLS        comma list, e.g. turn:turn.example.com:3478,turns:turn.example.com:5349
 *   TURN_SECRET      shared secret with coturn (`use-auth-secret`): short-lived credentials are issued
 *   TURN_USERNAME / TURN_CREDENTIAL   static credentials (only if TURN_SECRET is not set)
 *   TURN_TTL_SECONDS default 3600
 */
function buildIceConfig(env = process.env, sessionCode = 'session', now = Date.now()) {
  const split = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
  const stun = env.STUN_URLS === undefined ? ['stun:stun.l.google.com:19302'] : split(env.STUN_URLS);
  const iceServers = [];
  if (stun.length) iceServers.push({ urls: stun });

  const turnUrls = split(env.TURN_URLS);
  const ttl = Math.max(60, Number(env.TURN_TTL_SECONDS) || 3600);
  if (turnUrls.length) {
    if (env.TURN_SECRET) {
      const expiry = Math.floor(now / 1000) + ttl;
      const username = `${expiry}:${crypto.createHash('sha256').update(String(sessionCode)).digest('hex').slice(0, 12)}`;
      const credential = crypto.createHmac('sha1', env.TURN_SECRET).update(username).digest('base64');
      iceServers.push({ urls: turnUrls, username, credential });
    } else if (env.TURN_USERNAME && env.TURN_CREDENTIAL) {
      iceServers.push({ urls: turnUrls, username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
    }
  }
  return { iceServers, ttl, relayAvailable: iceServers.some((s) => s.username) };
}

/** Fixed-window limiter per key (socket id). */
function createRateLimiter(limit = 300, windowMs = 60_000) {
  const hits = new Map();
  return {
    allow(key, now = Date.now()) {
      const entry = hits.get(key);
      if (!entry || now - entry.start >= windowMs) { hits.set(key, { start: now, count: 1 }); return true; }
      entry.count += 1;
      return entry.count <= limit;
    },
    forget(key) { hits.delete(key); }
  };
}

module.exports = { validateSignal, buildIceConfig, createRateLimiter, MAX_SDP_BYTES };
