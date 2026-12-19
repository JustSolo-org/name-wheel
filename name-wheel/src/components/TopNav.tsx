import { Settings, Moon, Sun, Monitor, FileBarChart2, FolderOpen, Save } from 'lucide-react';
import { useSettingsStore } from '../store/settingsStore';
import { useEntriesStore } from '../store/entriesStore';
import { parseCsv, generateCsv } from '../utils/csv';

export function TopNav({ onOpenSettings, onOpenFairness }: { onOpenSettings: () => void, onOpenFairness: () => void }) {
  const { settings, updateSettings } = useSettingsStore();
  const entries = useEntriesStore(s => s.entries);
  const replaceAllFromImport = useEntriesStore(s => s.replaceAllFromImport);
  
  const toggleTheme = () => {
    const next = settings.theme === 'light' ? 'dark' : settings.theme === 'dark' ? 'system' : 'light';
    updateSettings({ theme: next });
  };

  const getThemeIcon = () => {
    if (settings.theme === 'light') return <Sun size={20} />;
    if (settings.theme === 'dark') return <Moon size={20} />;
    return <Monitor size={20} />;
  };

  const handleOpen = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.txt';
    input.onchange = async (e: any) => {
      const file = e.target.files[0];
      if (!file) return;
      const text = await file.text();
      const res = parseCsv(text);
      if (res.errors.length > 0) {
        alert('Errors parsing file: ' + res.errors[0]?.message);
      } else {
        replaceAllFromImport(res.rows);
      }
    };
    input.click();
  };

  const handleSave = () => {
    const csvStr = generateCsv(entries);
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'wheel-entries.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <header style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 1rem',
      height: '56px',
      backgroundColor: 'var(--color-nav-bg)',
      color: 'var(--color-nav-text)',
      boxShadow: 'var(--shadow-sm)',
      zIndex: 10
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{ width: '24px', height: '24px', background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)', borderRadius: '50%', flexShrink: 0 }}></div>
          <input
            type="text"
            placeholder="Name Wheel"
            value={settings.pageTitle ?? 'Name Wheel'}
            onChange={(e) => updateSettings({ pageTitle: e.target.value })}
            style={{ 
              fontSize: '1.25rem', 
              fontWeight: 600, 
              background: 'transparent', 
              border: '1px solid transparent',
              borderRadius: '4px',
              color: 'inherit',
              outline: 'none',
              width: '180px',
              padding: '2px 4px',
              cursor: 'text',
              transition: 'border-color 0.2s',
            }}
            title="Click to rename wheel"
            onFocus={(e) => e.target.style.borderColor = 'var(--color-border)'}
            onBlur={(e) => e.target.style.borderColor = 'transparent'}
          />
        </div>
        <div style={{ display: 'flex', gap: '0.25rem' }}>
          <button className="icon-btn nav-btn" style={{ fontSize: '0.9rem', padding: '0.4rem 0.75rem', borderRadius: '4px' }} onClick={handleOpen}>
            <FolderOpen size={16} style={{ marginRight: '6px' }} /> Open
          </button>
          <button className="icon-btn nav-btn" style={{ fontSize: '0.9rem', padding: '0.4rem 0.75rem', borderRadius: '4px' }} onClick={handleSave}>
            <Save size={16} style={{ marginRight: '6px' }} /> Save
          </button>
          <button className="icon-btn nav-btn" style={{ fontSize: '0.9rem', padding: '0.4rem 0.75rem', borderRadius: '4px' }} onClick={() => alert('Sharing is disabled in this local build.')}>
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px' }}><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg> 
            Share
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <button className="icon-btn nav-btn" onClick={onOpenFairness} title="Fairness Test (Simulate)">
          <FileBarChart2 size={20} />
        </button>
        <button className="icon-btn nav-btn" onClick={toggleTheme} title="Toggle Theme">
          {getThemeIcon()}
        </button>
        <button className="icon-btn nav-btn" onClick={onOpenSettings} title="Settings">
          <Settings size={20} />
        </button>
      </div>
    </header>
  );
}
