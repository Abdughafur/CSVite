import { DEFAULT_SETTINGS, type CrosshairStyle, type GameSettings, type Quality } from '../game/settings';

interface Props {
  settings: GameSettings;
  onChange: (patch: Partial<GameSettings>) => void;
  onBack: () => void;
  onReset: () => void;
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  text,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  text: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="setting">
      <span className="setting-label">
        {label}
        <b>{text}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; text: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="setting">
      <span className="setting-label">{label}</span>
      <div className="chip-row">
        {options.map((o) => (
          <button key={o.value} className={`chip ${o.value === value ? 'chip-on' : ''}`} onClick={() => onChange(o.value)}>
            {o.text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsPanel({ settings, onChange, onBack, onReset }: Props) {
  return (
    <div className="menu-screen scroll">
      <div className="menu-panel wide">
        <div className="screen-head">
          <div>
            <h1>SETTINGS</h1>
            <p>Saved on this device.</p>
          </div>
          <button className="x-btn" onClick={onBack} aria-label="Back">✕</button>
        </div>

        <div className="settings-grid">
          <section>
            <h3>CONTROLS</h3>
            <Slider
              label="Mouse sensitivity"
              value={settings.sensitivity}
              min={0.2}
              max={3}
              step={0.1}
              text={settings.sensitivity.toFixed(1) + 'x'}
              onChange={(v) => onChange({ sensitivity: v })}
            />
            <Slider
              label="Field of view"
              value={settings.fov}
              min={65}
              max={100}
              step={1}
              text={settings.fov + '°'}
              onChange={(v) => onChange({ fov: v })}
            />
            <Choice<CrosshairStyle>
              label="Crosshair"
              value={settings.crosshair}
              options={[
                { value: 'classic', text: 'Classic' },
                { value: 'dot', text: 'Dot' },
                { value: 'cross', text: 'Cross' },
                { value: 'none', text: 'None' },
              ]}
              onChange={(v) => onChange({ crosshair: v })}
            />
            <Choice<'on' | 'off'>
              label="FPS counter"
              value={settings.showFps ? 'on' : 'off'}
              options={[
                { value: 'on', text: 'Show' },
                { value: 'off', text: 'Hide' },
              ]}
              onChange={(v) => onChange({ showFps: v === 'on' })}
            />
          </section>

          <section>
            <h3>AUDIO</h3>
            <Slider
              label="Master volume"
              value={settings.master}
              min={0}
              max={1}
              step={0.05}
              text={Math.round(settings.master * 100) + '%'}
              onChange={(v) => onChange({ master: v })}
            />
            <Slider
              label="Sound effects"
              value={settings.sfx}
              min={0}
              max={1}
              step={0.05}
              text={Math.round(settings.sfx * 100) + '%'}
              onChange={(v) => onChange({ sfx: v })}
            />
            <Slider
              label="Ambient"
              value={settings.ambient}
              min={0}
              max={1}
              step={0.05}
              text={Math.round(settings.ambient * 100) + '%'}
              onChange={(v) => onChange({ ambient: v })}
            />
          </section>

          <section>
            <h3>GRAPHICS</h3>
            <Choice<Quality>
              label="Quality"
              value={settings.quality}
              options={[
                { value: 'low', text: 'Low' },
                { value: 'medium', text: 'Medium' },
                { value: 'high', text: 'High' },
              ]}
              onChange={(v) => onChange({ quality: v })}
            />
            <Slider
              label="Resolution scale"
              value={settings.resolution}
              min={0.6}
              max={1}
              step={0.05}
              text={Math.round(settings.resolution * 100) + '%'}
              onChange={(v) => onChange({ resolution: v })}
            />
            <Choice<'on' | 'off'>
              label="Shadows"
              value={settings.shadows ? 'on' : 'off'}
              options={[
                { value: 'on', text: 'On' },
                { value: 'off', text: 'Off' },
              ]}
              onChange={(v) => onChange({ shadows: v === 'on' })}
            />
          </section>
        </div>

        <div className="cfg-actions">
          <button className="btn btn-ghost" onClick={onBack}>BACK</button>
          <button className="btn btn-ghost" onClick={onReset}>RESET TO DEFAULT</button>
          <button className="btn btn-primary" onClick={onBack}>DONE</button>
        </div>
        <p className="settings-note">Default: {DEFAULT_SETTINGS.quality} quality, {DEFAULT_SETTINGS.fov}° FOV.</p>
      </div>
    </div>
  );
}
