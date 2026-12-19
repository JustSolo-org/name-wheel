/**
 * audio.ts — Web Audio API synthesized sounds.
 *
 * See AUDIO §12.
 */

import { TICK_RATE_LIMIT_MS } from '../constants';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.8;
  private tickEnabled = true;
  private winnerEnabled = true;
  private lastTickMs = 0;

  private init() {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore audio init failures (e.g. headless / restricted autoplay environments)
    }
  }

  setConfig(enabled: boolean, volume: number, tickEnabled = true, winnerEnabled = true) {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
    this.tickEnabled = tickEnabled;
    this.winnerEnabled = winnerEnabled;
  }

  /** Pre-warm / resume AudioContext inside a user gesture so frame 1 never stalls. */
  unlock() {
    if (!this.enabled || this.volume <= 0) return;
    this.init();
  }

  playTick(speed: number) {
    if (!this.enabled || !this.tickEnabled || this.volume <= 0) return;

    const nowMs = performance.now();
    if (nowMs - this.lastTickMs < TICK_RATE_LIMIT_MS) return;
    this.lastTickMs = nowMs;

    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    // Tick pitch changes slightly based on speed (clamped to safe audible range)
    const freq = Math.min(1200, Math.max(300, 400 + speed * 10));
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(100, t + 0.05);

    // Sharp percussive envelope
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(this.volume * 0.5, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(t);
    osc.stop(t + 0.05);
  }

  playWinner() {
    if (!this.enabled || !this.winnerEnabled || this.volume <= 0) return;
    this.init();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;

    // Major chord arpeggio
    const freqs = [440, 554.37, 659.25, 880]; // A4, C#5, E5, A5
    const ctx = this.ctx;

    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.value = freq;

      const startTime = t + i * 0.1;

      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(this.volume * 0.3, startTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 1.5);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + 1.5);
    });
  }
}

export const audioEngine = new AudioEngine();
