# MediaLink — Phase 4: remote control

MediaLink is a local-media device pairing and streaming project. Milestone 1 delivered pairing (React/Vite + Express/Socket.IO, six-digit codes). Milestone 2 added the **local media library**. Milestone 3 added **WebRTC streaming**. Milestone 4 (this build) adds **remote control**: play, pause, seek, volume, mute, next/previous and live status sync over a WebRTC DataChannel, from either device.

## Requirements
- Node.js 18.18+ (Node 20 LTS recommended)
- npm 9+

## Install and run

```bash
npm install
npm run dev      # server (3001) + web (5173)
npm test         # server + web unit tests
npm run build    # production build of the web app
```

Open http://localhost:5173 in two browser tabs or two devices. The signalling server listens on port 3001.

## Testing on two devices on the same Wi-Fi

1. Find the LAN IP address of the computer running MediaLink.
2. On the second device, open `http://YOUR-LAN-IP:5173`.
3. The web app now finds the server automatically: same host as the page on port 3001 (so `http://YOUR-LAN-IP:5173` talks to `http://YOUR-LAN-IP:3001`), and in GitHub Codespaces it maps `…-5173.app.github.dev` to `…-3001.app.github.dev`. Only if you need something different, create `apps/web/.env` with:

```env
VITE_SIGNALING_URL=http://YOUR-LAN-IP:3001
```

4. Restart `npm run dev`, choose Player on one device and Controller on the other, then pair with the six-digit code.
5. Ensure your computer firewall allows inbound connections to ports 5173 and 3001 on your private network.

For a LAN test, the development server and Socket.IO server must both be reachable from the other device. Use trusted private Wi-Fi only; this development build has no production authentication or rate limiting.

## Health check

Open http://localhost:3001/health. Expected response:

```json
{"status":"ok","service":"medialink-signaling"}
```

## Using the media library (Controller mode)

1. Choose **Controller**. The **Library** tab works immediately; pairing is on the **Connect** tab (after pairing the app switches to Library).
2. **Add media** → pick videos, audio and images from the device. Files are *not* uploaded anywhere; the browser only holds a reference.
3. Browse by **All / Videos / Audio / Images**, search by name, sort (recently added, name, largest, longest, newest file).
4. Tap a card to **preview** it on this device (verifies it plays before it is ever streamed). Tap the checkbox to multi-select; use **Add to queue** (card button or selection bar).
5. The **Queue** panel is the playlist: reorder, remove, shuffle, clear. In the preview, previous/next walk the queue and finished items auto-advance.
6. Items the browser cannot decode (e.g. some MKV/HEVC files) are flagged **Needs conversion** instead of failing silently.

Library, selection and queue live in memory for the session: after a page reload the files must be added again (browsers cannot re-open a `File` without user action). Persistent access arrives with the Android adapter.

### Termux / LAN notes
- `localhost` means "this device". From a second device use the host's LAN address, e.g. `http://192.168.1.20:5173`.
- Over plain `http://<LAN-IP>` the browser is **not** a secure context, so `showOpenFilePicker`, `crypto.randomUUID` and the clipboard API are unavailable. MediaLink handles this: it falls back to a standard file input and its own id generator. (Copy-code may still say clipboard is unavailable; type the code instead.)
- On Android Chrome the file chooser may offer "Photos and videos" / "Browse" / "Audio"; choose Browse to reach all files.

## Streaming (Phase 3)

1. Player: choose **Player** and show the six-digit code. Controller: choose **Controller**, pair on the **Connect** tab.
2. Controller → **Library** → add media, then tap the cast icon on a card, **Play on player** in the preview, or **Stream queue**.
3. The Player shows the video/audio/image full-width with fullscreen and mute buttons. Items finish → the next queue item starts automatically; images stay until you stop or pick another item.
4. The status bar on the Controller shows connection state, route (local network / STUN / TURN relay), round-trip time, bitrate, resolution and a good/fair/poor rating. The Player HUD shows the same information.

How it works: the signalling server only relays SDP offers/answers and ICE candidates between the two paired sockets (validated, size-limited, rate-limited, never logged). Media flows device-to-device over an encrypted RTCPeerConnection. The Controller plays the file in a hidden, muted element and captures it with `captureStream()` (images are captured from a canvas). One connection with persistent video+audio senders is reused for every item via `replaceTrack`, so switching items does not renegotiate. A `control` DataChannel carries "what is playing" metadata; the full command protocol arrives in Phase 4.

