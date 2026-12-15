import { useState } from 'react';
import { Loader2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { formatDuration } from '../../media/mediaTypes.js';

/** Presentational transport controls shared by the Controller panel and the Player HUD. */
export default function TransportBar({ source, onPlay, onPause, onSeek, onNext, onPrevious, disabled = false }) {
  const [drag, setDrag] = useState(null);
  const duration = source?.duration ?? null;
  const isImage = source?.kind === 'image';
  const seekable = !disabled && !isImage && duration != null && duration > 0;
  const playing = source?.state === 'playing';
  const value = drag ?? Math.min(source?.position ?? 0, duration ?? 0);

  const commit = () => { if (drag != null) { onSeek(drag); setDrag(null); } };

  return (
    <div className="transport" data-testid="transport">
      {!isImage && (
        <div className="transport-seek">
          <span>{formatDuration(value)}</span>
          <input type="range" min={0} max={duration || 0} step={0.1} value={seekable ? value : 0} disabled={!seekable}
            aria-label="Seek" onChange={(e) => setDrag(Number(e.target.value))}
            onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
          <span>{duration != null ? formatDuration(duration) : '—'}</span>
        </div>
      )}
      <div className="transport-buttons">
        <button type="button" onClick={onPrevious} disabled={disabled} aria-label="Previous"><SkipBack size={18} /></button>
        {!isImage && (
          <button type="button" className="play" onClick={playing ? onPause : onPlay} disabled={disabled} aria-label={playing ? 'Pause' : 'Play'}>
            {source?.buffering && playing ? <Loader2 size={20} className="spin" /> : playing ? <Pause size={20} /> : <Play size={20} />}
          </button>
        )}
        <button type="button" onClick={onNext} disabled={disabled} aria-label="Next"><SkipForward size={18} /></button>
      </div>
    </div>
  );
}
