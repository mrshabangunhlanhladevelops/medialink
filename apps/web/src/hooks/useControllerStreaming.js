import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSignaling } from '../rtc/signaling.js';
import { ControllerPeer } from '../rtc/ControllerPeer.js';
import { startStatsPolling } from '../rtc/stats.js';
import { getAdapterFor } from '../media/adapters/index.js';

const IDLE = { connection: 'new', ice: 'new', channelOpen: false, nowStreaming: null, error: '' };

/** Controller-side streaming: owns the ControllerPeer, stats polling and teardown. */
export function useControllerStreaming({ socket, paired, onMediaEnded, onCommand }) {
  const [snapshot, setSnapshot] = useState(IDLE);
  const [stats, setStats] = useState(null);
  const [playerStatus, setPlayerStatus] = useState(null); // what the player reports: volume, muted, buffering...
  const commandRef = useRef(onCommand);
  commandRef.current = onCommand;
  const peerRef = useRef(null);
  const peerPromise = useRef(null);
  const stopStats = useRef(null);
  const endedRef = useRef(onMediaEnded);
  endedRef.current = onMediaEnded;

  const teardown = useCallback(() => {
    stopStats.current?.(); stopStats.current = null;
    peerRef.current?.close(); peerRef.current = null; peerPromise.current = null;
    setSnapshot(IDLE); setStats(null); setPlayerStatus(null);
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
          onMediaEnded: (id) => endedRef.current?.(id),
          onCommand: (msg) => commandRef.current?.(msg),
          onPlayerStatus: setPlayerStatus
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

  // Thin facade over the peer for the command layer (kept stable so callbacks can capture it).
  const api = useMemo(() => ({
    source: async (action, value) => (peerRef.current ? peerRef.current.sourceControl(action, value) : { ok: false, error: 'NOTHING_PLAYING' }),
    output: (type, payload) => (peerRef.current ? peerRef.current.request(type, payload) : Promise.resolve({ ok: false, error: 'NOT_CONNECTED' })),
    getSource: () => (peerRef.current ? peerRef.current.getSourceStatus() : { state: 'idle', mediaId: null, kind: null, position: 0, duration: null, buffering: false }),
    sendStatus: () => peerRef.current?.broadcastStatus()
  }), []);

  return { snapshot, stats, playerStatus, start, stop, api, canStream: Boolean(socket && paired) };
}
