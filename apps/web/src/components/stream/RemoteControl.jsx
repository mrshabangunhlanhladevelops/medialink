import { useEffect, useRef, useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import TransportBar from './TransportBar.jsx';

/** Controller-side remote: transport (acts on the local source) + volume/mute (sent to the player). */
export default function RemoteControl({ mediaId, getSource, playerStatus, onPlay, onPause, onSeek, onNext, onPrevious, onVolume, onMute }) {
  const [source, setSource] = useState(getSource);
  const [volumeDraft, setVolumeDraft] = useState(null);
  const timer = useRef(null);

  // Poll the local media element; only this component re-renders (twice a second).
  useEffect(() => {
    const id = setInterval(() => setSource(getSource()), 500);
    setSource(getSource());
    return () => clearInterval(id);
  }, [getSource, mediaId]); // mediaId: refresh immediately when the item changes

  const volume = volumeDraft ?? playerStatus?.volume ?? 1;
  const muted = playerStatus?.muted ?? false;
  const Icon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  function changeVolume(v) {
    setVolumeDraft(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => { await onVolume(v); setVolumeDraft(null); }, 120); // debounce slider drags
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="remote" role="group" aria-label="Remote control">
      <TransportBar source={source} onPlay={onPlay} onPause={onPause} onSeek={onSeek} onNext={onNext} onPrevious={onPrevious} />
      <div className="remote-volume">
        <button type="button" onClick={() => onMute(!muted)} aria-label={muted ? 'Unmute player' : 'Mute player'} aria-pressed={muted}><Icon size={18} /></button>
        <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label="Player volume" onChange={(e) => changeVolume(Number(e.target.value))} />
        <span>{playerStatus ? `${Math.round((muted ? 0 : volume) * 100)}%` : '—'}</span>
      </div>
    </div>
  );
}
