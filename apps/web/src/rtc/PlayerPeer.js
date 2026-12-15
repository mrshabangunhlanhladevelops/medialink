import { CONTROL_LABEL } from './protocol.js';
import { ControlChannel } from './ControlChannel.js';

/** Player side: always the answerer. Receives tracks and the control channel from the controller. */
export class PlayerPeer {
  #signaling; #pc; #onChange; #onStream; #onMeta; #control = null;
  #pendingCandidates = []; #closed = false; #fallbackStream = null;
  #connection = 'new'; #ice = 'new'; #error = '';

  constructor({ signaling, iceServers, onChange, onStream, onMeta, onCommand, onSourceStatus }) {
    this.#signaling = signaling;
    this.#onChange = onChange;
    this.#onStream = onStream;
    this.#onMeta = onMeta;

    const pc = new RTCPeerConnection({ iceServers });
    this.#pc = pc;
    pc.ontrack = (event) => {
      let stream = event.streams[0];
      if (!stream) { this.#fallbackStream ||= new MediaStream(); this.#fallbackStream.addTrack(event.track); stream = this.#fallbackStream; }
      this.#onStream(stream);
    };
    pc.ondatachannel = (event) => {
      if (event.channel.label !== CONTROL_LABEL) { event.channel.close(); return; } // ignore unknown channels
      this.#control?.close();
      this.#control = new ControlChannel(event.channel, {
        onCommand: (msg) => onCommand?.(msg) ?? { ok: false, error: 'UNSUPPORTED' },
        onStatus: (payload) => onSourceStatus?.(payload),
        onMeta: (msg) => this.#onMeta(msg)
      }, { prefix: 'p' });
    };
    pc.onicecandidate = (event) => {
      this.#signaling.send({ type: 'candidate', candidate: event.candidate ? event.candidate.toJSON() : null }).catch(() => {});
    };
    pc.oniceconnectionstatechange = () => { this.#ice = pc.iceConnectionState; this.#emit(); };
    pc.onconnectionstatechange = () => { this.#connection = pc.connectionState; this.#emit(); };

    signaling.subscribe((msg) => this.#handleSignal(msg));
  }

  get pc() { return this.#pc; }

  send(message) { return this.#control ? this.#control.send(message) : false; }
  /** Ask the controller (which owns the media) to do something; resolves { ok, error? }. */
  request(type, payload) { return this.#control ? this.#control.request(type, payload) : Promise.resolve({ ok: false, error: 'NOT_CONNECTED' }); }

  close() {
    this.#control?.close();
    this.#closed = true;
    try { this.#pc.close(); } catch { /* already closed */ }
    this.#signaling.dispose();
    this.#connection = 'closed';
    this.#emit();
  }

  #emit() { this.#onChange?.({ connection: this.#connection, ice: this.#ice, error: this.#error }); }

  async #handleSignal(msg) {
    const pc = this.#pc;
    if (this.#closed) return;
    try {
      if (msg.type === 'offer') {
        await pc.setRemoteDescription(msg.description);
        for (const c of this.#pendingCandidates.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await this.#signaling.send({ type: 'answer', description: { type: 'answer', sdp: pc.localDescription.sdp } });
        this.#error = '';
      } else if (msg.type === 'candidate') {
        if (!pc.remoteDescription) this.#pendingCandidates.push(msg.candidate);
        else await pc.addIceCandidate(msg.candidate).catch(() => {});
      }
    } catch {
      this.#error = 'Could not complete the connection handshake.';
    }
    this.#emit();
  }
}
