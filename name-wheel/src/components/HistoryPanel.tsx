import { useState } from 'react';
import { useHistoryStore } from '../store/historyStore';
import { formatDate } from '../utils/format';
import { Copy, RotateCcw, Download } from 'lucide-react';

export function HistoryPanel() {
  const { items, clearHistory } = useHistoryStore();
  const [copied, setCopied] = useState<string | null>(null);

  const copyName = (name: string, id: string) => {
    navigator.clipboard.writeText(name).then(() => {
      setCopied(id);
      setTimeout(() => setCopied(null), 1500);
    }).catch(() => {});
  };

  const exportCsv = () => {
    const escape = (s: string) => {
      const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
      return /[,"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const lines = ['Spin #,Name,Timestamp'];
    for (const item of items) {
      lines.push(`${item.spinNumber},${escape(item.name)},${new Date(item.timestamp).toISOString()}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'wheel-results.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="panel-header">
        <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: 'var(--color-text)' }}>
          🏆 Results <span style={{ color: 'var(--color-text-dim)', fontWeight: 400 }}>({items.length})</span>
        </h2>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            className="btn-secondary"
            onClick={exportCsv}
            disabled={items.length === 0}
            style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', padding: '4px 10px' }}
          >
            <Download size={14} /> CSV
          </button>
          <button 
            className="btn-secondary" 
            onClick={clearHistory}
            disabled={items.length === 0}
            style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', padding: '4px 10px' }}
          >
            <RotateCcw size={14} /> Clear
          </button>
        </div>
      </div>
      
      <div className="panel-content" style={{ padding: '0.5rem' }}>
        {items.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--color-text-dim)' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>🎡</div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>No spins yet.<br/>Spin the wheel to see results here!</p>
          </div>
        ) : (
          <div>
            {items.map((item, idx) => (
              <div key={item.id} className="list-item" style={{ 
                borderRadius: 'var(--radius-sm)', 
                marginBottom: '4px',
                border: '1px solid var(--color-border)',
                padding: '10px 12px',
                background: idx === 0 ? 'linear-gradient(135deg, rgba(255,215,0,0.08), transparent)' : undefined,
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                    {idx === 0 && <span style={{ fontSize: '0.9rem' }}>🥇</span>}
                    <span style={{ fontWeight: 600, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.name}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-dim)' }}>
                    Spin #{item.spinNumber} · {formatDate(item.timestamp)}
                  </div>
                </div>
                <button
                  title={copied === item.id ? 'Copied!' : 'Copy name'}
                  onClick={() => copyName(item.name, item.id)}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: copied === item.id ? 'var(--color-success)' : 'var(--color-text-dim)',
                    padding: '4px', borderRadius: '4px', flexShrink: 0,
                    transition: 'color 0.15s',
                  }}
                >
                  {copied === item.id ? '✓' : <Copy size={14} />}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
