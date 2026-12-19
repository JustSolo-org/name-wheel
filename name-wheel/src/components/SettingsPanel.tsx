import { useSettingsStore } from '../store/settingsStore';

export function SettingsPanel() {
  const { settings, updateSettings } = useSettingsStore();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="panel-header">
        <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Settings</h2>
      </div>
      
      <div className="panel-content" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        
        <section>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1rem' }}>Display</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              Theme
              <select 
                value={settings.theme} 
                onChange={(e) => updateSettings({ theme: e.target.value as any })}
                style={{ padding: '4px' }}
              >
                <option value="system">System Default</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              Reduced Motion
              <select 
                value={settings.motion} 
                onChange={(e) => updateSettings({ motion: e.target.value as any })}
                style={{ padding: '4px' }}
              >
                <option value="system">System Default</option>
                <option value="allow">Allow All Motion</option>
                <option value="reduce">Reduce Motion</option>
              </select>
            </label>
          </div>
        </section>

        <section>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1rem' }}>Wheel Behavior</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              After Spin
              <select 
                value={settings.afterSpin} 
                onChange={(e) => updateSettings({ afterSpin: e.target.value as any })}
                style={{ padding: '4px' }}
              >
                <option value="keep">Keep Winner</option>
                <option value="no-repeat">Remove Winner (No Repeat)</option>
              </select>
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              Slice Sizes
              <select 
                value={settings.sliceMode} 
                onChange={(e) => updateSettings({ sliceMode: e.target.value as any })}
                style={{ padding: '4px' }}
              >
                <option value="proportional">Proportional to Weight</option>
                <option value="equal">Equal Sizes</option>
              </select>
            </label>
          </div>
        </section>

        <section>
          <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1rem' }}>Audio & Effects</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input 
                type="checkbox" 
                checked={settings.soundEnabled} 
                onChange={e => updateSettings({ soundEnabled: e.target.checked })} 
              />
              Enable Sound Effects
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input 
                type="checkbox" 
                checked={settings.confetti} 
                onChange={e => updateSettings({ confetti: e.target.checked })} 
              />
              Enable Confetti
            </label>
          </div>
        </section>

      </div>
    </div>
  );
}
