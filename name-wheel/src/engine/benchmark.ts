/**
 * benchmark.ts — Phase 7 Performance measurement harness
 */

export interface SpinBenchmark {
  totalFrames: number;
  longFrames: number; // > 16.6ms (dropped frames)
  averageFps: number;
  durationMs: number;
  maxFrameMs: number;
}

export class Profiler {
  private frames: number[] = [];
    private isProfiling = false;

  start() {
    this.frames = [];
        this.isProfiling = true;
    this.tick();
  }

  stop(): SpinBenchmark | null {
    this.isProfiling = false;
    
    if (this.frames.length < 2) return null;
    
    let longFrames = 0;
    let maxFrameMs = 0;
    const durationMs = this.frames[this.frames.length - 1]! - this.frames[0]!;
    
    for (let i = 1; i < this.frames.length; i++) {
      const delta = this.frames[i]! - this.frames[i - 1]!;
      if (delta > 16.7) longFrames++; // Targetting strictly 60fps
      if (delta > maxFrameMs) maxFrameMs = delta;
    }

    const averageFps = (this.frames.length / durationMs) * 1000;

    return {
      totalFrames: this.frames.length,
      longFrames,
      averageFps,
      durationMs,
      maxFrameMs
    };
  }

  private tick = () => {
    if (!this.isProfiling) return;
    this.frames.push(performance.now());
    requestAnimationFrame(this.tick);
  };
}

export const globalProfiler = new Profiler();
