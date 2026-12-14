import { ACCEPT_ATTRIBUTE, classifyMedia } from '../mediaTypes.js';

/**
 * Platform adapter for the web build.
 *
 * Every adapter implements the same contract so the library, preview and (later) streaming code never
 * touch platform APIs directly. A React Native/Android adapter will implement the same methods using
 * the Android MediaStore / Storage Access Framework and `content://` URIs.
 *
 *   id                         string
 *   capabilities               { nativePicker, persistentAccess }
 *   canHandle(item)            does this adapter own the item's source?
 *   pickFiles()                Promise<File[]>   (only when capabilities.nativePicker)
 *   getPlayableUrl(item)       URL usable by <video>/<audio>/<img> (cached)
 *   release(item)              free the URL created for that item
 *   releaseAll()               free everything
 */
const urlCache = new Map(); // item.id -> object URL

const canUseNativePicker = () =>
  typeof window !== 'undefined' && window.isSecureContext && typeof window.showOpenFilePicker === 'function';

export const browserFileAdapter = {
  id: 'browser-file',
  accept: ACCEPT_ATTRIBUTE,
  capabilities: {
    // showOpenFilePicker needs HTTPS or localhost. Over http://LAN-IP the hidden <input type="file"> is used instead.
    get nativePicker() { return canUseNativePicker(); },
    persistentAccess: false // File objects cannot be re-opened after a page reload
  },

  canHandle(item) { return item?.source?.type === 'browser-file'; },

  async pickFiles() {
    try {
      const handles = await window.showOpenFilePicker({
        multiple: true,
        types: [
          { description: 'Videos', accept: { 'video/*': [] } },
          { description: 'Audio', accept: { 'audio/*': [] } },
          { description: 'Images', accept: { 'image/*': [] } }
        ],
        excludeAcceptAllOption: false
      });
      return await Promise.all(handles.map((handle) => handle.getFile()));
    } catch (error) {
      if (error?.name === 'AbortError') return []; // user cancelled
      throw error;
    }
  },

  /** Convert an <input type="file"> FileList into File[] (media types only). */
  fromFileList(fileList) {
    return Array.from(fileList || []).filter((file) => classifyMedia(file));
  },

  getPlayableUrl(item) {
    if (!this.canHandle(item)) throw new Error('Unsupported media source');
    let url = urlCache.get(item.id);
    if (!url) { url = URL.createObjectURL(item.source.file); urlCache.set(item.id, url); }
    return url;
  },

  release(item) {
    const url = urlCache.get(item.id);
    if (url) { URL.revokeObjectURL(url); urlCache.delete(item.id); }
  },

  releaseAll() {
    urlCache.forEach((url) => URL.revokeObjectURL(url));
    urlCache.clear();
  }
};
