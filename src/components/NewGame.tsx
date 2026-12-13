import { useEffect, useRef } from 'react';
import { MAPS, MAP_ORDER, type MapDef, type MapId } from '../game/maps';
import { TEAMS, type TeamId } from '../game/weapons';
import {
  DEFAULT_MATCH,
  DIFFICULTY,
  MAX_BOTS,
  MIN_BOTS,
  clampBots,
  splitBots,
  teamPopulations,
  type Difficulty,
  type MatchConfig,
} from '../game/match';

interface Props {
  config: MatchConfig;
  onChange: (c: MatchConfig) => void;
  onStart: () => void;
  onBack: () => void;
}

const TILE_COLOR: Record<number, string> = {
  0: 'floor',
  1: 'wall',
  2: 'crate',
  3: 'rock',
  4: 'metal',
  5: 'machine',
  6: 'pillar',
};

function MapPreview({ map }: { map: MapDef }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const cell = Math.max(2, Math.floor(160 / map.w));
    const size = cell * map.w;
    cv.width = size;
    cv.height = size;
    const floor = map.outdoor ? '#c8a86e' : '#3d444b';
    const colors: Record<number, string> = {
      0: floor,
      1: map.outdoor ? '#8f6a3d' : '#767d84',
      2: '#8a5c2a',
      3: '#6f6250',
      4: '#5c666e',
      5: '#4c5c50',
      6: '#9a9285',
    };
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, size, size);
    for (let z = 0; z < map.h; z++) {
      for (let x = 0; x < map.w; x++) {
        const t = map.tiles[z * map.w + x];
        if (!t) continue;
        ctx.fillStyle = colors[t] ?? '#777';
        ctx.fillRect(x * cell, z * cell, cell, cell);
      }
    }
    // spawn dots
    ctx.fillStyle = '#5b9bd5';
    map.spawns.ct.forEach((s) => ctx.fillRect(s.x * cell, s.z * cell, cell * 1.5, cell * 1.5));
    ctx.fillStyle = '#e0a23c';
    map.spawns.t.forEach((s) => ctx.fillRect(s.x * cell, s.z * cell, cell * 1.5, cell * 1.5));
  }, [map]);
  return <canvas ref={ref} className="map-preview-canvas" aria-label={`${map.name} layout`} />;
}

