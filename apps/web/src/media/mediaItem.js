import { classifyMedia, createId, fingerprint, resolveMimeType, stripExtension } from './mediaTypes.js';

/**
 * MediaItem — the platform-neutral description of one piece of media.
 * The UI, playlist and (later) remote protocol only ever see this shape.
 *
 * {
 *   id, fingerprint, name, title, kind, mime, size, lastModified,
 *   source:   { type: 'browser-file', file }  // web. Android later: { type: 'android-uri', uri }
 *   metadata: { duration, width, height }     // filled in asynchronously
 *   thumbnail: string | null                  // blob/data URL
 *   status:   'pending' | 'ready' | 'unsupported' | 'error'
 * }
 */
export function createBrowserMediaItem(file) {
  const kind = classifyMedia(file);
  if (!kind) return null;
  const info = { name: file.name, size: file.size, lastModified: file.lastModified };
  return {
    id: createId('media'),
    fingerprint: fingerprint(info),
    name: file.name,
    title: stripExtension(file.name),
    kind,
    mime: resolveMimeType(file),
    size: file.size,
    lastModified: file.lastModified,
    addedAt: Date.now(),
    source: { type: 'browser-file', file },
    metadata: { duration: null, width: null, height: null },
    thumbnail: null,
    status: 'pending',
    statusDetail: ''
  };
}

/** Strip non-serialisable/private parts before anything leaves the device (future protocol use). */
export function toPublicDescriptor(item) {
  return {
    id: item.id,
    title: item.title,
    kind: item.kind,
    mime: item.mime,
    size: item.size,
    duration: item.metadata.duration,
    width: item.metadata.width,
    height: item.metadata.height
  };
}