### ICE / TURN configuration (server environment variables)

| Variable | Meaning |
|---|---|
| `STUN_URLS` | Comma list. Default `stun:stun.l.google.com:19302`. Empty string disables STUN (pure LAN). |
| `TURN_URLS` | e.g. `turn:turn.example.com:3478,turns:turn.example.com:5349` |
| `TURN_SECRET` | Shared secret for coturn `use-auth-secret`. The server issues short-lived credentials per paired session; the secret never leaves the server. |
| `TURN_USERNAME` / `TURN_CREDENTIAL` | Static credentials (only used if `TURN_SECRET` is unset). |
| `TURN_TTL_SECONDS` | Credential lifetime, default 3600. |

Only paired sockets can request ICE configuration. On the same Wi-Fi no STUN/TURN is needed; TURN is for devices on different networks. Example: `STUN_URLS="" npm run dev` for a pure-LAN run.

### Known limits of this milestone
- The Controller streams by capturing a playing element, so the file plays in real time on the Controller and the **Controller browser must support `captureStream()`** (Chrome/Edge/Android Chrome and Firefox do; Safari does not). Unsupported browsers get a clear error. The Android app will use a native capture/stream path (Phase 5).
- The Controller cannot pause/seek/change volume remotely yet (Phase 4).
- Video resolution starts low and ramps up as WebRTC measures the link.
- Reconnection: ICE restart is attempted automatically (up to 3 times) on `disconnected`/`failed`, but it is not yet tested. If the signalling socket drops, sessions end and devices must pair again.
- `http://<LAN-IP>` pages are not secure contexts; WebRTC still works there in Chrome, but production should use HTTPS/WSS.

## Remote control (Phase 4)

While something is streaming, the Controller shows a **remote panel** (previous / play-pause / next, seek bar, player volume and mute). The Player's HUD has the same transport (so a Player-side remote or TV can drive playback), plus its own volume, mute and fullscreen. Images show only previous/next.

**Who executes what.** The Controller owns the media file and its clock; the Player owns the speakers.

| Route | Commands | Executed by |
|---|---|---|
| source | `PLAY` `PAUSE` `STOP` `SEEK` `NEXT` `PREVIOUS` | Controller (pausing pauses the file being captured, so the picture freezes and audio stops at the Player) |
| output | `SET_VOLUME` `MUTE` | Player |
| query | `GET_STATUS` | whoever receives it answers with a `STATUS` |

Either device may send any command. A device that receives a command for the other route replies `ACK {ok:false, error:"WRONG_TARGET"}`.

**Messages** (JSON on the `control` DataChannel, defined in `rtc/protocol.js`):
```json
{ "type": "SEEK", "payload": { "position": 42.5 }, "id": "c7" }
{ "type": "ACK", "id": "c7", "payload": { "ok": true } }
{ "type": "STATUS", "payload": { "role": "player", "volume": 0.3, "muted": false, "buffering": false, "connection": "connected", "mediaId": "media-…" } }
{ "type": "STATUS", "payload": { "role": "controller", "state": "playing", "mediaId": "media-…", "kind": "video", "position": 12.3, "duration": 90 } }
```
Every incoming message is validated (types, ranges, size ≤ 4 KB); invalid commands are answered `INVALID_PAYLOAD` and never executed, and a flood above 60 messages/second is dropped. Status is pushed every second and immediately after a change; the volume shown on the Controller is what the Player *reports*, not what was requested.

`NEXT` moves along the queue (starts the first item if idle, reports `END_OF_QUEUE` at the end). `PREVIOUS` restarts the current item if more than 3 s in, otherwise goes back (`media/playbackNav.js`).

### Known limits (Phase 4)
- Pause/seek act on the Controller's copy of the file; there is no buffer on the Player, so after a seek the picture resumes after a short re-sync.
- Image slideshows (timed auto-advance) are Phase 6.
- Volume is the Player's `<video>` volume; the device's own system volume still applies on top.

## Architecture (web)

