import { memo } from 'react';
import { Cast, Check, ListPlus, TriangleAlert } from 'lucide-react';
import { formatBytes, formatDuration } from '../../media/mediaTypes.js';
import { KIND_META } from './kindMeta.js';

function MediaCard({ item, selected, queued, streaming, canStream, onToggle, onOpen, onQueue, onStream }) {
  const { Icon, label } = KIND_META[item.kind];
  const { duration, width, height } = item.metadata;
  const detail = [
    item.kind !== 'image' && duration != null ? formatDuration(duration) : null,
    width && height ? `${width}×${height}` : null,
    formatBytes(item.size)
  ].filter(Boolean).join(' · ');

  return (
    <article className={`media-card ${selected ? 'selected' : ''} ${streaming ? 'streaming' : ''}`} data-kind={item.kind}>
      <button type="button" className="media-thumb" onClick={() => onOpen(item.id)} aria-label={`Preview ${item.title}`}>
        {item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy" /> : <span className={`thumb-fallback ${item.status}`}><Icon size={30} /></span>}
        <span className="kind-pill"><Icon size={11} /> {label}</span>
        {item.status === 'pending' && <span className="thumb-state">Reading…</span>}
        {(item.status === 'unsupported' || item.status === 'error') && (
          <span className="thumb-state warn" title={item.statusDetail}><TriangleAlert size={12} /> {item.status === 'unsupported' ? 'Needs conversion' : 'Unreadable'}</span>
        )}
        {item.kind === 'video' && duration != null && <span className="duration-pill">{formatDuration(duration)}</span>}
      </button>
      <button type="button" className={`select-box ${selected ? 'on' : ''}`} onClick={() => onToggle(item.id)} aria-pressed={selected} aria-label={`${selected ? 'Deselect' : 'Select'} ${item.title}`}>
        {selected && <Check size={14} />}
      </button>
      <div className="media-info">
        <b title={item.name}>{item.title}</b>
        <small>{detail}</small>
      </div>
      <button type="button" className="stream-btn-card" onClick={() => onStream(item)} disabled={!canStream || item.status === 'unsupported' || item.status === 'error'} aria-label={`Stream ${item.title} to player`} title={canStream ? 'Stream to player' : 'Pair with a player first'}>
        <Cast size={15} />
      </button>
      <button type="button" className={`queue-btn ${queued ? 'queued' : ''}`} onClick={() => onQueue([item.id])} disabled={queued} aria-label={queued ? 'Already in queue' : `Add ${item.title} to queue`} title={queued ? 'In queue' : 'Add to queue'}>
        {queued ? <Check size={15} /> : <ListPlus size={16} />}
      </button>
    </article>
  );
}

export default memo(MediaCard);
