import { useEffect, useMemo, useRef, useState } from 'react';
import { useEntriesStore } from '../store/entriesStore';
import { useSettingsStore } from '../store/settingsStore';
import { usePoolStore } from '../store/poolStore';
import { buildPool, selectWinner } from '../engine/selection';
import { getSharedSource } from '../engine/random';
import { chiSquarePValue } from '../engine/stats';

export function FairnessPanel() {
  const entries = useEntriesStore((s) => s.entries);
  const usedIds = usePoolStore((s) => s.usedIds);
  const afterSpin = useSettingsStore((s) => s.settings.afterSpin);

  const [simCount, setSimCount] = useState(1000);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<{ name: string; expected: number; actual: number; diff: number }[] | null>(null);
  const [stats, setStats] = useState<{ chi: number; p: number } | null>(null);
  const cancelRef = useRef(false);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
    };
  }, []);

  const eligibleCount = useMemo(() => {
    const usedSet = afterSpin === 'no-repeat' ? new Set(usedIds) : null;
    return entries.filter((e) => e.enabled && e.weight > 0 && (!usedSet || !usedSet.has(e.id))).length;
  }, [entries, usedIds, afterSpin]);

  const runSimulation = () => {
    const pool = buildPool(entries, { usedIds }, { afterSpin });
    if (pool.entryIds.length < 2) return;

    cancelRef.current = false;
    setIsRunning(true);
    setProgress(0);
    setResults(null);
    setStats(null);

    const rng = getSharedSource();
    const n = pool.entryIds.length;
    const counts = new Uint32Array(n);
    const total = simCount;
    const chunkSize = 5_000;
    let done = 0;

    const runChunk = () => {
      if (cancelRef.current) {
        setIsRunning(false);
        return;
      }

      const end = Math.min(total, done + chunkSize);
      for (let i = done; i < end; i++) {
        const winnerIdx = selectWinner(pool, rng);
        counts[winnerIdx] = (counts[winnerIdx] ?? 0) + 1;
      }
      done = end;
      setProgress(Math.round((done / total) * 100));

      if (done < total) {
        setTimeout(runChunk, 0);
        return;
      }

      let chiSq = 0;
      const nameById = new Map(entries.map((e) => [e.id, e.name]));
      const res = pool.entryIds.map((id, idx) => {
        const prob = pool.unitWeights[idx]! / pool.total;
        const expected = total * prob;
        const actual = counts[idx] ?? 0;
        const diff = actual - expected;
        if (expected > 0) {
          chiSq += ((actual - expected) * (actual - expected)) / expected;
        }
        return {
          name: nameById.get(id) || 'Unknown',
          expected,
          actual,
          diff,
        };
      });

      const pValue = chiSquarePValue(chiSq, n - 1);
      setResults(res);
      setStats({ chi: chiSq, p: pValue });
      setIsRunning(false);
    };

    setTimeout(runChunk, 0);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="panel-header">
        <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 650 }}>Fairness Test</h2>
      </div>

      <div className="panel-content" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <p style={{ margin: 0, color: 'var(--color-text-dim)', fontSize: '0.92rem' }}>
          Statistically verify the Web Crypto RNG and selection math. Runs in non-blocking chunks without animation.
        </p>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            value={simCount}
            disabled={isRunning}
            onChange={(e) => setSimCount(Number(e.target.value))}
            style={{ padding: '0.5rem 0.7rem', borderRadius: 'var(--radius-sm)' }}
          >
            <option value={1000}>1,000 spins</option>
            <option value={10000}>10,000 spins</option>
            <option value={100000}>100,000 spins</option>
          </select>
          <button
            className="btn-primary"
            onClick={runSimulation}
            disabled={isRunning || eligibleCount < 2}
          >
            {isRunning ? `Running (${progress}%)...` : 'Run Simulation'}
          </button>
          {eligibleCount < 2 && (
            <span style={{ color: 'var(--color-text-dim)', fontSize: '0.84rem' }}>
              Add at least 2 active entries to run.
            </span>
          )}
        </div>

        {stats && results && (
          <div style={{ marginTop: '0.5rem', borderTop: '1px solid var(--color-border)', paddingTop: '1rem' }}>
            <div
              style={{
                padding: '0.9rem 1rem',
                backgroundColor: stats.p > 0.05 ? 'var(--color-success)' : 'var(--color-accent)',
                color: 'white',
                borderRadius: 'var(--radius-md)',
                marginBottom: '1rem',
              }}
            >
              <strong className="tabular">P-Value: {stats.p.toFixed(5)}</strong>
              <span className="tabular" style={{ opacity: 0.9, marginLeft: '0.75rem', fontSize: '0.85rem' }}>
                (χ² = {stats.chi.toFixed(2)})
              </span>
              <div style={{ fontSize: '0.88rem', marginTop: '4px' }}>
                {stats.p > 0.05
                  ? 'Acceptable uniform/weighted distribution (failed to reject null hypothesis).'
                  : 'Warning: statistically significant deviation detected (can happen ~5% of the time by chance).'}
              </div>
            </div>

            <div style={{ maxHeight: '320px', overflowY: 'auto', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead style={{ backgroundColor: 'var(--color-surface-2)', position: 'sticky', top: 0 }}>
                  <tr>
                    <th style={{ padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid var(--color-border)' }}>Name</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>Actual</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>Expected</th>
                    <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>Diff</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {results.map((r, i) => (
                    <tr key={i}>
                      <td style={{ padding: '7px 10px', borderBottom: '1px solid var(--color-border)' }}>{r.name}</td>
                      <td style={{ padding: '7px 10px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>{r.actual}</td>
                      <td style={{ padding: '7px 10px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>{r.expected.toFixed(1)}</td>
                      <td style={{ padding: '7px 10px', textAlign: 'right', borderBottom: '1px solid var(--color-border)', color: r.diff > 0 ? 'var(--color-success)' : 'var(--color-accent)' }}>
                        {r.diff > 0 ? '+' : ''}{r.diff.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
