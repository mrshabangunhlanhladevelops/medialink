/**
 * Thin wrapper over the Socket.IO connection for WebRTC signalling.
 * Messages that arrive before a listener subscribes (e.g. an offer that races the player's setup)
 * are buffered and delivered on subscribe, so nothing is lost.
 */
export function createSignaling(socket) {
  let listener = null;
  const buffer = [];
  const onSignal = (msg) => { if (listener) listener(msg); else buffer.push(msg); };
  socket.on('rtc:signal', onSignal);

  return {
    subscribe(fn) {
      listener = fn;
      while (buffer.length) fn(buffer.shift());
    },
    send(msg) {
      return new Promise((resolve, reject) => {
        socket.timeout(8000).emit('rtc:signal', msg, (err, ack) => {
          if (err) return reject(new Error('The pairing server did not respond.'));
          if (!ack?.ok) return reject(new Error(ack?.error || 'Signalling failed.'));
          resolve();
        });
      });
    },
    getIceConfig() {
      return new Promise((resolve) => {
        const fallback = { iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }], relayAvailable: false };
        socket.timeout(8000).emit('rtc:config', (err, ack) => resolve(err || !ack?.ok ? fallback : ack));
      });
    },
    dispose() { socket.off('rtc:signal', onSignal); listener = null; buffer.length = 0; }
  };
}
