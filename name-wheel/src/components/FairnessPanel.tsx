import { useState } from 'react';
import { useEntriesStore } from '../store/entriesStore';
import { useSettingsStore } from '../store/settingsStore';
import { usePoolStore } from '../store/poolStore';
import { buildPool, selectWinner } from '../engine/selection';
import { getSharedSource } from '../engine/random';
import { chiSquarePValue } from '../engine/stats';

export function FairnessPanel() {
  const entries = useEntriesStore((s) => s.entries);
  const poolState = usePoolStore();
  const settings = useSettingsStore((s) => s.settings);

  const [simCount, setSimCount] = useState(1000);
  const [isRunning, setIsRunning] = useState(false);
  const [results, setResults] = useState<{name: string; expected: number; actual: number; diff: number}[] | null>(null);
  const [stats, setStats] = useState<{chi: number; p: number} | null>(null);

  const runSimulation = () => {
    setIsRunning(true);
    
    // We run it in a short timeout to let the UI update and show "Running..."
    setTimeout(() => {
      const pool = buildPool(entries, poolState, settings);
      if (pool.entryIds.length < 2) {
        alert("Need at least 2 active entries for fairness test.");
        setIsRunning(false);
        return;
      }

      const rng = getSharedSource();
      const wins = new Map<string, number>();
      
      // Init zeroes
      pool.entryIds.forEach(id => wins.set(id, 0));

      // Quick loop (no DOM, no Animation)
      for (let i = 0; i < simCount; i++) {
        const winnerIdx = selectWinner(pool, rng);
        const winnerId = pool.entryIds[winnerIdx]!;
        wins.set(winnerId, wins.get(winnerId)! + 1);
      }

      let chiSq = 0;
      const nameById = new Map(entries.map((e) => [e.id, e.name]));
      const res = pool.entryIds.map((id, idx) => {
        const prob = pool.unitWeights[idx]! / pool.total;
        const expected = simCount * prob;
        const actual = wins.get(id)!;
        const diff = actual - expected;
        if (expected > 0) {
          chiSq += ((actual - expected) * (actual - expected)) / expected;
        }
        
        return {
          name: nameById.get(id) || 'Unknown',
          expected,
          actual,
          diff
        };
      });

      // Degrees of freedom = n - 1
      const pValue = chiSquarePValue(chiSq, pool.entryIds.length - 1);

      setResults(res);
      setStats({ chi: chiSq, p: pValue });
      setIsRunning(false);
    }, 50);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="panel-header">
        <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Fairness Test</h2>
      </div>
      
      <div className="panel-content" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <p style={{ margin: 0, color: 'var(--color-text-dim)' }}>
          Statistically verify the Web Crypto RNG and selection math. This simulates spins without animation.
        </p>

        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <select 
            value={simCount} 
            onChange={e => setSimCount(Number(e.target.value))}
            style={{ padding: '0.5rem', borderRadius: '4px' }}
          >
            <option value={1000}>1,000 spins</option>
            <option value={10000}>10,000 spins</option>
            <option value={100000}>100,000 spins</option>
          </select>
          <button 
            className="btn-primary" 
            onClick={runSimulation} 
            disabled={isRunning || entries.filter(e => e.enabled && e.weight > 0).length < 2}
          >
            {isRunning ? 'Running...' : 'Run Simulation'}
          </button>
        </div>

        {stats && results && (
          <div style={{ marginTop: '1rem', borderTop: '1px solid var(--color-border)', paddingTop: '1rem' }}>
            <h3 style={{ marginTop: 0 }}>Results</h3>
            <div style={{ 
              padding: '1rem', 
              backgroundColor: stats.p > 0.05 ? 'var(--color-success)' : 'var(--color-accent)', 
              color: 'white',
              borderRadius: 'var(--radius-md)',
              marginBottom: '1rem'
            }}>
              <strong>P-Value: {stats.p.toFixed(5)}</strong>
              <div style={{ fontSize: '0.9em', marginTop: '4px' }}>
                {stats.p > 0.05 
                  ? 'Acceptable uniform distribution (Failed to reject null hypothesis).' 
                  : 'WARNING: Statistically significant deviation detected!'}
              </div>
            </div>

            <div style={{ maxHeight: '300px', overflowY: 'auto', border: '1px solid var(--color-border)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                <thead style={{ backgroundColor: 'var(--color-bg)', position: 'sticky', top: 0 }}>
                  <tr>
                    <th style={{ padding: '8px', textAlign: 'left', borderBottom: '1px solid var(--color-border)' }}>Name</th>
                    <th style={{ padding: '8px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>Actual</th>
                    <th style={{ padding: '8px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>Expected</th>
                    <th style={{ padding: '8px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>Diff</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, i) => (
                    <tr key={i}>
                      <td style={{ padding: '8px', borderBottom: '1px solid var(--color-border)' }}>{r.name}</td>
                      <td style={{ padding: '8px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>{r.actual}</td>
                      <td style={{ padding: '8px', textAlign: 'right', borderBottom: '1px solid var(--color-border)' }}>{r.expected.toFixed(1)}</td>
                      <td style={{ padding: '8px', textAlign: 'right', borderBottom: '1px solid var(--color-border)', color: r.diff > 0 ? 'var(--color-success)' : 'var(--color-accent)' }}>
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
