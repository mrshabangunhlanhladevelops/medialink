import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Music, Volume1, Volume2, VolumeX } from 'lucide-react';
import { usePlayerReceiver } from '../../hooks/usePlayerReceiver.js';
import { describeRoute } from '../../rtc/quality.js';
import { status } from '../../rtc/protocol.js';
import TransportBar from '../stream/TransportBar.jsx';

export default function PlayerStage({ socket, paired }) {
  const stageRef = useRef(null);
  const videoRef = useRef(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [buffering, setBuffering] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [, setTick] = useState(0);

  // Output commands from the controller (it owns the media; this device owns the speakers).
  const handleCommand = useCallback(async (msg) => {
    const video = videoRef.current;
    switch (msg.type) {
      case 'SET_VOLUME': video.volume = msg.payload.volume; setVolume(msg.payload.volume); return { ok: true };
      case 'MUTE': video.muted = msg.payload.muted; setMuted(msg.payload.muted); return { ok: true };
      case 'GET_STATUS': reportRef.current?.(); return { ok: true };
      default: return { ok: false, error: 'WRONG_TARGET' };
    }
  }, []);

  const { snapshot, stream, meta, stats, sourceStatus, send, request } = usePlayerReceiver({ socket, paired, onCommand: handleCommand });

  const reportRef = useRef(null);
  reportRef.current = () => send(status('player', { volume, muted, buffering, connection: snapshot.connection, ...(meta ? { mediaId: meta.mediaId } : {}) }));
  useEffect(() => { reportRef.current(); }, [volume, muted, buffering, snapshot.connection]);
  useEffect(() => { const id = setInterval(() => reportRef.current(), 1000); return () => clearInterval(id); }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) video.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true)); // autoplay may need a tap
  }, [stream]);

  useEffect(() => {
    const video = videoRef.current;
    const on = () => setBuffering(true), off = () => setBuffering(false);
    video.addEventListener('waiting', on); video.addEventListener('playing', off); video.addEventListener('canplay', off);
    return () => { video.removeEventListener('waiting', on); video.removeEventListener('playing', off); video.removeEventListener('canplay', off); };
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Smooth the progress bar between the controller's once-a-second status messages.
  useEffect(() => {
    if (sourceStatus?.state !== 'playing') return undefined;
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [sourceStatus]);

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else stageRef.current?.requestFullscreen?.().catch(() => {});
  }

  function tapToPlay() {
    const video = videoRef.current;
    video.muted = false; setMuted(false);
    video.play().then(() => setNeedsTap(false)).catch(() => { video.muted = true; setMuted(true); video.play().then(() => setNeedsTap(false)).catch(() => {}); });
  }

  function setLocalVolume(v) { const video = videoRef.current; video.volume = v; setVolume(v); if (v > 0 && video.muted) { video.muted = false; setMuted(false); } }
  function toggleMute() { const video = videoRef.current; video.muted = !video.muted; setMuted(video.muted); }

  const streaming = Boolean(meta);
  const connLabel = snapshot.connection === 'connected' ? 'Connected' : snapshot.connection === 'disconnected' ? 'Reconnecting…' : snapshot.connection === 'failed' ? 'Connection failed' : 'Waiting for controller…';
  const display = sourceStatus && {
    ...sourceStatus,
    buffering: sourceStatus.buffering || (buffering && sourceStatus.state === 'playing'),
    position: sourceStatus.state === 'playing' && sourceStatus.position != null
      ? Math.min(sourceStatus.duration ?? Infinity, sourceStatus.position + (performance.now() - sourceStatus.receivedAt) / 1000)
      : sourceStatus.position
  };
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const ask = (type, payload) => () => request(type, payload);

  return (
    <div className={`player-stage ${fullscreen ? 'fs' : ''}`} ref={stageRef} data-testid="player-stage">
      <video ref={videoRef} className={streaming && meta.kind !== 'audio' ? 'visible' : ''} playsInline autoPlay data-testid="player-video" />
      {streaming && meta.kind === 'audio' && <div className="player-audio"><div className="audio-art"><Music size={44} /></div></div>}
      {!streaming && (
        <div className="player-idle">
          <b>{connLabel}</b>
          <small>Choose something to stream from your controller.</small>
        </div>
      )}
      {needsTap && streaming && <button type="button" className="tap-to-play" onClick={tapToPlay}>Tap to start playback</button>}
      {display?.state === 'paused' && streaming && meta.kind !== 'image' && <div className="player-paused" aria-label="Paused">Paused</div>}

      <div className="player-hud">
        <div className="player-info">
          {streaming && <b>{meta.title}</b>}
          <small>
            {connLabel}
            {stats?.candidateType ? ` · ${describeRoute(stats.candidateType)}` : ''}
            {stats?.width ? ` · ${stats.width}×${stats.height}` : ''}
            {stats?.fps ? ` · ${stats.fps} fps` : ''}
            {stats?.quality && stats.quality !== 'unknown' ? ` · ${stats.quality}` : ''}
          </small>
          {streaming && display && (
            <TransportBar source={display} onPlay={ask('PLAY')} onPause={ask('PAUSE')} onSeek={(position) => request('SEEK', { position })} onNext={ask('NEXT')} onPrevious={ask('PREVIOUS')} />
          )}
        </div>
        <div className="player-tools">
          <button type="button" className="icon-ghost" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}><VolumeIcon size={18} /></button>
          <input type="range" className="player-volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label="Volume" onChange={(e) => setLocalVolume(Number(e.target.value))} />
          <button type="button" className="icon-ghost" onClick={toggleFullscreen} aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>{fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
        </div>
      </div>
    </div>
  );
}
