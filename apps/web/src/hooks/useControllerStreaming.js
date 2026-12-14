import { useCallback, useEffect, useRef, useState } from 'react';
import { createSignaling } from '../rtc/signaling.js';
import { ControllerPeer } from '../rtc/ControllerPeer.js';
import { startStatsPolling } from '../rtc/stats.js';
import { getAdapterFor } from '../media/adapters/index.js';

const IDLE = { connection: 'new', ice: 'new', channelOpen: false, nowStreaming: null, error: '' };

/** Controller-side streaming: owns the ControllerPeer, stats polling and teardown. */
export function useControllerStreaming({ socket, paired, onMediaEnded }) {
  const [snapshot, setSnapshot] = useState(IDLE);
  const [stats, setStats] = useState(null);
  const peerRef = useRef(null);
  const peerPromise = useRef(null);
  const stopStats = useRef(null);
  const endedRef = useRef(onMediaEnded);
  endedRef.current = onMediaEnded;

  const teardown = useCallback(() => {
    stopStats.current?.(); stopStats.current = null;
    peerRef.current?.close(); peerRef.current = null; peerPromise.current = null;
    setSnapshot(IDLE); setStats(null);
  }, []);

  useEffect(() => { if (!paired) teardown(); }, [paired, teardown]);
  useEffect(() => teardown, [teardown]);

  const ensurePeer = useCallback(() => {
    if (!peerPromise.current) {
      peerPromise.current = (async () => {
        const signaling = createSignaling(socket);
        const config = await signaling.getIceConfig();
        const peer = new ControllerPeer({
          signaling, iceServers: config.iceServers,
          onChange: setSnapshot,
          onMediaEnded: (id) => endedRef.current?.(id)
        });
        peerRef.current = peer;
        return peer;
      })();
    }
    return peerPromise.current;
  }, [socket]);

  const start = useCallback(async (item) => {
    if (!socket || !paired) return { ok: false, error: 'Pair with a player first.' };
    try {
      const peer = await ensurePeer();
      await peer.stream(item, getAdapterFor(item));
      if (!stopStats.current && peer.pc) stopStats.current = startStatsPolling(peer.pc, 'controller', setStats);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message || 'Could not start streaming.' };
    }
  }, [socket, paired, ensurePeer]);

  const stop = useCallback(async () => { try { await peerRef.current?.stop(); } catch { /* ignore */ } }, []);

  return { snapshot, stats, start, stop, canStream: Boolean(socket && paired) };
}
