/** Pure helpers for connection-quality display (unit-tested). */

export function classifyQuality({ rttMs = null, lossPct = null } = {}) {
  if (rttMs == null && lossPct == null) return 'unknown';
  if ((rttMs ?? 0) > 300 || (lossPct ?? 0) > 5) return 'poor';
  if ((rttMs ?? 0) > 120 || (lossPct ?? 0) > 1.5) return 'fair';
  return 'good';
}

export function describeRoute(candidateType) {
  if (candidateType === 'host') return 'Direct (local network)';
  if (candidateType === 'srflx' || candidateType === 'prflx') return 'Direct (via STUN)';
  if (candidateType === 'relay') return 'Relayed (TURN)';
  return 'Connecting…';
}

export function kbps(bytesDelta, msDelta) {
  if (!(msDelta > 0) || !(bytesDelta >= 0)) return null;
  return Math.round((bytesDelta * 8) / msDelta); // bits per ms == kbit/s
}

export function lossPercent(lost, received) {
  const total = lost + received;
  return total > 0 && lost >= 0 ? Math.round((lost / total) * 1000) / 10 : null;
}
