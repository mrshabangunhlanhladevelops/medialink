import { CONTROL_LABEL, streamStarted, streamStopped } from './protocol.js';
import { createCapture } from './capture.js';

const MAX_VIDEO_BITRATE = 6_000_000;   // generous for a LAN; the browser still adapts to the network
const DISCONNECT_GRACE_MS = 4000;
const MAX_ICE_RESTARTS = 3;

/**
 * Controller side of the connection. The controller is always the offerer.
 *
 * Design: one RTCPeerConnection with two persistent send-only transceivers (video + audio). Switching
 * media uses RTCRtpSender.replaceTrack(), so there is no renegotiation per item and the player's
 * <video> keeps the same MediaStream. Renegotiation only happens for the first offer and ICE restarts.
 */
export class ControllerPeer {
  #signaling; #iceServers; #onChange; #onMediaEnded;
  #pc = null; #channel = null; #localStream = null;
  #videoSender = null; #audioSender = null;
  #capture = null; #nowStreaming = null; #lastControl = null;
  #pendingCandidates = []; #negotiated = false;
  #restarts = 0; #disconnectTimer = null; #closed = false; #lock = Promise.resolve();
  #connection = 'new'; #ice = 'new'; #error = '';

  constructor({ signaling, iceServers, onChange, onMediaEnded }) {
    this.#signaling = signaling;
    this.#iceServers = iceServers;
    this.#onChange = onChange;
    this.#onMediaEnded = onMediaEnded;
    signaling.subscribe((msg) => this.#handleSignal(msg));
  }

  get pc() { return this.#pc; }

  /** Start (or switch to) streaming an item. Resolves when the media is flowing into the connection. */
  stream(item, adapter) {
    return this.#run(async () => {
      this.#error = '';
      this.#emit();
      await this.#detachCapture();
      let capture;
      try {
        capture = await createCapture(item, adapter, { onEnded: () => this.#onMediaEnded?.(item.id) });
      } catch (error) {
        this.#nowStreaming = null;
        this.#error = error.message;
        this.#emit();
        throw error;
      }
      if (this.#closed) { capture.dispose(); return; }
      this.#capture = capture;
      const pc = this.#ensurePc();
      const video = capture.stream.getVideoTracks()[0] || null;
      const audio = capture.stream.getAudioTracks()[0] || null;
      await this.#videoSender.replaceTrack(video);
      await this.#audioSender.replaceTrack(audio);
      if (!this.#negotiated) await this.#negotiate();
      this.#applyBitrate();
      this.#nowStreaming = { id: item.id, kind: item.kind, title: item.title };
      this.#sendControl(streamStarted(this.#nowStreaming));
      this.#emit();
      return pc;
    });
  }

  /** Stop streaming but keep the connection ready for the next item. */
  stop() {
    return this.#run(async () => {
      await this.#detachCapture();
      this.#nowStreaming = null;
      this.#sendControl(streamStopped());
      this.#emit();
    });
  }

  close() {
    this.#closed = true;
    clearTimeout(this.#disconnectTimer);
    this.#capture?.dispose(); this.#capture = null;
    try { this.#channel?.close(); } catch { /* already closed */ }
    try { this.#pc?.close(); } catch { /* already closed */ }
    this.#signaling.dispose();
    this.#connection = 'closed';
    this.#nowStreaming = null;
    this.#emit();
  }

  /* ---------- internals ---------- */

  #run(fn) {
    const next = this.#lock.then(fn, fn);
    this.#lock = next.catch(() => {}); // a failure must not block later operations
    return next;
  }

  #emit() {
    this.#onChange?.({
      connection: this.#connection, ice: this.#ice,
      channelOpen: this.#channel?.readyState === 'open',
      nowStreaming: this.#nowStreaming, error: this.#error
    });
  }

  async #detachCapture() {
    if (this.#capture) {
      await this.#videoSender?.replaceTrack(null).catch(() => {});
      await this.#audioSender?.replaceTrack(null).catch(() => {});
      this.#capture.dispose();
      this.#capture = null;
    }
  }

  #ensurePc() {
    if (this.#pc) return this.#pc;
    const pc = new RTCPeerConnection({ iceServers: this.#iceServers });
    this.#pc = pc;
    this.#localStream = new MediaStream();
    this.#videoSender = pc.addTransceiver('video', { direction: 'sendonly', streams: [this.#localStream] }).sender;
    this.#audioSender = pc.addTransceiver('audio', { direction: 'sendonly', streams: [this.#localStream] }).sender;

    this.#channel = pc.createDataChannel(CONTROL_LABEL, { ordered: true });
    this.#channel.onopen = () => { if (this.#lastControl) this.#channel.send(JSON.stringify(this.#lastControl)); this.#emit(); };
    this.#channel.onclose = () => this.#emit();

    pc.onicecandidate = (event) => {
      this.#signaling.send({ type: 'candidate', candidate: event.candidate ? event.candidate.toJSON() : null })
        .catch(() => { /* lost candidates are recovered by ICE restart */ });
    };
    pc.oniceconnectionstatechange = () => { this.#ice = pc.iceConnectionState; this.#emit(); };
    pc.onconnectionstatechange = () => {
      this.#connection = pc.connectionState;
      clearTimeout(this.#disconnectTimer);
      if (pc.connectionState === 'connected') { this.#restarts = 0; this.#error = ''; }
      if (pc.connectionState === 'disconnected') {
        this.#disconnectTimer = setTimeout(() => this.#restartIce(), DISCONNECT_GRACE_MS);
      }
      if (pc.connectionState === 'failed') this.#restartIce();
      this.#emit();
    };
    return pc;
  }

  async #negotiate({ iceRestart = false } = {}) {
    const pc = this.#pc;
    const offer = await pc.createOffer({ iceRestart });
    await pc.setLocalDescription(offer);
    await this.#signaling.send({ type: 'offer', description: { type: 'offer', sdp: pc.localDescription.sdp } });
    this.#negotiated = true;
  }

  #restartIce() {
    if (this.#closed || !this.#pc || this.#pc.connectionState === 'connected') return;
    if (this.#restarts >= MAX_ICE_RESTARTS) {
      this.#error = 'The connection to the player was lost. Stop and stream again, or re-pair.';
      this.#emit();
      return;
    }
    this.#restarts += 1;
    this.#run(() => this.#negotiate({ iceRestart: true })).catch(() => {});
  }

  async #handleSignal(msg) {
    const pc = this.#pc;
    if (!pc || this.#closed) return;
    try {
      if (msg.type === 'answer' && pc.signalingState === 'have-local-offer') {
        await pc.setRemoteDescription(msg.description);
        for (const c of this.#pendingCandidates.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      } else if (msg.type === 'candidate') {
        if (!pc.remoteDescription) this.#pendingCandidates.push(msg.candidate);
        else await pc.addIceCandidate(msg.candidate).catch(() => {});
      }
    } catch (error) {
      this.#error = 'Could not complete the connection handshake.';
      this.#emit();
    }
  }

  #sendControl(message) {
    this.#lastControl = message;
    if (this.#channel?.readyState === 'open') this.#channel.send(JSON.stringify(message));
  }

  #applyBitrate() {
    const sender = this.#videoSender;
    try {
      const params = sender.getParameters();
      if (!params.encodings?.length) params.encodings = [{}];
      params.encodings[0].maxBitrate = MAX_VIDEO_BITRATE;
      sender.setParameters(params).catch(() => {});
    } catch { /* optional tuning */ }
  }
}
