import { MAX_MESSAGE_BYTES, ack, command, parseControlMessage, routeOf } from './protocol.js';

const MAX_PER_SECOND = 60; // incoming messages; protects against a flooding peer

/**
 * Wraps one RTCDataChannel (or any object with send/readyState/onmessage) and implements:
 *   - validated parsing of every incoming message
 *   - request/ACK correlation with timeouts
 *   - automatic ACKs for incoming commands
 *   - incoming flood protection
 */
export class ControlChannel {
  #channel; #handlers; #pending = new Map(); #counter = 0; #prefix;
  #windowStart = 0; #windowCount = 0; #now;

  /** handlers: { onCommand(msg) -> {ok, error?}|Promise, onStatus(payload), onMeta(msg) } */
  constructor(channel, handlers = {}, { prefix = 'c', now = () => Date.now() } = {}) {
    this.#channel = channel;
    this.#handlers = handlers;
    this.#prefix = prefix;
    this.#now = now;
    channel.onmessage = (event) => { this.#receive(event.data); };
  }

  get isOpen() { return this.#channel.readyState === 'open'; }

  /** Fire-and-forget. Returns false when the channel is not open. */
  send(message) {
    if (!this.isOpen) return false;
    const text = JSON.stringify(message);
    if (text.length > MAX_MESSAGE_BYTES) return false;
    this.#channel.send(text);
    return true;
  }

  /** Send a command and wait for its ACK. Resolves { ok, error? } (never rejects). */
  request(type, payload = {}, timeoutMs = 3000) {
    if (!this.isOpen) return Promise.resolve({ ok: false, error: 'NOT_CONNECTED' });
    const id = `${this.#prefix}${++this.#counter}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.#pending.delete(id); resolve({ ok: false, error: 'TIMEOUT' }); }, timeoutMs);
      this.#pending.set(id, (result) => { clearTimeout(timer); resolve(result); });
      if (!this.send(command(type, payload, id))) { clearTimeout(timer); this.#pending.delete(id); resolve({ ok: false, error: 'NOT_CONNECTED' }); }
    });
  }

  close() {
    this.#pending.forEach((done) => done({ ok: false, error: 'CLOSED' }));
    this.#pending.clear();
    this.#channel.onmessage = null;
  }

  #allow() {
    const t = this.#now();
    if (t - this.#windowStart >= 1000) { this.#windowStart = t; this.#windowCount = 0; }
    this.#windowCount += 1;
    return this.#windowCount <= MAX_PER_SECOND;
  }

  async #receive(raw) {
    if (!this.#allow()) return;
    const msg = parseControlMessage(raw);
    if (!msg) return;

    if (msg.type === 'ACK') { const done = this.#pending.get(msg.id); if (done) { this.#pending.delete(msg.id); done(msg.payload); } return; }
    if (msg.type === 'STATUS') { this.#handlers.onStatus?.(msg.payload); return; }
    if (msg.type === 'STREAM_STARTED' || msg.type === 'STREAM_STOPPED') { this.#handlers.onMeta?.(msg); return; }
    if (msg.type === 'INVALID_COMMAND') { if (msg.id) this.send(ack(msg.id, false, 'INVALID_PAYLOAD')); return; }

    if (routeOf(msg.type)) {
      let result;
      try { result = (await this.#handlers.onCommand?.(msg)) ?? { ok: false, error: 'UNSUPPORTED' }; }
      catch { result = { ok: false, error: 'FAILED' }; }
      if (msg.id) this.send(ack(msg.id, result.ok, result.error));
    }
  }
}
