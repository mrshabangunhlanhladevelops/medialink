import { ArrowDown, ArrowUp, ListMusic, Shuffle, Trash2, X } from 'lucide-react';
import { formatDuration } from '../../media/mediaTypes.js';
import { KIND_META } from './kindMeta.js';

export default function QueuePanel({ items, currentId, onOpen, onRemove, onMove, onClear, onShuffle }) {
  const totalDuration = items.reduce((sum, item) => sum + (item.kind === 'image' ? 0 : item.metadata.duration || 0), 0);
  return (
    <aside className="queue-panel" aria-label="Playlist queue">
      <div className="queue-head">
        <div><ListMusic size={16} /> <b>Queue</b> <span className="queue-count">{items.length}</span></div>
        <div className="queue-tools">
          <button type="button" className="icon-ghost" onClick={onShuffle} disabled={items.length < 2} aria-label="Shuffle queue" title="Shuffle"><Shuffle size={15} /></button>
          <button type="button" className="icon-ghost" onClick={onClear} disabled={!items.length} aria-label="Clear queue" title="Clear queue"><Trash2 size={15} /></button>
        </div>
      </div>
      {items.length === 0 ? (
        <p className="queue-empty">Select media and add it to the queue. Items play in this order once a player is connected.</p>
      ) : (
        <>
          <ol className="queue-list">
            {items.map((item, index) => {
              const { Icon } = KIND_META[item.kind];
              return (
                <li key={item.id} className={item.id === currentId ? 'current' : ''}>
                  <span className="queue-index">{index + 1}</span>
                  <button type="button" className="queue-title" onClick={() => onOpen(item.id)} title={item.name}>
                    <Icon size={14} /> <span>{item.title}</span>
                  </button>
                  <span className="queue-actions">
                    <button type="button" className="icon-ghost" onClick={() => onMove(index, index - 1)} disabled={index === 0} aria-label={`Move ${item.title} up`}><ArrowUp size={14} /></button>
                    <button type="button" className="icon-ghost" onClick={() => onMove(index, index + 1)} disabled={index === items.length - 1} aria-label={`Move ${item.title} down`}><ArrowDown size={14} /></button>
                    <button type="button" className="icon-ghost" onClick={() => onRemove(item.id)} aria-label={`Remove ${item.title} from queue`}><X size={14} /></button>
                  </span>
                </li>
              );
            })}
          </ol>
          {totalDuration > 0 && <div className="queue-total">Total playing time {formatDuration(totalDuration)}</div>}
        </>
      )}
    </aside>
  );
}
