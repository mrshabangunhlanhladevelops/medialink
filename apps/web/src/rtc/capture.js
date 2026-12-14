/**
 * Turns a MediaItem into a MediaStream that can be added to an RTCPeerConnection.
 *
 *  - video/audio: a hidden media element plays the local file and element.captureStream() is used.
 *    captureStream() is not available everywhere (e.g. Safari), so failure is reported clearly
 *    instead of assumed away; native adapters will provide their own capture path.
 *  - image: drawn on a canvas and captured at a low frame rate.
 */
export class CaptureError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const LOAD_TIMEOUT_MS = 15000;
const MAX_IMAGE_W = 1920, MAX_IMAGE_H = 1080;

export async function createCapture(item, adapter, { onEnded } = {}) {
  const url = adapter.getPlayableUrl(item);
  return item.kind === 'image' ? captureImage(url) : captureElement(item, url, onEnded);
}

async function captureImage(url) {
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { throw new CaptureError('decode', 'This image cannot be decoded on this device.'); }
  const scale = Math.min(1, MAX_IMAGE_W / img.naturalWidth, MAX_IMAGE_H / img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(img.naturalWidth * scale) & ~1);   // even sizes suit video encoders
  canvas.height = Math.max(2, Math.round(img.naturalHeight * scale) & ~1);
  const ctx = canvas.getContext('2d');
  const draw = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  draw();
  if (typeof canvas.captureStream !== 'function') throw new CaptureError('unsupported', 'This browser cannot stream images (canvas capture is unavailable).');
  const stream = canvas.captureStream(5);
  stream.getVideoTracks().forEach((t) => { t.contentHint = 'detail'; });
  const timer = setInterval(draw, 400); // a static canvas produces no frames; redraw keeps the stream alive
  return {
    stream, element: null,
    dispose() { clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); }
  };
}

async function captureElement(item, url, onEnded) {
  const el = document.createElement(item.kind === 'audio' ? 'audio' : 'video');
  el.muted = true;            // the controller does not need to play it out loud; the captured stream still carries audio
  el.playsInline = true;
  el.preload = 'auto';
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, { position: 'fixed', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none', left: '0', top: '0' });
  document.body.appendChild(el);

  const cleanup = () => { el.pause(); el.removeAttribute('src'); el.load(); el.remove(); };
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new CaptureError('timeout', 'Timed out opening the file.')), LOAD_TIMEOUT_MS);
      el.onloadedmetadata = () => { clearTimeout(timer); resolve(); };
      el.onerror = () => { clearTimeout(timer); reject(new CaptureError('decode', 'This file cannot be decoded on this device.')); };
      el.src = url;
    });
    const capture = el.captureStream || el.mozCaptureStream;
    if (typeof capture !== 'function') throw new CaptureError('unsupported', 'This browser cannot capture media for streaming (captureStream is unavailable).');
    await el.play();
    const stream = capture.call(el);
    // Tracks can appear slightly after playback starts.
    for (let i = 0; i < 30 && stream.getTracks().length === 0; i += 1) await new Promise((r) => setTimeout(r, 100));
    if (stream.getTracks().length === 0) throw new CaptureError('empty', 'No audio or video could be captured from this file.');
    el.onended = () => onEnded?.();
    return {
      stream, element: el,
      dispose() { stream.getTracks().forEach((t) => t.stop()); el.onended = null; cleanup(); }
    };
  } catch (error) {
    cleanup();
    if (error instanceof CaptureError) throw error;
    if (error?.name === 'NotAllowedError') throw new CaptureError('blocked', 'The browser blocked playback. Tap Stream again.');
    throw new CaptureError('error', error?.message || 'Could not start the stream.');
  }
}
