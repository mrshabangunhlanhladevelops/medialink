import { useEffect, useState } from 'react';
import { Cast, ListPlus, SkipBack, SkipForward, TriangleAlert, X } from 'lucide-react';
import { formatBytes, formatDuration } from '../../media/mediaTypes.js';
import { getAdapterFor } from '../../media/adapters/index.js';

/** Local preview only. This verifies that the file plays on THIS device before it is ever streamed. */
export default function PreviewModal({ item, queued, neighbours, canStream, onClose, onPrevious, onNext, onQueue, onStream }) {
  const [url, setUrl] = useState(null);
  const [playError, setPlayError] = useState('');

  useEffect(() => {
    setPlayError('');
    try { setUrl(getAdapterFor(item).getPlayableUrl(item)); } catch (error) { setUrl(null); setPlayError(error.message); }
  }, [item]);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const { duration, width, height } = item.metadata;
  const failed = playError || (item.status === 'unsupported' || item.status === 'error' ? item.statusDetail : '');
  const handleError = () => setPlayError('This file could not be played on this device.');
  const handleEnded = () => { if (neighbours.next) onNext(); };

  return (
    <div className="preview-backdrop" role="dialog" aria-modal="true" aria-label={`Preview of ${item.title}`} onClick={onClose}>
      <div className="preview-card" onClick={(e) => e.stopPropagation()}>
        <header className="preview-head">
          <div>
            <b title={item.name}>{item.title}</b>
            <small>
              {[item.kind, item.mime || null, duration != null && item.kind !== 'image' ? formatDuration(duration) : null, width && height ? `${width}×${height}` : null, formatBytes(item.size)].filter(Boolean).join(' · ')}
            </small>
          </div>
          <button type="button" className="icon-ghost" onClick={onClose} aria-label="Close preview"><X size={18} /></button>
        </header>

        <div className="preview-stage">
          {url && item.kind === 'video' && <video key={url} src={url} controls autoPlay playsInline onError={handleError} onEnded={handleEnded} />}
          {url && item.kind === 'audio' && <div className="audio-stage"><div className="audio-art">♪</div><audio key={url} src={url} controls autoPlay onError={handleError} onEnded={handleEnded} /></div>}
          {url && item.kind === 'image' && <img key={url} src={url} alt={item.title} onError={handleError} />}
          {failed && <div className="preview-error" role="alert"><TriangleAlert size={18} /> {failed}</div>}
        </div>

        <footer className="preview-foot">
          <div className="preview-nav">
            <button type="button" className="icon-ghost" onClick={onPrevious} disabled={!neighbours.previous} aria-label="Previous in queue"><SkipBack size={17} /></button>
            <span>{neighbours.index >= 0 ? `Queue ${neighbours.index + 1}` : 'Not in queue'}</span>
            <button type="button" className="icon-ghost" onClick={onNext} disabled={!neighbours.next} aria-label="Next in queue"><SkipForward size={17} /></button>
          </div>
          <div className="preview-actions">
            <button type="button" className="stream-primary" onClick={() => { onStream(item); onClose(); }} disabled={!canStream || Boolean(failed)} title={canStream ? '' : 'Pair with a player first'}><Cast size={15} /> Play on player</button>
            <button type="button" className="secondary-button" onClick={() => onQueue([item.id])} disabled={queued}><ListPlus size={15} /> {queued ? 'In queue' : 'Add to queue'}</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
