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
    <header className="top-nav">
      <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div className="brand-mark" aria-hidden="true" />
          <input
            type="text"
            placeholder="Name Wheel"
            value={settings.pageTitle ?? 'Name Wheel'}
            onChange={(e) => updateSettings({ pageTitle: e.target.value })}
            className="nav-title-input"
            title="Click to rename wheel"
          />
        </div>
        <div style={{ display: 'flex', gap: '0.25rem' }}>
          <button className="nav-pill-btn" onClick={handleOpen}>
            <FolderOpen size={15} />
            <span>Open</span>
          </button>
          <button className="nav-pill-btn" onClick={handleSave}>
            <Save size={15} />
            <span>Save</span>
          </button>
          <button className="nav-pill-btn" onClick={() => alert('Sharing is disabled in this local build.')}>
            <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
            <span>Share</span>
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
        <button className="icon-btn nav-btn" onClick={onOpenFairness} title="Fairness test" aria-label="Fairness test">
          <FileBarChart2 size={18} />
        </button>
        <button className="icon-btn nav-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme">
          {getThemeIcon()}
        </button>
        <button className="icon-btn nav-btn" onClick={onOpenSettings} title="Settings" aria-label="Settings">
          <Settings size={18} />
        </button>
      </div>
    </header>
  );
}
