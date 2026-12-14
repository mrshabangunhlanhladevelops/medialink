// Pure state container for the media library, selection and playlist queue.
// No React/DOM imports: unit-testable with `node --test`.

export const initialLibraryState = Object.freeze({
  byId: {},          // id -> MediaItem
  order: [],         // ids in insertion order
  selection: [],     // selected ids (multi-select in the library)
  queue: [],         // playlist queue (ids, in play order)
  previewId: null,   // item currently shown in the preview panel
  query: '',
  kind: 'all',       // all | video | audio | image
  sort: 'added'      // added | name | size | duration | date
});

const without = (list, ids) => { const drop = new Set(ids); return list.filter((id) => !drop.has(id)); };

export function libraryReducer(state, action) {
  switch (action.type) {
    case 'ADD_ITEMS': {
      const known = new Set(Object.values(state.byId).map((item) => item.fingerprint));
      const byId = { ...state.byId };
      const order = [...state.order];
      const added = [];
      for (const item of action.items) {
        if (!item || known.has(item.fingerprint)) continue;
        known.add(item.fingerprint);
        byId[item.id] = item;
        order.push(item.id);
        added.push(item.id);
      }
      return added.length ? { ...state, byId, order } : state;
    }
    case 'UPDATE_ITEM': {
      const current = state.byId[action.id];
      if (!current) return state;
      const next = { ...current, ...action.patch, metadata: { ...current.metadata, ...(action.patch.metadata || {}) } };
      return { ...state, byId: { ...state.byId, [action.id]: next } };
    }
    case 'REMOVE_ITEMS': {
      const ids = action.ids.filter((id) => state.byId[id]);
      if (!ids.length) return state;
      const byId = { ...state.byId };
      ids.forEach((id) => delete byId[id]);
      return {
        ...state,
        byId,
        order: without(state.order, ids),
        selection: without(state.selection, ids),
        queue: without(state.queue, ids),
        previewId: ids.includes(state.previewId) ? null : state.previewId
      };
    }
    case 'CLEAR_LIBRARY':
      return { ...initialLibraryState, query: state.query, kind: state.kind, sort: state.sort };
    case 'SET_QUERY': return { ...state, query: action.query };
    case 'SET_KIND': return { ...state, kind: action.kind };
    case 'SET_SORT': return { ...state, sort: action.sort };

    case 'TOGGLE_SELECT': {
      if (!state.byId[action.id]) return state;
      const selected = state.selection.includes(action.id);
      return { ...state, selection: selected ? without(state.selection, [action.id]) : [...state.selection, action.id] };
    }
    case 'SELECT_MANY': {
      const merged = new Set(state.selection);
      action.ids.forEach((id) => state.byId[id] && merged.add(id));
      return { ...state, selection: [...merged] };
    }
    case 'CLEAR_SELECTION': return state.selection.length ? { ...state, selection: [] } : state;

    case 'QUEUE_ADD': {
      const queued = new Set(state.queue);
      const fresh = action.ids.filter((id) => {
        if (!state.byId[id] || queued.has(id)) return false;
        queued.add(id); // also dedupes repeats inside the same batch
        return true;
      });
      return fresh.length ? { ...state, queue: [...state.queue, ...fresh] } : state;
    }
    case 'QUEUE_REMOVE': return { ...state, queue: without(state.queue, [action.id]) };
    case 'QUEUE_CLEAR': return state.queue.length ? { ...state, queue: [] } : state;
    case 'QUEUE_MOVE': {
      const { from, to } = action;
      const n = state.queue.length;
      if (from === to || from < 0 || to < 0 || from >= n || to >= n) return state;
      const queue = [...state.queue];
      const [moved] = queue.splice(from, 1);
      queue.splice(to, 0, moved);
      return { ...state, queue };
    }
    case 'QUEUE_SET': {
      // Caller supplies a full permutation (e.g. shuffled); reject anything that is not one.
      const a = [...state.queue].sort().join('|');
      const b = [...action.queue].sort().join('|');
      return a === b ? { ...state, queue: [...action.queue] } : state;
    }
    case 'SET_PREVIEW': return state.previewId === action.id ? state : { ...state, previewId: action.id };
    default: return state;
  }
}

/* ---------- selectors ---------- */

const SORTERS = {
  added: (a, b) => a.addedAt - b.addedAt, // stable sort keeps selection order on ties
  name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
  size: (a, b) => b.size - a.size,
  duration: (a, b) => (b.metadata.duration ?? -1) - (a.metadata.duration ?? -1),
  date: (a, b) => b.lastModified - a.lastModified
};

export function selectVisibleItems(state) {
  const query = state.query.trim().toLowerCase();
  const items = state.order.map((id) => state.byId[id]).filter(Boolean).filter((item) => {
    if (state.kind !== 'all' && item.kind !== state.kind) return false;
    return !query || item.name.toLowerCase().includes(query) || item.kind.includes(query);
  });
  return items.sort(SORTERS[state.sort] || SORTERS.added);
}

export function selectCounts(state) {
  const counts = { all: 0, video: 0, audio: 0, image: 0 };
  for (const id of state.order) { const item = state.byId[id]; if (item) { counts.all += 1; counts[item.kind] += 1; } }
  return counts;
}

export const selectQueueItems = (state) => state.queue.map((id) => state.byId[id]).filter(Boolean);

/** Neighbouring queue entries for the item being previewed (null when not queued). */
export function selectQueueNeighbours(state) {
  const index = state.queue.indexOf(state.previewId);
  if (index === -1) return { index: -1, previous: null, next: null };
  return { index, previous: state.queue[index - 1] ?? null, next: state.queue[index + 1] ?? null };
}
