/**
 * Decide what NEXT / PREVIOUS should do. Pure so it can be tested and reused by the native client.
 *
 *  NEXT:      next queue item; if nothing is playing (or the item is not queued) start the first one.
 *  PREVIOUS:  if more than `restartAfter` seconds in, restart the current item (like most players);
 *             otherwise go to the previous item; at the first item, restart it.
 * Returns { action: 'play', id } | { action: 'restart' } | { action: 'none', error }
 */
export function resolveRelative({ queue, currentId, delta, position = 0, restartAfter = 3 }) {
  const index = currentId ? queue.indexOf(currentId) : -1;
  if (delta > 0) {
    if (!queue.length) return { action: 'none', error: 'EMPTY_QUEUE' };
    if (index === -1) return { action: 'play', id: queue[0] };
    return index + 1 < queue.length ? { action: 'play', id: queue[index + 1] } : { action: 'none', error: 'END_OF_QUEUE' };
  }
  if (index === -1) return currentId ? { action: 'restart' } : { action: 'none', error: queue.length ? 'NOTHING_PLAYING' : 'EMPTY_QUEUE' };
  if ((position ?? 0) > restartAfter || index === 0) return { action: 'restart' };
  return { action: 'play', id: queue[index - 1] };
}
