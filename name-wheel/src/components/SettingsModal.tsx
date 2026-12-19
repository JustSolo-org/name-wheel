import { X, Settings } from 'lucide-react';
import { useSettingsStore } from '../store/settingsStore';
import { useState } from 'react';
import { DURATION_MS_MIN, DURATION_MS_MAX } from '../constants';
import type { EasingId, LabelMode, MotionPreference, AfterSpin, SliceMode, Theme, PointerSide } from '../types';

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { settings, updateSettings } = useSettingsStore();
  const [activeTab, setActiveTab] = useState<'during' | 'after' | 'appearance'>('during');

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-content" style={{ maxWidth: '600px', width: '100%', height: '70vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Settings size={24} /> Settings
          </h2>
          <button className="icon-btn" onClick={onClose}><X size={24} /></button>
        </div>

        <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border)' }}>
          <button className={`tab ${activeTab === 'during' ? 'active' : ''}`} onClick={() => setActiveTab('during')}>
            During spin
          </button>
          <button className={`tab ${activeTab === 'after' ? 'active' : ''}`} onClick={() => setActiveTab('after')}>
            After spin
          </button>
          <button className={`tab ${activeTab === 'appearance' ? 'active' : ''}`} onClick={() => setActiveTab('appearance')}>
            Appearance
          </button>
        </div>

        <div className="modal-body" style={{ flex: 1, overflowY: 'auto', padding: '1.5rem' }}>
          {activeTab === 'during' && (
            <div className="settings-group">
              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Sound Effects</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Master toggle for wheel audio</div>
                </div>
                <input 
                  type="checkbox" 
                  checked={settings.soundEnabled} 
                  onChange={e => updateSettings({ soundEnabled: e.target.checked })} 
                />
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Volume ({Math.round(settings.volume * 100)}%)</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Output volume for tick and winner sounds</div>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(settings.volume * 100)}
                  onChange={e => updateSettings({ volume: parseInt(e.target.value, 10) / 100 })}
                />
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Tick Sound</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Play rate-limited tick when crossing slices</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.tickSound}
                  onChange={e => updateSettings({ tickSound: e.target.checked })}
                />
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Winner Chime</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Play chime when the wheel lands</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.winnerSound}
                  onChange={e => updateSettings({ winnerSound: e.target.checked })}
                />
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Spin Time (seconds)</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>{Math.round(settings.durationMs / 1000)} seconds</div>
                </div>
                <input 
                  type="range" 
                  min={DURATION_MS_MIN / 1000} 
                  max={DURATION_MS_MAX / 1000} 
                  value={Math.max(DURATION_MS_MIN / 1000, Math.min(DURATION_MS_MAX / 1000, Math.round(settings.durationMs / 1000)))} 
                  onChange={e => updateSettings({ durationMs: parseInt(e.target.value, 10) * 1000 })}
                />
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Spin Easing</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Deceleration curve for the spin</div>
                </div>
                <select
                  value={settings.easing}
                  onChange={e => updateSettings({ easing: e.target.value as EasingId })}
                >
                  <option value="quart">Smooth (Quart)</option>
                  <option value="quint">Dramatic (Quint)</option>
                  <option value="friction">Physical Friction</option>
                </select>
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Reduced Motion</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Simplify animations for accessibility</div>
                </div>
                <select 
                  value={settings.motion} 
                  onChange={e => updateSettings({ motion: e.target.value as MotionPreference })}
                >
                  <option value="system">System Default</option>
                  <option value="full">Allow All</option>
                  <option value="reduce">Reduce Motion</option>
                </select>
              </label>
            </div>
          )}

          {activeTab === 'after' && (
            <div className="settings-group">
              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Remove Winner</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Auto-remove winner from pool (No Repeat mode)</div>
                </div>
                <select 
                  value={settings.afterSpin} 
                  onChange={e => updateSettings({ afterSpin: e.target.value as AfterSpin })}
                >
                  <option value="keep">Keep in list</option>
                  <option value="no-repeat">Hide from wheel (No Repeat)</option>
                  <option value="remove">Delete from list</option>
                </select>
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Confetti & Celebration</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Show celebration effects when winner lands</div>
                </div>
                <input 
                  type="checkbox" 
                  checked={settings.confetti} 
                  onChange={e => updateSettings({ confetti: e.target.checked })} 
                />
              </label>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="settings-group">
              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Slice Sizing</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>How slices are drawn visually</div>
                </div>
                <select 
                  value={settings.sliceMode} 
                  onChange={e => updateSettings({ sliceMode: e.target.value as SliceMode })}
                >
                  <option value="proportional">Proportional (Weights matter)</option>
                  <option value="equal">Equal (All same size visually)</option>
                </select>
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Label Display</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Auto hides dense labels cleanly at 150+ slices</div>
                </div>
                <select
                  value={settings.labelMode}
                  onChange={e => updateSettings({ labelMode: e.target.value as LabelMode })}
                >
                  <option value="auto">Auto (Recommended)</option>
                  <option value="names">Full Names</option>
                  <option value="initials">Initials</option>
                  <option value="none">None</option>
                </select>
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Theme</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Application color scheme</div>
                </div>
                <select 
                  value={settings.theme} 
                  onChange={e => updateSettings({ theme: e.target.value as Theme })}
                >
                  <option value="system">System Default</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>

              <label className="setting-item">
                <div>
                  <div style={{ fontWeight: 500 }}>Pointer Position</div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Where the winning arrow points</div>
                </div>
                <select 
                  value={settings.pointerSide} 
                  onChange={e => updateSettings({ pointerSide: e.target.value as PointerSide })}
                >
                  <option value="right">Right</option>
                  <option value="top">Top</option>
                  <option value="left">Left</option>
                  <option value="bottom">Bottom</option>
                </select>
              </label>

              <div className="setting-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 500 }}>Center Image</div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--color-text-dim)' }}>Upload a logo for the wheel hub</div>
                  </div>
                  {settings.centerImage ? (
                    <button className="btn-danger" style={{ padding: '4px 12px' }} onClick={() => updateSettings({ centerImage: null })}>
                      Remove
                    </button>
                  ) : (
                    <label className="btn-secondary" style={{ padding: '4px 12px', cursor: 'pointer', margin: 0 }}>
                      Browse...
                      <input 
                        type="file" 
                        accept="image/*" 
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = (event) => {
                            const img = new Image();
                            img.onload = () => {
                              const canvas = document.createElement('canvas');
                              const MAX_SIZE = 256;
                              let width = img.width;
                              let height = img.height;
                              if (width > height && width > MAX_SIZE) {
                                height *= MAX_SIZE / width;
                                width = MAX_SIZE;
                              } else if (height > MAX_SIZE) {
                                width *= MAX_SIZE / height;
                                height = MAX_SIZE;
                              }
                              canvas.width = width;
                              canvas.height = height;
                              const ctx = canvas.getContext('2d');
                              if (ctx) ctx.drawImage(img, 0, 0, width, height);
                              updateSettings({ centerImage: canvas.toDataURL(file.type) });
                            };
                            img.src = event.target?.result as string;
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  )}
                </div>
                
                {settings.centerImage && (
                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem' }}>
                    <span style={{ fontSize: '0.85rem' }}>Image Size ({settings.centerImageSize || 50}%)</span>
                    <input 
                      type="range" 
                      min="20" 
                      max="150" 
                      value={settings.centerImageSize || 50} 
                      onChange={e => updateSettings({ centerImageSize: parseInt(e.target.value, 10) })}
                      style={{ width: '150px' }}
                    />
                  </label>
                )}
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button className="btn-primary" onClick={onClose} style={{ width: '120px' }}>OK</button>
        </div>
      </div>
    </div>
  );
}
