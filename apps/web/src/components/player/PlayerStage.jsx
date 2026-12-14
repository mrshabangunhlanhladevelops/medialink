import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Music, Volume2, VolumeX } from 'lucide-react';
import { usePlayerReceiver } from '../../hooks/usePlayerReceiver.js';
import { describeRoute } from '../../rtc/quality.js';

export default function PlayerStage({ socket, paired }) {
  const { snapshot, stream, meta, stats } = usePlayerReceiver({ socket, paired });
  const stageRef = useRef(null);
  const videoRef = useRef(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) video.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true)); // autoplay may need a tap
  }, [stream]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else stageRef.current?.requestFullscreen?.().catch(() => {});
  }

  function tapToPlay() {
    const video = videoRef.current;
    video.muted = false; setMuted(false);
    video.play().then(() => setNeedsTap(false)).catch(() => { video.muted = true; setMuted(true); video.play().then(() => setNeedsTap(false)).catch(() => {}); });
  }

  const streaming = Boolean(meta);
  const connLabel = snapshot.connection === 'connected' ? 'Connected' : snapshot.connection === 'disconnected' ? 'Reconnecting…' : snapshot.connection === 'failed' ? 'Connection failed' : 'Waiting for controller…';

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
        </div>
        <div className="player-tools">
          <button type="button" className="icon-ghost" onClick={() => { const v = videoRef.current; v.muted = !v.muted; setMuted(v.muted); }} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
          <button type="button" className="icon-ghost" onClick={toggleFullscreen} aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>{fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}</button>
        </div>
      </div>
    </div>
  );
}
