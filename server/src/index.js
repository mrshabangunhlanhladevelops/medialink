const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const crypto = require('crypto');
const { validateSignal, buildIceConfig, createRateLimiter } = require('./rtc');

const PORT = Number(process.env.PORT || 3001);
const SESSION_TTL_MS = 5 * 60 * 1000;
const app = express();
app.use(cors({ origin: process.env.WEB_ORIGIN?.split(',') || '*' }));
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'medialink-signaling' }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.WEB_ORIGIN?.split(',') || '*', methods: ['GET', 'POST'] }
});

// MVP in-memory sessions. A session disappears when its player disconnects or expires.
const sessions = new Map();
const socketSessions = new Map();
const signalLimiter = createRateLimiter(300, 60_000);

function createCode() {
  // Cryptographically random six-digit pairing code.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    if (!sessions.has(code)) return code;
  }
  throw new Error('Could not allocate a pairing code. Please try again.');
}

function removeSession(code, reason = 'session-ended') {
  const session = sessions.get(code);
  if (!session) return;
  if (session.playerId) {
    io.to(session.playerId).emit('session:ended', { reason });
    socketSessions.delete(session.playerId);
  }
  if (session.controllerId) {
    io.to(session.controllerId).emit('session:ended', { reason });
    socketSessions.delete(session.controllerId);
  }
  sessions.delete(code);
}

io.on('connection', (socket) => {
  socket.emit('server:ready', { socketId: socket.id });

  socket.on('player:create', (ack = () => {}) => {
    try {
      // A socket may own only one active session.
      const previousCode = socketSessions.get(socket.id);
      if (previousCode) removeSession(previousCode, 'replaced');
      const code = createCode();
      const session = {
        code,
        playerId: socket.id,
        controllerId: null,
        createdAt: Date.now(),
        expiresAt: Date.now() + SESSION_TTL_MS
      };
      sessions.set(code, session);
      socketSessions.set(socket.id, code);
      ack({ ok: true, code, expiresAt: session.expiresAt });
    } catch (error) {
      ack({ ok: false, error: error.message });
    }
  });

  socket.on('controller:join', ({ code } = {}, ack = () => {}) => {
    const normalizedCode = String(code || '').replace(/\D/g, '').slice(0, 6);
    const session = sessions.get(normalizedCode);
    if (!/^\d{6}$/.test(normalizedCode) || !session) {
      return ack({ ok: false, error: 'That pairing code was not found. Check the code and try again.' });
    }
    if (Date.now() > session.expiresAt) {
      removeSession(normalizedCode, 'expired');
      return ack({ ok: false, error: 'That pairing code has expired. Create a new one on the player.' });
    }
    if (session.controllerId && session.controllerId !== socket.id) {
      return ack({ ok: false, error: 'This player already has a controller connected.' });
    }
    const oldCode = socketSessions.get(socket.id);
    if (oldCode && oldCode !== normalizedCode) removeSession(oldCode, 'replaced');
    session.controllerId = socket.id;
    session.expiresAt = null; // Paired sessions remain active until a peer leaves.
    socketSessions.set(socket.id, normalizedCode);
    io.to(session.playerId).emit('session:paired', { role: 'player' });
    socket.emit('session:paired', { role: 'controller' });
    ack({ ok: true, paired: true });
  });

  // --- WebRTC signalling relay (Phase 3) ---------------------------------------------------------
  // Only the two paired sockets of one session can exchange messages. Nothing is stored or logged.
  function pairedPeerOf(sock) {
    const code = socketSessions.get(sock.id);
    const session = code && sessions.get(code);
    if (!session || !session.controllerId || !session.playerId) return null;
    if (sock.id === session.playerId) return { code, peerId: session.controllerId };
    if (sock.id === session.controllerId) return { code, peerId: session.playerId };
    return null;
  }

  socket.on('rtc:config', (ack = () => {}) => {
    const ctx = pairedPeerOf(socket);
    if (!ctx) return ack({ ok: false, error: 'Pair with a device before starting a stream.' });
    ack({ ok: true, ...buildIceConfig(process.env, ctx.code) });
  });

  socket.on('rtc:signal', (msg, ack = () => {}) => {
    const ctx = pairedPeerOf(socket);
    if (!ctx) return ack({ ok: false, error: 'No paired device to signal.' });
    if (!signalLimiter.allow(socket.id)) return ack({ ok: false, error: 'Too many signalling messages. Slow down.' });
    const checked = validateSignal(msg);
    if (!checked.ok) return ack({ ok: false, error: checked.error });
    io.to(ctx.peerId).emit('rtc:signal', checked.value);
    ack({ ok: true });
  });

  socket.on('session:leave', () => {
    const code = socketSessions.get(socket.id);
    if (code) removeSession(code, 'disconnected-by-user');
  });

  socket.on('disconnect', () => {
    signalLimiter.forget(socket.id);
    const code = socketSessions.get(socket.id);
    if (code) removeSession(code, 'peer-disconnected');
  });
});

// Expire sessions even if the player remains connected but nobody pairs.
setInterval(() => {
  const now = Date.now();
  for (const [code, session] of sessions) {
    if (!session.controllerId && session.expiresAt && now > session.expiresAt) removeSession(code, 'expired');
  }
}, 15_000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`MediaLink signalling server listening on http://localhost:${PORT}`);
});