```
apps/web/src
├── App.jsx                       pairing flow + Controller tabs (unchanged logic)
├── library.css                   library styles
├── hooks/useMediaLibrary.js      library business logic
├── hooks/useControllerStreaming.js  owns ControllerPeer, stats, teardown
├── hooks/usePlayerReceiver.js    owns PlayerPeer, remote stream + metadata
├── rtc/                          WebRTC layer (no React)
│   ├── signaling.js              socket wrapper with early-message buffering
│   ├── ControllerPeer.js         offerer; persistent senders; ICE restart
│   ├── PlayerPeer.js             answerer; receives tracks + control channel
│   ├── capture.js                MediaItem -> MediaStream (element/canvas capture)
│   ├── protocol.js               command/status/ACK protocol + validation
│   ├── ControlChannel.js         DataChannel wrapper: ACK correlation, timeouts, flood limit
│   ├── stats.js / quality.js     getStats polling, quality classification
├── media/                        platform-neutral media layer (no React imports)
│   ├── mediaTypes.js             classification, formatting, id generation
│   ├── mediaItem.js              MediaItem shape + public descriptor (no File/path leaks)
│   ├── libraryReducer.js         library / selection / queue state + selectors
│   ├── metadata.js               duration, dimensions, thumbnails, decode check
│   ├── taskQueue.js              concurrency limiter (2 probes at once, phone-friendly)
│   ├── adapters/
│   │   ├── browserFileAdapter.js web implementation of the platform contract
│   │   └── index.js              adapter registry
│   └── *.test.js                 node:test unit tests
├── components/library/           MediaLibrary, LibraryToolbar, MediaCard, QueuePanel, PreviewModal
├── components/stream/               StreamBar, RemoteControl, TransportBar (shared by both devices)
└── components/player/PlayerStage.jsx player rendering, fullscreen, HUD

server/src: index.js (pairing + relay handlers), rtc.js (signal validation, ICE/TURN config, rate limiter)
```

**Platform adapter contract** (see `browserFileAdapter.js`): `canHandle(item)`, `pickFiles()`, `getPlayableUrl(item)`, `release(item)`, `releaseAll()`. A `MediaItem.source` is `{type:'browser-file', file}` on the web; the React Native adapter will provide `{type:'android-uri', uri}` and register itself in `adapters/index.js`. UI, queue and the future command protocol only use `MediaItem` and `toPublicDescriptor()`, which never exposes file paths or the `File` object.

## Testing status
- `npm test`: server 8 tests and web 30 tests (media logic, quality classification, protocol validation of every command, ControlChannel ACK/timeout/flood behaviour, queue navigation, signalling URL) — passing. `npm run build`: passing.
- Automated two-browser runs (headless Chromium, real WebRTC over loopback, `STUN_URLS=""`):
  - Phase 4 (25 checks): pause freezes the Player's picture (mean pixel change 0.01 vs 15.04 while playing) and shows a Paused badge; play resumes; seek from either device lands on the requested second; volume and mute are applied on the Player and the Controller shows the Player-reported values; pause/play/seek/next sent *from the Player* drive the Controller; next/previous along the queue with a clear message at the end; images hide seek/play; stop clears the remote panel; no console errors.
  - Phase 3 streaming run repeated after the changes — still passing.
- **Not yet tested:** two real devices on Wi-Fi, TURN relay, ICE restart after a network drop, Safari/Firefox, HEVC/MKV, long files, Android background behaviour.

## Current scope
- [x] React/Vite foundation
- [x] Express + Socket.IO signalling server
- [x] Player session creation and expiring six-digit pairing code
- [x] Controller joins player session
- [x] Pairing and disconnect status
- [x] Local media library (browse, categories, metadata, thumbnails, search/filter/sort, multi-select, queue, preview)
- [ ] Saved/named playlists (needs persistent file access — Android adapter / File System Access handles)
- [x] WebRTC negotiation, ICE exchange, STUN/TURN config, media transport, player rendering
- [x] Remote playback command channel (commands, status sync, seek, volume, queue navigation)
- [ ] React Native Android client  ← next (Phase 5)

## Notes
Sessions are held in server memory and are lost when the server restarts. Pairing codes expire after five minutes. This is a development foundation, not a hardened public deployment.

## GitHub Codespaces
Run `npm install && npm run dev`. In the **Ports** tab set port **3001 to Public** (right-click → Port Visibility → Public) and open the forwarded 5173 URL on both devices. A private port makes the browser's cross-origin call to 3001 fail the GitHub sign-in check, which shows as "Server unavailable". Both devices then talk through the Codespace, so WebRTC runs across the internet: STUN is enough on most networks, TURN may be needed on strict ones.
