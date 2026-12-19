import { Settings, Moon, Sun, Monitor, FileBarChart2, FolderOpen, Save, Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useSettingsStore } from '../store/settingsStore';
import { useEntriesStore } from '../store/entriesStore';
import { toast } from '../store/toastStore';
import { parseCsv, generateCsv } from '../utils/csv';
import { CSV_MAX_BYTES } from '../constants';

export function TopNav({ onOpenSettings, onOpenFairness }: { onOpenSettings: () => void, onOpenFairness: () => void }) {
  const { settings, updateSettings } = useSettingsStore();
  const entries = useEntriesStore(s => s.entries);
  const replaceAllFromImport = useEntriesStore(s => s.replaceAllFromImport);
  const [copiedList, setCopiedList] = useState(false);
  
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
    input.onchange = async (e: Event) => {
      const target = e.target as HTMLInputElement;
      const file = target.files?.[0];
      if (!file) return;
      if (file.size > CSV_MAX_BYTES) {
        toast.error(`File too large (${Math.round(file.size / 1024)} KB). Max allowed is ${Math.round(CSV_MAX_BYTES / 1024)} KB.`);
        return;
      }
      const text = await file.text();
      const res = parseCsv(text);
      if (res.rows.length > 0) {
        replaceAllFromImport(res.rows);
      }
      if (res.errors.length > 0) {
        toast.warning(
          `Imported ${res.rows.length} entries; skipped ${res.errors.length} invalid row(s) (line ${res.errors[0]!.line}: ${res.errors[0]!.message}).`,
          res.rows.length > 0 ? { onUndo: () => useEntriesStore.getState().undo() } : undefined
        );
      } else if (res.rows.length > 0) {
        toast.success(`Imported ${res.rows.length} entries.`, {
          onUndo: () => useEntriesStore.getState().undo(),
        });
      } else {
        toast.warning('No valid entries found in file.');
      }
    };
    input.click();
  };

  const handleCopyList = () => {
    if (entries.length === 0) return;
    const text = entries.map((e) => e.name).join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedList(true);
      toast.success(`Copied ${entries.length} ${entries.length === 1 ? 'name' : 'names'} to clipboard.`);
      setTimeout(() => setCopiedList(false), 1500);
    }).catch(() => {
      toast.error('Could not access clipboard.');
    });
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
          <button
            className="nav-pill-btn"
            onClick={handleCopyList}
            disabled={entries.length === 0}
            title="Copy all entry names to clipboard"
          >
            {copiedList ? <Check size={15} /> : <Copy size={15} />}
            <span>{copiedList ? 'Copied' : 'Copy'}</span>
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
