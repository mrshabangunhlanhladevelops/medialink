import { MEDIA_KINDS } from './mediaTypes.js';

const THUMB_MAX = 320;
const TIMEOUT_MS = 15000;

/**
 * Reads duration/dimensions and builds a thumbnail using ordinary browser elements.
 * Resolves with { status, statusDetail, metadata, thumbnailBlob } — never rejects.
 * `status: 'unsupported'` means this device cannot decode the file (e.g. HEVC/MKV in some browsers).
 */
export async function probeMedia(item, url) {
  try {
    if (item.kind === MEDIA_KINDS.IMAGE) return await probeImage(url);
    if (item.kind === MEDIA_KINDS.VIDEO) return await probeVideo(url);
    return await probeAudio(url);
  } catch (error) {
    return failure('error', error?.message || 'Could not read this file.');
  }
}

const failure = (status, statusDetail) =>
  ({ status, statusDetail, metadata: {}, thumbnailBlob: null });

const UNSUPPORTED = 'This browser cannot decode this file. It will need conversion before it can be played here.';

function canvasToBlob(source, width, height) {
  const scale = Math.min(1, THUMB_MAX / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.72));
}

function probeImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(failure('error', 'Timed out reading the image.')), TIMEOUT_MS);
    img.onload = async () => {
      clearTimeout(timer);
      const width = img.naturalWidth, height = img.naturalHeight;
      let thumbnailBlob = null;
      try { thumbnailBlob = await canvasToBlob(img, width || 1, height || 1); } catch { /* optional */ }
      resolve({ status: 'ready', statusDetail: '', metadata: { width, height }, thumbnailBlob });
    };
    img.onerror = () => { clearTimeout(timer); resolve(failure('unsupported', UNSUPPORTED)); };
    img.src = url;
  });
}

function probeAudio(url) {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const done = (result) => { clearTimeout(timer); audio.removeAttribute('src'); audio.load(); resolve(result); };
    const timer = setTimeout(() => done(failure('error', 'Timed out reading the audio file.')), TIMEOUT_MS);
    audio.onloadedmetadata = () => done({
      status: 'ready', statusDetail: '',
      metadata: { duration: Number.isFinite(audio.duration) ? audio.duration : null }, thumbnailBlob: null
    });
    audio.onerror = () => done(failure('unsupported', UNSUPPORTED));
    audio.src = url;
  });
}

function probeVideo(url) {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    let metadata = null;
    const done = (result) => { clearTimeout(timer); video.removeAttribute('src'); video.load(); resolve(result); };
    const timer = setTimeout(() => done(metadata
      ? { status: 'ready', statusDetail: '', metadata, thumbnailBlob: null }
      : failure('error', 'Timed out reading the video.')), TIMEOUT_MS);

    video.onerror = () => done(metadata
      ? { status: 'unsupported', statusDetail: UNSUPPORTED, metadata, thumbnailBlob: null }
      : failure('unsupported', UNSUPPORTED));

    video.onloadedmetadata = () => {
      metadata = {
        duration: Number.isFinite(video.duration) ? video.duration : null,
        width: video.videoWidth || null,
        height: video.videoHeight || null
      };
      if (!video.videoWidth) { // audio decodes but the video track does not (e.g. unsupported codec)
        return done({ status: 'unsupported', statusDetail: 'The video track cannot be decoded on this device.', metadata, thumbnailBlob: null });
      }
      const target = metadata.duration ? Math.min(metadata.duration * 0.1, 5) : 0;
      video.currentTime = target > 0 ? target : 0.01;
    };

    video.onseeked = async () => {
      await waitForPaintedFrame(video); // drawing right after 'seeked' can capture a black frame
      let thumbnailBlob = null;
      try { thumbnailBlob = await canvasToBlob(video, video.videoWidth, video.videoHeight); } catch { /* optional */ }
      done({ status: 'ready', statusDetail: '', metadata, thumbnailBlob });
    };
    video.src = url;
  });
}

function waitForPaintedFrame(video) {
  return new Promise((resolve) => {
    const fallback = setTimeout(resolve, 600);
    const finish = () => { clearTimeout(fallback); resolve(); };
    if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(finish);
    else requestAnimationFrame(() => requestAnimationFrame(finish));
  });
}
