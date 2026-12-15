import { useCallback, useEffect, useRef, useState } from 'react';
import { createSignaling } from '../rtc/signaling.js';
import { PlayerPeer } from '../rtc/PlayerPeer.js';
import { startStatsPolling } from '../rtc/stats.js';

const IDLE = { connection: 'new', ice: 'new', error: '' };

/** Player-side receiving: builds the PlayerPeer once paired and exposes the remote stream + metadata. */
export function usePlayerReceiver({ socket, paired, onCommand }) {
  const [snapshot, setSnapshot] = useState(IDLE);
  const [stream, setStream] = useState(null);
  const [meta, setMeta] = useState(null);
  const [stats, setStats] = useState(null);
  const [sourceStatus, setSourceStatus] = useState(null); // controller's media status (state, position, duration)
  const peerRef = useRef(null);
  const commandRef = useRef(onCommand);
  commandRef.current = onCommand;

  useEffect(() => {
    if (!socket || !paired) return undefined;
    let cancelled = false, peer = null, stopStats = null;
    const signaling = createSignaling(socket); // subscribe early so an early offer is buffered
    signaling.getIceConfig().then((config) => {
      if (cancelled) return;
      peer = new PlayerPeer({
        signaling, iceServers: config.iceServers,
        onChange: setSnapshot,
        onStream: setStream,
        onCommand: (msg) => commandRef.current?.(msg),
        onSourceStatus: (s) => setSourceStatus({ ...s, receivedAt: performance.now() }),
        onMeta: (msg) => {
          if (msg.type === 'STREAM_STARTED') setMeta(msg.payload);
          else { setMeta(null); setSourceStatus(null); }
        }
      });
      peerRef.current = peer;
      stopStats = startStatsPolling(peer.pc, 'player', setStats);
    });
    return () => {
      cancelled = true;
      stopStats?.();
      if (peer) peer.close(); else signaling.dispose();
      peerRef.current = null;
      setSnapshot(IDLE); setStream(null); setMeta(null); setStats(null); setSourceStatus(null);
    };
  }, [socket, paired]);

  const send = useCallback((message) => peerRef.current?.send(message) ?? false, []);
  const request = useCallback((type, payload) => (peerRef.current ? peerRef.current.request(type, payload) : Promise.resolve({ ok: false, error: 'NOT_CONNECTED' })), []);

  return { snapshot, stream, meta, stats, sourceStatus, send, request };
}
