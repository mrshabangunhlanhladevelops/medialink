import { Cast, Loader2, Square, TriangleAlert } from 'lucide-react';
import { describeRoute } from '../../rtc/quality.js';

const STATE_LABEL = {
  new: 'Ready', connecting: 'Connecting…', connected: 'Connected', disconnected: 'Reconnecting…', failed: 'Connection failed', closed: 'Closed'
};

export default function StreamBar({ paired, snapshot, stats, busy, error, hasQueue, onStreamQueue, onStop }) {
  const playing = snapshot.nowStreaming;
  if (!paired && !playing) {
    return <div className="stream-bar idle"><Cast size={16} /> <span>Pair with a player on the <b>Connect</b> tab to stream your media.</span></div>;
  }
  const quality = stats?.quality && stats.quality !== 'unknown' ? stats.quality : null;
  const failure = error || snapshot.error;
  return (
    <div className={`stream-bar ${playing ? 'live' : ''}`} role="region" aria-label="Streaming status">
      <div className="stream-main">
        <span className={`stream-dot ${snapshot.connection}`} />
        <div className="stream-text">
          <b>{busy ? 'Starting stream…' : playing ? `Streaming: ${playing.title}` : 'Player connected — ready to stream'}</b>
          <small>
            {STATE_LABEL[snapshot.connection] || snapshot.connection}
            {snapshot.connection === 'connected' && stats?.candidateType ? ` · ${describeRoute(stats.candidateType)}` : ''}
            {stats?.rttMs != null ? ` · ${stats.rttMs} ms` : ''}
            {stats?.bitrateKbps ? ` · ${(stats.bitrateKbps / 1000).toFixed(1)} Mbps` : ''}
            {stats?.width && playing?.kind !== 'audio' ? ` · ${stats.width}×${stats.height}` : ''}
          </small>
        </div>
        {quality && <span className={`quality-pill ${quality}`}>{quality}</span>}
      </div>
      <div className="stream-actions">
        {busy && <Loader2 size={16} className="spin" />}
        {!playing && hasQueue && <button type="button" onClick={onStreamQueue} disabled={busy}><Cast size={14} /> Stream queue</button>}
        {playing && <button type="button" onClick={onStop} className="stop"><Square size={13} /> Stop</button>}
      </div>
      {failure && <div className="stream-error" role="alert"><TriangleAlert size={14} /> {failure}</div>}
    </div>
  );
}
