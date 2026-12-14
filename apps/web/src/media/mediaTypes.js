// Pure helpers: media classification and formatting. No DOM or React imports,
// so this file runs unchanged in React web, React Native and Node tests.

export const MEDIA_KINDS = Object.freeze({ VIDEO: 'video', AUDIO: 'audio', IMAGE: 'image' });

const EXTENSIONS = {
  video: ['mp4', 'm4v', 'webm', 'mkv', 'mov', 'avi', 'ogv', '3gp', 'ts', 'mpg', 'mpeg'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'weba', 'amr'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'svg', 'heic', 'heif']
};

// Used for the <input accept> attribute and the File System Access picker.
export const ACCEPT_ATTRIBUTE = 'video/*,audio/*,image/*,' +
  Object.values(EXTENSIONS).flat().map((ext) => `.${ext}`).join(',');

export function getExtension(name = '') {
  const index = String(name).lastIndexOf('.');
  return index > 0 ? String(name).slice(index + 1).toLowerCase() : '';
}

/** Returns 'video' | 'audio' | 'image' | null. MIME type wins; extension is the fallback
 *  because Android often reports an empty MIME type for .mkv, .flac, etc. */
export function classifyMedia({ name = '', type = '' } = {}) {
  const mime = String(type).toLowerCase();
  if (mime.startsWith('video/')) return MEDIA_KINDS.VIDEO;
  if (mime.startsWith('audio/')) return MEDIA_KINDS.AUDIO;
  if (mime.startsWith('image/')) return MEDIA_KINDS.IMAGE;
  const ext = getExtension(name);
  for (const [kind, list] of Object.entries(EXTENSIONS)) if (list.includes(ext)) return kind;
  return null;
}

/** Best MIME type for canPlayType() when the file reports none. */
const FALLBACK_MIME = {
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime',
  avi: 'video/x-msvideo', ogv: 'video/ogg', '3gp': 'video/3gpp', mpg: 'video/mpeg', mpeg: 'video/mpeg',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg; codecs=opus', weba: 'audio/webm', amr: 'audio/amr',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml', heic: 'image/heic', heif: 'image/heif'
};

export function resolveMimeType({ name = '', type = '' } = {}) {
  return type || FALLBACK_MIME[getExtension(name)] || '';
}

export function stripExtension(name = '') {
  const index = String(name).lastIndexOf('.');
  return index > 0 ? String(name).slice(0, index) : String(name);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Stable fingerprint used to ignore the same file when it is added twice. */
export function fingerprint({ name, size, lastModified }) {
  return `${name}|${size}|${lastModified}`;
}

let idCounter = 0;
/** crypto.randomUUID() only exists in secure contexts (HTTPS/localhost). On a LAN address such as
 *  http://192.168.1.20:5173 it is undefined, so fall back to a safe local identifier. */
export function createId(prefix = 'media') {
  idCounter += 1;
  let random = '';
  try {
    const bytes = new Uint8Array(6);
    globalThis.crypto.getRandomValues(bytes);
    random = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    random = Math.random().toString(16).slice(2, 14).padEnd(12, '0');
  }
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${random}`;
}
