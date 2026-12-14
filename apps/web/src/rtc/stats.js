import { classifyQuality, kbps, lossPercent } from './quality.js';

/** Polls RTCPeerConnection.getStats() and reports a compact snapshot. Returns a stop function. */
export function startStatsPolling(pc, role, onStats, intervalMs = 2000) {
  let previous = null;
  let stopped = false;

  async function tick() {
    if (stopped || pc.connectionState === 'closed') return;
    let report;
    try { report = await pc.getStats(); } catch { return; }
    const byId = new Map();
    report.forEach((r) => byId.set(r.id, r));

    let pair = null;
    report.forEach((r) => { if (r.type === 'candidate-pair' && (r.selected || (r.nominated && r.state === 'succeeded'))) pair = pair || r; });
    const local = pair && byId.get(pair.localCandidateId);

    let rtp = null;
    report.forEach((r) => { if (r.type === (role === 'controller' ? 'outbound-rtp' : 'inbound-rtp') && r.kind === 'video') rtp = r; });

    const now = performance.now();
    const bytes = rtp ? (role === 'controller' ? rtp.bytesSent : rtp.bytesReceived) : null;
    let bitrate = null;
    if (previous && bytes != null && previous.bytes != null) bitrate = kbps(bytes - previous.bytes, now - previous.time);
    previous = { bytes, time: now };

    const rttMs = pair?.currentRoundTripTime != null ? Math.round(pair.currentRoundTripTime * 1000) : null;
    const lossPct = rtp && role === 'player' ? lossPercent(rtp.packetsLost || 0, rtp.packetsReceived || 0) : null;

    onStats({
      rttMs, lossPct, bitrateKbps: bitrate,
      fps: rtp?.framesPerSecond != null ? Math.round(rtp.framesPerSecond) : null,
      width: rtp?.frameWidth ?? null, height: rtp?.frameHeight ?? null,
      candidateType: local?.candidateType ?? null,
      quality: classifyQuality({ rttMs, lossPct })
    });
  }

  const timer = setInterval(tick, intervalMs);
  tick();
  return () => { stopped = true; clearInterval(timer); };
}
