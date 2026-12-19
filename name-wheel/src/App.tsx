import React, { useEffect, useState } from 'react';
import { WheelStage } from './components/WheelStage';
import { EntryPanel } from './components/EntryPanel';
import { SettingsModal } from './components/SettingsModal';
import { HistoryPanel } from './components/HistoryPanel';
import { FairnessPanel } from './components/FairnessPanel';
import { LiveChatPanel } from './components/LiveChatPanel';
import { TopNav } from './components/TopNav';
import { ToastContainer } from './components/ToastContainer';
import { loadState, setupPersistence } from './store/persistence';
import { useSpinUiStore } from './store/spinUiStore';
import { useSettingsStore } from './store/settingsStore';
import { useEntriesStore } from './store/entriesStore';
import { toast } from './store/toastStore';
import { CONFETTI_MAX_PARTICLES, CONFETTI_DURATION_MS } from './constants';

function ConfettiCanvas() {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const pieces: { x: number; y: number; vx: number; vy: number; color: string; r: number; rot: number; rSpeed: number }[] = [];
    const colors = ['#E63946','#457b9d','#2a9d8f','#e9c46a','#f4a261','#a8dadc','#90be6d'];
    for (let i = 0; i < CONFETTI_MAX_PARTICLES; i++) {
      pieces.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height - canvas.height,
        vx: (Math.random() - 0.5) * 3,
        vy: Math.random() * 3 + 2,
        color: colors[Math.floor(Math.random() * colors.length)]!,
        r: Math.random() * 6 + 4,
        rot: Math.random() * Math.PI * 2,
        rSpeed: (Math.random() - 0.5) * 0.2,
      });
    }
    let animId = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      if (now - startTime >= CONFETTI_DURATION_MS) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const alpha = Math.max(0, 1 - (now - startTime) / CONFETTI_DURATION_MS);
      ctx.globalAlpha = alpha;
      for (const p of pieces) {
        p.x += p.vx; p.y += p.vy; p.rot += p.rSpeed;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 1.5);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      animId = requestAnimationFrame(tick);
    };
    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, []);
  return <canvas ref={canvasRef} style={{ position: 'fixed', top: 0, left: 0, pointerEvents: 'none', zIndex: 1999 }} />;
}

function WinnerModal({ onRemove }: { onRemove: (id: string) => void }) {
  const { phase, result, clearResult } = useSpinUiStore();
  const confetti = useSettingsStore(s => s.settings.confetti);
  const motion = useSettingsStore(s => s.settings.motion);
  const reducedMotion = motion === 'reduce' || (motion === 'system' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const showConfetti = phase === 'finished' && confetti && !reducedMotion;

  

  if (phase !== 'finished' || !result) return null;

  return (
    <div className="modal-backdrop" style={{ zIndex: 2000 }}>
      {showConfetti && <ConfettiCanvas />}
      <div className="modal-content winner-modal">
        <div style={{ color: 'var(--color-text-dim)', fontSize: '0.95rem', fontWeight: 600 }}>
          We have a winner!
        </div>
        <div data-testid="winner-display" className="winner-name">
          {result.winner.name}
        </div>
        <div className="tabular" style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)', marginBottom: '1.75rem' }}>
          Spin #{result.spinNumber}
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            className="btn-primary"
            onClick={() => {
              clearResult();
              setTimeout(() => window.dispatchEvent(new CustomEvent('namewheel:spin-again')), 0);
            }}
            style={{ fontSize: '0.95rem', padding: '0.65rem 1.5rem' }}
          >
            Spin again
          </button>
          <button className="btn-secondary" onClick={clearResult} style={{ fontSize: '0.95rem', padding: '0.65rem 1.35rem' }}>
            Close
          </button>
          <button className="btn-danger" onClick={() => {
            onRemove(result.winner.id);
            clearResult();
          }} style={{ fontSize: '0.95rem', padding: '0.65rem 1.35rem' }}>
            Remove
          </button>
        </div>
      </div>
      <ToastContainer />
    </div>
  );
}

export function App() {
  const [activeTab, setActiveTab] = useState<'entries' | 'results' | 'live'>('entries');
  const [showSettings, setShowSettings] = useState(false);
  const [showFairness, setShowFairness] = useState(false);
  
  const theme = useSettingsStore(s => s.settings.theme);
  const pageTitle = useSettingsStore(s => s.settings.pageTitle);

  useEffect(() => {
    loadState();
    const unsubPersistence = setupPersistence();
    return () => unsubPersistence();
  }, []);

  useEffect(() => {
    const applyTheme = (t: string) => {
      if (t === 'system') {
        const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
      } else {
        document.documentElement.setAttribute('data-theme', t);
      }
    };
    
    applyTheme(theme);
    
    if (theme === 'system') {
      const matcher = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => applyTheme('system');
      matcher.addEventListener('change', listener);
      return () => matcher.removeEventListener('change', listener);
    }
  }, [theme]);

  useEffect(() => {
    document.title = pageTitle ? `${pageTitle} - Name Wheel` : 'Name Wheel';
  }, [pageTitle]);

  const clearResult = useSpinUiStore(s => s.clearResult);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearResult();
        setShowSettings(false);
        setShowFairness(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [clearResult]);

  return (
    <div className="app-container">
      <TopNav 
        onOpenSettings={() => setShowSettings(true)} 
        onOpenFairness={() => setShowFairness(true)} 
      />

      <div className="main-content">
        {/* Left pane: Wheel Stage */}
        <div style={{ flex: 2, position: 'relative', display: 'flex', flexDirection: 'column' }}>
          <WheelStage />
          <WinnerModal onRemove={(id) => {
            const entry = useEntriesStore.getState().entries.find((e) => e.id === id);
            useEntriesStore.getState().remove(id);
            if (entry) {
              toast.info(`Removed "${entry.name}"`, {
                onUndo: () => useEntriesStore.getState().undo(),
              });
            }
          }} />
        </div>
        
        {/* Right pane: Sidebar (Entries/Results) */}
        <div className="sidebar">
          <div className="tabs">
            <button 
              className={`tab ${activeTab === 'entries' ? 'active' : ''}`}
              onClick={() => setActiveTab('entries')}
            >
              Entries
            </button>
            <button 
              className={`tab ${activeTab === 'results' ? 'active' : ''}`}
              onClick={() => setActiveTab('results')}
            >
              Results
            </button>
            <button
              className={`tab ${activeTab === 'live' ? 'active' : ''}`}
              onClick={() => setActiveTab('live')}
            >
              Live Chat
            </button>
          </div>
          
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <div style={{ height: '100%', display: activeTab === 'entries' ? 'block' : 'none' }}>
              <EntryPanel onOpenSettings={() => setShowSettings(true)} />
            </div>
            <div style={{ height: '100%', display: activeTab === 'results' ? 'block' : 'none' }}>
              <HistoryPanel />
            </div>
            <div style={{ height: '100%', display: activeTab === 'live' ? 'block' : 'none' }}>
              <LiveChatPanel />
            </div>
          </div>
        </div>
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      
      {showFairness && (
        <div className="modal-backdrop" onClick={() => setShowFairness(false)}>
          <div className="modal-content" style={{ width: '90%', maxWidth: '800px', height: '80vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 style={{ margin: 0 }}>Fairness & Validation</h2>
              <button className="icon-btn" onClick={() => setShowFairness(false)}>✕</button>
            </div>
            <div style={{ flex: 1, overflow: 'hidden', padding: '1rem' }}>
              <FairnessPanel />
            </div>
          </div>
        </div>
      )}
      <ToastContainer />
    </div>
  );
}

export default App;
