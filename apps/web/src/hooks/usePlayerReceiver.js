import { useEffect, useState } from 'react';
import { createSignaling } from '../rtc/signaling.js';
import { PlayerPeer } from '../rtc/PlayerPeer.js';
import { startStatsPolling } from '../rtc/stats.js';

const IDLE = { connection: 'new', ice: 'new', error: '' };

/** Player-side receiving: builds the PlayerPeer once paired and exposes the remote stream + metadata. */
export function usePlayerReceiver({ socket, paired }) {
  const [snapshot, setSnapshot] = useState(IDLE);
  const [stream, setStream] = useState(null);
  const [meta, setMeta] = useState(null);
  const [stats, setStats] = useState(null);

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
        onMeta: (msg) => {
          if (msg.type === 'STREAM_STARTED') setMeta(msg.payload);
          else { setMeta(null); }
        }
      });
      stopStats = startStatsPolling(peer.pc, 'player', setStats);
    });
    return () => {
      cancelled = true;
      stopStats?.();
      if (peer) peer.close(); else signaling.dispose();
      setSnapshot(IDLE); setStream(null); setMeta(null); setStats(null);
    };
  }, [socket, paired]);

  return { snapshot, stream, meta, stats };
}
