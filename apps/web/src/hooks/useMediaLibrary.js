import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { initialLibraryState, libraryReducer, selectCounts, selectQueueItems, selectQueueNeighbours, selectVisibleItems } from '../media/libraryReducer.js';
import { createBrowserMediaItem } from '../media/mediaItem.js';
import { classifyMedia, fingerprint } from '../media/mediaTypes.js';
import { defaultAdapter, getAdapterFor } from '../media/adapters/index.js';
import { probeMedia } from '../media/metadata.js';
import { createTaskQueue } from '../media/taskQueue.js';

/**
 * Business logic for the media library. Components stay presentational: they read `state`/derived
 * lists and call the actions returned here.
 */
export function useMediaLibrary() {
  const [state, dispatch] = useReducer(libraryReducer, initialLibraryState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const probeQueue = useRef(null);
  const thumbnails = useRef(new Map()); // id -> blob URL we created (revoked on removal)

  useEffect(() => {
    probeQueue.current = createTaskQueue(2);
    return () => {
      probeQueue.current.clear();
      probeQueue.current = null;
      thumbnails.current.forEach((url) => URL.revokeObjectURL(url));
      thumbnails.current.clear();
      defaultAdapter.releaseAll();
    };
  }, []);

  const releaseItem = useCallback((id) => {
    const url = thumbnails.current.get(id);
    if (url) { URL.revokeObjectURL(url); thumbnails.current.delete(id); }
    const item = stateRef.current.byId[id];
    if (item) getAdapterFor(item)?.release(item);
  }, []);

  const scheduleProbe = useCallback((item) => {
    const queue = probeQueue.current;
    if (!queue) return;
    queue.add(async () => {
      if (!stateRef.current.byId[item.id]) return; // removed while waiting
      const adapter = getAdapterFor(item);
      const url = adapter.getPlayableUrl(item);
      const result = await probeMedia(item, url);
      if (!stateRef.current.byId[item.id]) { adapter.release(item); return; }
      let thumbnail = null;
      if (result.thumbnailBlob) {
        thumbnail = URL.createObjectURL(result.thumbnailBlob);
        thumbnails.current.set(item.id, thumbnail);
      }
      // The probe URL is not needed afterwards; the preview recreates it on demand.
      if (stateRef.current.previewId !== item.id) adapter.release(item);
      dispatch({ type: 'UPDATE_ITEM', id: item.id, patch: {
        status: result.status, statusDetail: result.statusDetail, metadata: result.metadata, thumbnail
      } });
    });
  }, []);

  /** Add File objects. Returns { added, duplicates, rejected } so the UI can explain what happened. */
  const addFiles = useCallback((files) => {
    const list = Array.from(files || []);
    const seen = new Set(Object.values(stateRef.current.byId).map((item) => item.fingerprint));
    const fresh = [];
    let duplicates = 0, rejected = 0;
    for (const file of list) {
      if (!classifyMedia(file)) { rejected += 1; continue; }
      const key = fingerprint(file);
      if (seen.has(key)) { duplicates += 1; continue; }
      seen.add(key);
      fresh.push(createBrowserMediaItem(file));
    }
    if (fresh.length) {
      dispatch({ type: 'ADD_ITEMS', items: fresh });
      fresh.forEach(scheduleProbe);
    }
    return { added: fresh.length, duplicates, rejected };
  }, [scheduleProbe]);

  const removeItems = useCallback((ids) => {
    ids.forEach(releaseItem);
    dispatch({ type: 'REMOVE_ITEMS', ids });
  }, [releaseItem]);

  const clearLibrary = useCallback(() => {
    stateRef.current.order.forEach(releaseItem);
    probeQueue.current?.clear();
    dispatch({ type: 'CLEAR_LIBRARY' });
  }, [releaseItem]);

  const visibleItems = useMemo(() => selectVisibleItems(state), [state]);
  const counts = useMemo(() => selectCounts(state), [state]);
  const queueItems = useMemo(() => selectQueueItems(state), [state]);
  const neighbours = useMemo(() => selectQueueNeighbours(state), [state]);
  const previewItem = state.previewId ? state.byId[state.previewId] || null : null;

  const actions = useMemo(() => ({
    addFiles, removeItems, clearLibrary,
    setQuery: (query) => dispatch({ type: 'SET_QUERY', query }),
    setKind: (kind) => dispatch({ type: 'SET_KIND', kind }),
    setSort: (sort) => dispatch({ type: 'SET_SORT', sort }),
    toggleSelect: (id) => dispatch({ type: 'TOGGLE_SELECT', id }),
    selectMany: (ids) => dispatch({ type: 'SELECT_MANY', ids }),
    clearSelection: () => dispatch({ type: 'CLEAR_SELECTION' }),
    queueAdd: (ids) => dispatch({ type: 'QUEUE_ADD', ids }),
    queueRemove: (id) => dispatch({ type: 'QUEUE_REMOVE', id }),
    queueClear: () => dispatch({ type: 'QUEUE_CLEAR' }),
    queueMove: (from, to) => dispatch({ type: 'QUEUE_MOVE', from, to }),
    queueShuffle: () => {
      const queue = [...stateRef.current.queue];
      for (let i = queue.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [queue[i], queue[j]] = [queue[j], queue[i]];
      }
      dispatch({ type: 'QUEUE_SET', queue });
    },
    openPreview: (id) => dispatch({ type: 'SET_PREVIEW', id }),
    closePreview: () => dispatch({ type: 'SET_PREVIEW', id: null })
  }), [addFiles, removeItems, clearLibrary]);

  return { state, visibleItems, counts, queueItems, neighbours, previewItem, actions };
}
