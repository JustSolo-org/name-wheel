import { useEffect, useMemo, useRef } from 'react';
import { useSpin } from '../hooks/useSpin';
import { useSettingsStore } from '../store/settingsStore';
import { useSpinUiStore } from '../store/spinUiStore';
import { usePoolStore } from '../store/poolStore';
import { useEntriesStore } from '../store/entriesStore';
import { audioEngine } from '../engine/audio';
import { WHEEL_MIN_SIZE, WHEEL_MAX_SIZE } from '../constants';

export function WheelStage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null) as React.RefObject<HTMLCanvasElement>;
  const pointerRef = useRef<HTMLDivElement>(null);
  const liveLabelRef = useRef<HTMLDivElement>(null);

  const { engine, cryptoAvailable, spin, skip, cancel } = useSpin(
    canvasRef as unknown as React.RefObject<HTMLCanvasElement>,
    pointerRef as unknown as React.RefObject<HTMLElement>,
    liveLabelRef as unknown as React.RefObject<HTMLElement>
  );
  const pointerSide = useSettingsStore((s) => s.settings.pointerSide);
  const afterSpin = useSettingsStore((s) => s.settings.afterSpin);
  const centerImage = useSettingsStore((s) => s.settings.centerImage);
  const centerImageSize = useSettingsStore((s) => s.settings.centerImageSize);
  const entries = useEntriesStore((s) => s.entries);
  const usedIds = usePoolStore((s) => s.usedIds);
  const spinPhase = useSpinUiStore((s) => s.phase);
  const usedCount = usedIds.length;
  const resetPool = usePoolStore((s) => s.resetPool);

  const activeCount = useMemo(() => {
    const usedSet = afterSpin === 'no-repeat' ? new Set(usedIds) : null;
    return entries.filter((e) => e.enabled && e.weight > 0 && (!usedSet || !usedSet.has(e.id))).length;
  }, [entries, usedIds, afterSpin]);

  useEffect(() => {
    if (!engine) return;
    engine.on('tick', (e) => {
      audioEngine.playTick(e.speed);
    });
    engine.on('landed', () => {
      audioEngine.playWinner();
    });
  }, [engine]);

  // Keep latest spin/skip/canSpin refs for keyboard shortcut & Spin-again event
  const spinRef = useRef(spin);
  const skipRef = useRef(skip);
  const activeCountRef = useRef(activeCount);
  const phaseRef = useRef(spinPhase);

  useEffect(() => {
    spinRef.current = spin;
    skipRef.current = skip;
    activeCountRef.current = activeCount;
    phaseRef.current = spinPhase;
  }, [spin, skip, activeCount, spinPhase]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || target?.isContentEditable) {
        return;
      }
      if (phaseRef.current === 'spinning') {
        e.preventDefault();
        skipRef.current();
      } else if (phaseRef.current === 'idle' && activeCountRef.current > 0 && cryptoAvailable) {
        e.preventDefault();
        spinRef.current();
      }
    };
    const onSpinAgain = () => {
      if (activeCountRef.current > 0 && cryptoAvailable) {
        spinRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('namewheel:spin-again', onSpinAgain);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('namewheel:spin-again', onSpinAgain);
    };
  }, [cryptoAvailable]);

  // Handle resizing
  useEffect(() => {
    if (!engine || !containerRef.current) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        const available = Math.min(width, height - 48); // leave room for controls below
        const size = Math.max(WHEEL_MIN_SIZE, Math.min(WHEEL_MAX_SIZE, Math.floor(available)));
        engine.resize(size, window.devicePixelRatio || 1);
        if (wrapperRef.current) {
          wrapperRef.current.style.width = `${size}px`;
          wrapperRef.current.style.height = `${size}px`;
        }
      }
    });

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [engine]);

  const hubSize = centerImage ? 88 * ((centerImageSize || 50) / 50) : 88;
  const isSpinning = spinPhase === 'spinning';
  const canSpin = spinPhase === 'idle' && cryptoAvailable && activeCount > 0;

  return (
    <div
      className="wheel-stage-container"
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        position: 'relative',
        overflow: 'visible',
        padding: '16px',
      }}
    >
      {/* Centered square container that perfectly hugs the canvas */}
      <div
        ref={wrapperRef}
        className="wheel-frame"
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          flexShrink: 0,
        }}
      >
        {/* The pointer */}
        <div
          ref={pointerRef}
          style={(() => {
            const base: React.CSSProperties = {
              position: 'absolute',
              zIndex: 10,
              width: 0,
              height: 0,
              filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.5))',
              pointerEvents: 'none',
            };
            switch (pointerSide) {
              case 'top':
                return {
                  ...base,
                  borderLeft: '20px solid transparent',
                  borderRight: '20px solid transparent',
                  borderTop: '40px solid var(--color-accent, #e63946)',
                  top: '-15px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                };
              case 'bottom':
                return {
                  ...base,
                  borderLeft: '20px solid transparent',
                  borderRight: '20px solid transparent',
                  borderBottom: '40px solid var(--color-accent, #e63946)',
                  bottom: '-15px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                };
              case 'right':
                return {
                  ...base,
                  borderTop: '20px solid transparent',
                  borderBottom: '20px solid transparent',
                  borderRight: '40px solid var(--color-accent, #e63946)',
                  right: '-15px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                };
              case 'left':
              default:
                return {
                  ...base,
                  borderTop: '20px solid transparent',
                  borderBottom: '20px solid transparent',
                  borderLeft: '40px solid var(--color-accent, #e63946)',
                  left: '-15px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                };
            }
          })()}
        />

        <canvas
          ref={canvasRef}
          style={{
            transformOrigin: 'center center',
            pointerEvents: 'none',
            willChange: 'transform',
            contain: 'layout paint size',
            backfaceVisibility: 'hidden',
          }}
        />

        {/* The Hub / Spin Button */}
        <button
          type="button"
          className="spin-hub"
          disabled={!canSpin}
          aria-label="Spin the wheel"
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: hubSize,
            height: hubSize,
            borderRadius: '50%',
            backgroundColor: '#ffffff',
            border: 'none',
            padding: 0,
            boxShadow: '0 6px 20px rgba(15, 23, 36, 0.22), 0 0 0 4px rgba(255, 255, 255, 0.85)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            cursor: canSpin ? 'pointer' : 'not-allowed',
            opacity: isSpinning ? 0.82 : 1,
            zIndex: 5,
            overflow: 'hidden',
          }}
          onClick={canSpin ? spin : undefined}
        >
          {centerImage ? (
            <img
              src={centerImage}
              alt="Center Hub"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                pointerEvents: 'none',
              }}
            />
          ) : (
            <span style={{ fontWeight: 800, fontSize: '1.05rem', letterSpacing: '0.06em', color: '#152238' }}>
              {isSpinning ? '...' : 'SPIN'}
            </span>
          )}
        </button>
      </div>

      {/* Controls under the wheel */}
      <div
        style={{
          marginTop: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          zIndex: 15,
          minHeight: '36px',
        }}
      >
        <div
          ref={liveLabelRef}
          className="live-label-pill"
          style={{
            padding: '4px 14px',
            borderRadius: '999px',
            fontSize: '13.5px',
            width: '200px',
            height: '30px',
            lineHeight: '20px',
            textAlign: 'center',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            contain: 'strict',
          }}
        />
        {isSpinning && (
          <>
            <button className="btn-secondary" onClick={skip} style={{ padding: '4px 12px', fontSize: '0.85rem' }}>
              Skip
            </button>
            <button className="btn-danger" onClick={cancel} style={{ padding: '4px 12px', fontSize: '0.85rem' }}>
              Cancel
            </button>
          </>
        )}
        {afterSpin === 'no-repeat' && usedCount > 0 && !isSpinning && (
          <button
            className="btn-secondary"
            onClick={resetPool}
            style={{ padding: '4px 12px', fontSize: '0.85rem' }}
          >
            Reset Pool ({usedCount} picked)
          </button>
        )}
      </div>

      <button
        style={{
          position: 'absolute',
          bottom: '16px',
          right: '16px',
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: '4px',
          padding: '8px',
          cursor: 'pointer',
          zIndex: 20,
          boxShadow: 'var(--shadow-sm)',
        }}
        onClick={() => {
          if (!document.fullscreenElement) {
            containerRef.current?.requestFullscreen().catch(() => {});
          } else {
            document.exitFullscreen().catch(() => {});
          }
        }}
        title="Toggle Fullscreen"
        aria-label="Toggle Fullscreen"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--color-text)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path>
        </svg>
      </button>
    </div>
  );
}
