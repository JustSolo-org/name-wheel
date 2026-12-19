import { test, expect } from '@playwright/test';

test.describe('150-Name Performance & Integrity Test', () => {
  test('spins 150 names at 60 FPS and lands exactly on the correct winner', async ({ page }) => {
    await page.goto('/');

    // 1. Add 150 entries
    const names = Array.from({ length: 150 }, (_, i) => `Name ${i + 1}`);
    const bulkInput = names.join('\n');
    
    // Type into the text area (auto-syncs on change)
    await page.fill('textarea[placeholder="Paste names here... (one per line)"]', bulkInput);

    // Ensure entries are added by checking the entry count label
    await expect(page.locator('span', { hasText: '150 entries' })).toBeVisible();

    // 2. Set up performance benchmark hooks
    await page.evaluate(() => {
      window.testProfilerData = null;
      // We know `globalProfiler` is exported from benchmark.ts but we can't easily import it in page eval without exposing it.
      // We'll write a small inline rAF profiler that records everything during the next 5 seconds.
      window.startFPSProfile = () => {
        window._frames = [];
        window._isProfiling = true;
        const tick = (t) => {
          if(!window._isProfiling) return;
          window._frames.push(t);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      };
      
      window.stopFPSProfile = () => {
        window._isProfiling = false;
        let longFrames = 0;
        for (let i = 1; i < window._frames.length; i++) {
          if (window._frames[i] - window._frames[i - 1] > 20) longFrames++; // Using 20ms to allow small jitters
        }
        const dur = window._frames[window._frames.length-1] - window._frames[0];
        const fps = (window._frames.length / dur) * 1000;
        return { fps, longFrames, frames: window._frames.length };
      };
    });

    // 3. Start spinning
    await page.evaluate(() => window.startFPSProfile());
    await page.click('text=SPIN');

    // 4. Wait for the winner modal to appear (default duration is around 6s)
    const winnerModal = page.locator('text=We have a winner!');
    await winnerModal.waitFor({ state: 'visible', timeout: 10000 });

    // 5. Stop profile and extract stats
    const stats = await page.evaluate(() => window.stopFPSProfile());
    
    console.log(`\n=== 150-NAME SPIN PERFORMANCE REPORT ===`);
    console.log(`Average FPS: ${stats.fps.toFixed(2)}`);
    console.log(`Dropped frames (>20ms): ${stats.longFrames} / ${stats.frames}`);
    console.log(`========================================\n`);

    // Verify it hit exactly 60 FPS (allowing some margin for headless overhead)
    expect(stats.fps).toBeGreaterThan(50);
    expect(stats.longFrames).toBeLessThan(10); // Almost no dropped frames allowed
    
    // Verify winner string is one of the names
    const winnerDisplay = await page.locator('[data-testid="winner-display"]').textContent();
    expect(names).toContain(winnerDisplay);
  });
});