function ChipRow<T extends string | number>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; text: string }>;
  onPick: (v: T) => void;
}) {
  return (
    <div className="cfg-row">
      <span className="cfg-label">{label}</span>
      <div className="chip-row">
        {options.map((o) => (
          <button
            key={String(o.value)}
            className={`chip ${value === o.value ? 'chip-on' : ''}`}
            onClick={() => onPick(o.value)}
          >
            {o.text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NewGame({ config, onChange, onStart, onBack }: Props) {
  const split = splitBots(config.botCount);
  const pops = teamPopulations(config);
  const enemyPop = config.team === 'ct' ? pops.t : pops.ct;
  const needsBalance = enemyPop === 0;

  const set = (patch: Partial<MatchConfig>) => onChange({ ...config, ...patch });
  const setBots = (n: number) => set({ botCount: clampBots(n) });

  return (
    <div className="menu-screen scroll">
      <div className="menu-panel wide">
        <div className="screen-head">
          <div>
            <h1>NEW GAME</h1>
            <p>Choose a map, a side and the number of bots.</p>
          </div>
          <button className="x-btn" onClick={onBack} aria-label="Back">
            ✕
          </button>
        </div>

        <div className="cfg-grid">
          <section>
            <h3>MAP</h3>
            <div className="map-cards">
              {MAP_ORDER.map((id: MapId) => {
                const m = MAPS[id];
                return (
                  <button
                    key={id}
                    className={`map-card big ${config.map === id ? 'on' : ''}`}
                    onClick={() => set({ map: id })}
                  >
                    <MapPreview map={m} />
                    <span className="map-name">{m.name}</span>
                    <span className="map-sub">{m.desc}</span>
                    <span className="map-kind">{m.kind}</span>
                  </button>
                );
              })}
            </div>

            <h3>YOUR TEAM</h3>
            <div className="team-grid">
              {(['ct', 't'] as TeamId[]).map((id) => (
                <button
                  key={id}
                  className={`team-card ${config.team === id ? 'on' : ''} team-${id}`}
                  onClick={() => set({ team: id })}
                >
                  <span className="team-swatch" />
                  <span className="team-name">{TEAMS[id].name}</span>
                  <span className="team-sub">
                    {id === 'ct' ? 'Navy gear · hold the sector' : 'Tan gear · take the sector'}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3>
              BOTS <span className="cfg-value">{config.botCount}</span>
            </h3>
            <input
              className="bot-slider"
              type="range"
              min={MIN_BOTS}
              max={MAX_BOTS}
              step={1}
              value={config.botCount}
              onChange={(e) => setBots(Number(e.target.value))}
              aria-label="Bot count"
            />
            <div className="bot-input-row">
              <input
                className="bot-input"
                type="number"
                min={MIN_BOTS}
                max={MAX_BOTS}
                value={config.botCount}
                onChange={(e) => setBots(Number(e.target.value))}
                onBlur={(e) => setBots(Number(e.target.value))}
                aria-label="Bot count number"
              />
              <span className="bot-range">{MIN_BOTS} - {MAX_BOTS} bots, human player not counted</span>
            </div>

            <div className="dist-box">
              <div className="dist-row">
                <span>CT bots</span>
                <strong>{split.ct}</strong>
              </div>
              <div className="dist-row">
                <span>T bots</span>
                <strong>{split.t}</strong>
              </div>
              <div className="dist-row total">
                <span>Total bots</span>
                <strong>{split.ct + split.t}</strong>
              </div>
              {needsBalance && (
                <div className="cfg-warn">
                  Your side has no opponent. We add 1 enemy bot so the match can start.
                </div>
              )}
            </div>

            <h3>MATCH</h3>
            <ChipRow
              label="Rounds to win"
              value={config.rounds}
              options={[
                { value: 5, text: '5' },
                { value: 8, text: '8' },
                { value: 10, text: '10' },
                { value: 15, text: '15' },
              ]}
              onPick={(v) => set({ rounds: v })}
            />
            <ChipRow
              label="Round time"
              value={config.roundTime}
              options={[
                { value: 60, text: '1:00' },
                { value: 90, text: '1:30' },
                { value: 120, text: '2:00' },
                { value: 180, text: '3:00' },
              ]}
              onPick={(v) => set({ roundTime: v })}
            />
            <ChipRow
              label="Bot skill"
              value={config.difficulty}
              options={(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => ({
                value: d,
                text: DIFFICULTY[d].label,
              }))}
              onPick={(v) => set({ difficulty: v })}
            />
          </section>
        </div>

        <div className="summary">
          <div className="summary-item">
            <small>MAP</small>
            <strong>{MAPS[config.map].name}</strong>
          </div>
          <div className="summary-item">
            <small>YOUR TEAM</small>
            <strong style={{ color: TEAMS[config.team].color }}>{TEAMS[config.team].short}</strong>
          </div>
          <div className="summary-item">
            <small>TOTAL BOTS</small>
            <strong>{split.ct + split.t}</strong>
          </div>
          <div className="summary-item">
            <small>CT POPULATION</small>
            <strong>{pops.ct}</strong>
          </div>
          <div className="summary-item">
            <small>T POPULATION</small>
            <strong>{pops.t}</strong>
          </div>
          <div className="summary-item">
            <small>ROUNDS</small>
            <strong>{config.rounds} to win · {DIFFICULTY[config.difficulty].label}</strong>
          </div>
        </div>

        <div className="cfg-actions">
          <button className="btn btn-ghost" onClick={onBack}>
            BACK
          </button>
          <button className="btn btn-ghost" onClick={() => onChange({ ...DEFAULT_MATCH })}>
            RESET
          </button>
          <button className="btn btn-primary" onClick={onStart}>
            START GAME
          </button>
        </div>
      </div>
    </div>
  );
}
