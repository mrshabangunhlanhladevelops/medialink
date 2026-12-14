import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  ArrowLeftRight, Cast, Check, CircleHelp, Clapperboard, Copy, MonitorPlay,
  Library, Link2, Radio, ShieldCheck, Smartphone, Tv, Wifi, WifiOff
} from 'lucide-react';
import MediaLibrary from './components/library/MediaLibrary.jsx';
import PlayerStage from './components/player/PlayerStage.jsx';
import { resolveSignalingUrl } from './config/signalingUrl.js';

const SERVER_URL = resolveSignalingUrl(import.meta.env, window.location);

export default function App() {
  const socketRef = useRef(null);
  const [socket, setSocket] = useState(null);
  const [mode, setMode] = useState('home');
  const [status, setStatus] = useState('connecting');
  const [code, setCode] = useState('');
  const [enteredCode, setEnteredCode] = useState('');
  const [paired, setPaired] = useState(false);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState('connect'); // controller tabs: connect | library

  useEffect(() => {
    const socket = io(SERVER_URL, { reconnection: true, reconnectionAttempts: 8, timeout: 10000 });
    socketRef.current = socket;
    setSocket(socket);
    socket.on('connect', () => setStatus('connected'));
    socket.on('disconnect', () => {
      setStatus('disconnected');
      setPaired(false);
      setMessage('Connection to the pairing server was lost. Reconnect and pair again.');
    });
    socket.on('connect_error', () => setStatus('disconnected'));
    socket.on('session:paired', () => {
      setPaired(true);
      setTab('library');
      setMessage('Devices paired successfully.');
    });
    socket.on('session:ended', ({ reason } = {}) => {
      setPaired(false);
      if (reason === 'expired') setMessage('The pairing session expired. Create a new code.');
      else if (reason) setMessage('The session has ended.');
      setCode('');
    });
    return () => socket.disconnect();
  }, []);

  const inLibrary = mode === 'controller' && tab === 'library';
  const inPlayerStage = mode === 'player' && paired;
  const statusLabel = useMemo(() => status === 'connected' ? 'Server connected' : status === 'connecting' ? 'Connecting to server' : 'Server unavailable', [status]);

  function startPlayer() {
    setMessage(''); setPaired(false); setMode('player'); setCode('');
    socketRef.current?.emit('player:create', (result) => {
      if (result?.ok) setCode(result.code);
      else setMessage(result?.error || 'Could not create a pairing session.');
    });
  }

  function startController() {
    setMessage(''); setPaired(false); setEnteredCode(''); setTab('connect'); setMode('controller');
  }

  function joinPlayer(event) {
    event.preventDefault();
    setMessage('');
    if (enteredCode.length !== 6) return setMessage('Enter the six-digit code displayed on the player.');
    socketRef.current?.emit('controller:join', { code: enteredCode }, (result) => {
      if (!result?.ok) setMessage(result?.error || 'Could not join that player.');
    });
  }

  function leaveSession() {
    socketRef.current?.emit('session:leave');
    setPaired(false); setCode(''); setEnteredCode(''); setMessage('You have left the session.'); setMode('home');
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { setMessage('Clipboard access is unavailable. You can enter the code manually.'); }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" onClick={(e) => { e.preventDefault(); leaveSession(); }}>
          <span className="brand-mark"><Clapperboard size={21} /></span>
          <span>media<span className="brand-light">link</span></span>
        </a>
        <div className={`server-status ${status}`}><span className="status-dot" />{statusLabel}</div>
      </header>

      {!inLibrary && !inPlayerStage && <section className="hero">
        <div className="eyebrow"><span className="eyebrow-line" /> YOUR MEDIA. YOUR DEVICES.</div>
        <h1>Bring your screens<br /><span>together.</span></h1>
        <p className="hero-copy">Connect two devices and make your local media experience seamless. One device plays, the other takes control.</p>
      </section>}

      {mode === 'home' && (
        <section className="mode-grid" aria-label="Choose device role">
          <button className="mode-card" onClick={startController} disabled={status !== 'connected'}>
            <div className="card-icon controller-icon"><Smartphone size={27} /></div>
            <div className="card-kicker">CONTROL DEVICE</div>
            <h2>Controller</h2>
            <p>Choose media and control playback on another screen.</p>
            <span className="card-action">Set up controller <ArrowLeftRight size={16} /></span>
          </button>
          <button className="mode-card" onClick={startPlayer} disabled={status !== 'connected'}>
            <div className="card-icon player-icon"><Tv size={27} /></div>
            <div className="card-kicker">RECEIVING DEVICE</div>
            <h2>Player</h2>
            <p>Turn this screen into a receiver for your media.</p>
            <span className="card-action">Set up player <MonitorPlay size={16} /></span>
          </button>
        </section>
      )}

      {mode === 'player' && paired && (
        <>
          <PlayerStage socket={socket} paired={paired} />
          <div className="player-bar"><div className="paired-indicator" style={{ margin: 0 }}><Check size={16} /> Controller connected</div><button className="secondary-button" style={{ margin: 0 }} onClick={leaveSession}>End session</button></div>
        </>
      )}

      {mode === 'player' && !paired && (
        <section className="setup-panel">
          <button className="back-button" onClick={leaveSession}><ArrowLeftRight size={15} /> Back</button>
          <div className="setup-icon player-icon"><Tv size={27} /></div>
          <div className="card-kicker">PLAYER MODE</div>
          <h2>{paired ? 'Controller connected' : 'Ready to pair'}</h2>
          <p className="setup-copy">{paired ? 'Your controller has joined this player.' : 'On your controller device, enter this code to connect.'}</p>
          {!paired && code && <div className="pair-code-wrap"><div className="pair-code">{code.slice(0, 3)} <span>{code.slice(3)}</span></div><button className="copy-button" onClick={copyCode}>{copied ? <Check size={17} /> : <Copy size={17} />}{copied ? 'Copied' : 'Copy code'}</button></div>}
          {paired && <div className="paired-indicator"><Check size={18} /> Secure pairing established</div>}
          <div className="expiry-note"><ShieldCheck size={15} /> Pairing codes expire after 5 minutes.</div>
          <button className="secondary-button" onClick={leaveSession}>End session</button>
        </section>
      )}

      {mode === 'controller' && (
        <nav className="controller-tabs" role="tablist" aria-label="Controller sections">
          <button type="button" role="tab" aria-selected={tab === 'library'} className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}><Library size={15} /> Library</button>
          <button type="button" role="tab" aria-selected={tab === 'connect'} className={tab === 'connect' ? 'active' : ''} onClick={() => setTab('connect')}>
            <Link2 size={15} /> {paired ? 'Connected' : 'Connect'}<span className={`tab-dot ${paired ? 'on' : ''}`} />
          </button>
          <button type="button" className="tab-exit" onClick={leaveSession}>Exit</button>
        </nav>
      )}

      {mode === 'controller' && tab === 'connect' && (
        <section className="setup-panel">
          <button className="back-button" onClick={leaveSession}><ArrowLeftRight size={15} /> Back</button>
          <div className="setup-icon controller-icon"><Smartphone size={27} /></div>
          <div className="card-kicker">CONTROLLER MODE</div>
          <h2>{paired ? 'You are connected' : 'Connect to a player'}</h2>
          <p className="setup-copy">{paired ? 'Your devices are paired. Open the Library tab, then choose Stream on any item.' : 'Enter the six-digit pairing code shown on the player device.'}</p>
          {!paired && <form className="join-form" onSubmit={joinPlayer}>
            <label htmlFor="pair-code-input">PAIRING CODE</label>
            <input id="pair-code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000 000" value={enteredCode} onChange={(e) => setEnteredCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            <button className="primary-button" type="submit" disabled={status !== 'connected' || enteredCode.length !== 6}>Connect device <ArrowLeftRight size={17} /></button>
          </form>}
          {paired && <div className="paired-indicator"><Check size={18} /> Secure pairing established</div>}
          <button className="secondary-button" onClick={leaveSession}>{paired ? 'Disconnect' : 'Cancel'}</button>
        </section>
      )}

      {/* Kept mounted (just hidden) so the library, selection and queue survive tab switches. */}
      {mode === 'controller' && <div hidden={tab !== 'library'}><MediaLibrary socket={socket} paired={paired} /></div>}

      {message && <div className={`message ${paired ? 'success-message' : ''}`} role="status">{message}</div>}

      {!inLibrary && !inPlayerStage && <section className="features">
        <div className="feature"><span><Radio size={18} /></span><div><b>Direct connection</b><small>Designed for device-to-device streaming</small></div></div>
        <div className="feature"><span><ShieldCheck size={18} /></span><div><b>Private by design</b><small>Your media stays on your devices</small></div></div>
        <div className="feature"><span><Wifi size={18} /></span><div><b>Local network first</b><small>Start with devices on the same Wi-Fi</small></div></div>
      </section>}
      <footer><span>MEDIALINK</span><span>PHASE 3 · WEBRTC STREAMING · 0.3.0</span></footer>
    </main>
  );
}
