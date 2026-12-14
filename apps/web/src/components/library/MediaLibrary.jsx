import { useCallback, useMemo, useRef, useState } from 'react';
import { CheckSquare, FolderOpen, ListPlus, Trash2, X } from 'lucide-react';
import { useMediaLibrary } from '../../hooks/useMediaLibrary.js';
import { defaultAdapter } from '../../media/adapters/index.js';
import { useControllerStreaming } from '../../hooks/useControllerStreaming.js';
import StreamBar from '../stream/StreamBar.jsx';
import LibraryToolbar from './LibraryToolbar.jsx';
import MediaCard from './MediaCard.jsx';
import PreviewModal from './PreviewModal.jsx';
import QueuePanel from './QueuePanel.jsx';

function describeAdd({ added, duplicates, rejected }) {
  const parts = [];
  if (added) parts.push(`Added ${added} file${added === 1 ? '' : 's'}.`);
  if (duplicates) parts.push(`${duplicates} already in your library.`);
  if (rejected) parts.push(`${rejected} skipped (not video, audio or image).`);
  return parts.join(' ') || 'No media files were selected.';
}

export default function MediaLibrary({ socket, paired }) {
  const { state, visibleItems, counts, queueItems, neighbours, previewItem, actions } = useMediaLibrary();
  const stateRef = useRef(state);
  stateRef.current = state;
  const [streamBusy, setStreamBusy] = useState(false);
  const [streamError, setStreamError] = useState('');
  const streamingRef = useRef(null);

  const streamItem = useCallback(async (item) => {
    setStreamError(''); setStreamBusy(true);
    const result = await streamingRef.current.start(item);
    if (!result.ok) setStreamError(result.error);
    setStreamBusy(false);
  }, []);

  // When a video/audio finishes, continue with the next item in the queue.
  const handleMediaEnded = useCallback((endedId) => {
    const { queue, byId } = stateRef.current;
    const next = byId[queue[queue.indexOf(endedId) + 1]];
    if (queue.includes(endedId) && next) streamItem(next); else streamingRef.current?.stop();
  }, [streamItem]);

  const streaming = useControllerStreaming({ socket, paired, onMediaEnded: handleMediaEnded });
  streamingRef.current = streaming;
  const streamingId = streaming.snapshot.nowStreaming?.id ?? null;
  const inputRef = useRef(null);
  const [notice, setNotice] = useState('');
  const [picking, setPicking] = useState(false);

  const selectedSet = useMemo(() => new Set(state.selection), [state.selection]);
  const queuedSet = useMemo(() => new Set(state.queue), [state.queue]);
  const allVisibleSelected = visibleItems.length > 0 && visibleItems.every((item) => selectedSet.has(item.id));

  async function handleAdd() {
    setNotice('');
    if (!defaultAdapter.capabilities.nativePicker) return inputRef.current?.click();
    setPicking(true);
    try {
      const files = await defaultAdapter.pickFiles();
      if (files.length) setNotice(describeAdd(actions.addFiles(files)));
    } catch {
      inputRef.current?.click(); // picker failed (permissions/policy): fall back to the classic input
    } finally { setPicking(false); }
  }

  function handleInput(event) {
    const files = defaultAdapter.fromFileList(event.target.files);
    const skipped = (event.target.files?.length || 0) - files.length;
    const result = actions.addFiles(files);
    setNotice(describeAdd({ ...result, rejected: result.rejected + skipped }));
    event.target.value = ''; // allow choosing the same file again
  }

  function removeSelected() {
    actions.removeItems(state.selection);
  }

  const goTo = (id) => id && actions.openPreview(id);

  return (
    <section className="library" aria-label="Media library">
      <input ref={inputRef} type="file" multiple accept={defaultAdapter.accept} onChange={handleInput} hidden data-testid="file-input" />
      <LibraryToolbar
        counts={counts} kind={state.kind} query={state.query} sort={state.sort} busy={picking}
        onKind={actions.setKind} onQuery={actions.setQuery} onSort={actions.setSort} onAdd={handleAdd}
      />

      <StreamBar paired={paired} snapshot={streaming.snapshot} stats={streaming.stats} busy={streamBusy} error={streamError}
        hasQueue={queueItems.length > 0} onStreamQueue={() => streamItem(queueItems[0])} onStop={streaming.stop} />

      {notice && <div className="lib-notice" role="status">{notice}<button type="button" className="icon-ghost" onClick={() => setNotice('')} aria-label="Dismiss"><X size={14} /></button></div>}

      {state.selection.length > 0 && (
        <div className="selection-bar" role="toolbar" aria-label="Selection actions">
          <b>{state.selection.length} selected</b>
          <span>
            <button type="button" onClick={() => { actions.queueAdd(state.selection); actions.clearSelection(); }}><ListPlus size={15} /> Add to queue</button>
            <button type="button" onClick={removeSelected}><Trash2 size={15} /> Remove</button>
            <button type="button" onClick={actions.clearSelection}>Clear</button>
          </span>
        </div>
      )}

      <div className="library-body">
        <div className="library-main">
          {counts.all === 0 ? (
            <div className="lib-empty">
              <div className="lib-empty-icon"><FolderOpen size={28} /></div>
              <h3>Your library is empty</h3>
              <p>Choose videos, music or photos from this device. Files stay on this device; nothing is uploaded.</p>
              <button type="button" className="primary-button" onClick={handleAdd}>Add media</button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="lib-empty compact"><p>No media matches your search or filter.</p></div>
          ) : (
            <>
              <div className="lib-list-head">
                <span>{visibleItems.length} item{visibleItems.length === 1 ? '' : 's'}</span>
                <span>
                  <button type="button" className="text-btn" onClick={() => allVisibleSelected ? actions.clearSelection() : actions.selectMany(visibleItems.map((i) => i.id))}>
                    <CheckSquare size={14} /> {allVisibleSelected ? 'Deselect all' : 'Select all'}
                  </button>
                  <button type="button" className="text-btn" onClick={actions.clearLibrary}>Clear library</button>
                </span>
              </div>
              <div className="media-grid">
                {visibleItems.map((item) => (
                  <MediaCard key={item.id} item={item} selected={selectedSet.has(item.id)} queued={queuedSet.has(item.id)}
                    streaming={streamingId === item.id} canStream={streaming.canStream} onStream={streamItem}
                    onToggle={actions.toggleSelect} onOpen={actions.openPreview} onQueue={actions.queueAdd} />
                ))}
              </div>
            </>
          )}
        </div>

        <QueuePanel items={queueItems} currentId={state.previewId} onOpen={actions.openPreview} onRemove={actions.queueRemove}
          onMove={actions.queueMove} onClear={actions.queueClear} onShuffle={actions.queueShuffle} />
      </div>

      {previewItem && (
        <PreviewModal item={previewItem} queued={queuedSet.has(previewItem.id)} neighbours={neighbours} canStream={streaming.canStream} onStream={streamItem}
          onClose={actions.closePreview} onPrevious={() => goTo(neighbours.previous)} onNext={() => goTo(neighbours.next)} onQueue={actions.queueAdd} />
      )}
    </section>
  );
}
