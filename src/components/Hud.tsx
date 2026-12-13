import type { HudState } from '../game/engine';
import { TEAMS, WEAPONS, type TeamId } from '../game/weapons';
import { Scoreboard } from './Scoreboard';

interface Props {
  hud: HudState;
  muted: boolean;
  showFps: boolean;
  onMute: () => void;
  onPause: () => void;
  onSpectateNext: () => void;
  onSpectatePrev: () => void;
  onSpectateMode: () => void;
  touch: boolean;
}

function teamLabel(team: TeamId): string {
  return TEAMS[team].short;
}

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function Hud({ hud, muted, showFps, onMute, onPause, onSpectateNext, onSpectatePrev, onSpectateMode, touch }: Props) {
  if (hud.phase === 'menu' || hud.phase === 'matchEnd') return null;
  const spec = WEAPONS[hud.weaponId];

  return (
    <div className={`hud ${touch ? 'hud-touch' : ''}`}>
      <div className="hud-top">
        <div className="vitals">
          <div className={`vital ${hud.health <= 30 ? 'vital-danger' : ''}`}>
            <span className="vital-icon">+</span>
            <span className="vital-value">{hud.health}</span>
          </div>
          <div className="vital vital-armor">
            <span className="vital-icon">◆</span>
            <span className="vital-value">{hud.armor}</span>
          </div>
          {showFps && <div className="vital fps-chip">{hud.fps} FPS</div>}
        </div>

        <div className="score-card">
          <div className={`score-side ${hud.team === 'ct' ? 'mine' : ''}`}>
            <span className="score-team ct">CT</span>
            <span className="score-num">{hud.scoreCT}</span>
            <span className="score-alive">{hud.aliveCT}</span>
          </div>
          <div className="score-mid">
            <span className={`round-label ${hud.roundTime <= 20 ? 'time-low' : ''}`}>
              {clock(hud.roundTime)}
            </span>
            <span className="map-label">
              ROUND {hud.round} · FIRST TO {hud.roundLimit}
            </span>
          </div>
          <div className={`score-side right ${hud.team === 't' ? 'mine' : ''}`}>
            <span className="score-alive">{hud.aliveT}</span>
            <span className="score-num">{hud.scoreT}</span>
            <span className="score-team t">T</span>
          </div>
        </div>

        <div className="hud-actions">
          <button className="icon-btn" onClick={onMute} aria-label="Sound">
            {muted ? '🔇' : '🔊'}
          </button>
          <button className="icon-btn" onClick={onPause} aria-label="Pause">
            ❚❚
          </button>
        </div>
      </div>

      <div className="feed">
        {hud.feed.map((f) => (
          <div key={f.id} className={`feed-item feed-${f.team}`}>
            {f.text}
          </div>
        ))}
      </div>

      {hud.notice && (
        <div className="notice" key={hud.notice + hud.noticeSub}>
          <strong>{hud.notice}</strong>
          <span>{hud.noticeSub}</span>
        </div>
      )}

      {hud.phase === 'dead' && (
        <div className="dead-banner">
          <strong>ELIMINATED</strong>
          <span>{hud.spectating ? 'Spectating ' + hud.spectating : 'Your team fights on.'}</span>
        </div>
      )}

      {hud.phase === 'dead' && hud.spectating && (
        <div className="spectate-panel">
          <div className="spectate-title">
            SPECTATING <strong>{hud.spectating}</strong>
            <span className="spectate-mode">{hud.spectateMode === 'first' ? 'FIRST PERSON' : 'THIRD PERSON'}</span>
          </div>
          <div className="spectate-hint">E / LMB next · Q / RMB prev · V view</div>
          <div className="spectate-buttons">
            <button className="chip" onClick={onSpectatePrev}>◀ PREV</button>
            <button className="chip" onClick={onSpectateMode}>VIEW</button>
            <button className="chip" onClick={onSpectateNext}>NEXT ▶</button>
          </div>
        </div>
      )}

      <div className="ammo">
        <div className="ammo-name" style={{ color: spec.accent }}>
          <svg viewBox="0 0 24 24" className="wpn-icon" aria-hidden="true">
            <path d={spec.icon} fill="currentColor" />
          </svg>
          {hud.weapon} {hud.aiming ? '· ADS' : ''}
        </div>
        {hud.weaponId === 'knife' ? (
          <div className="ammo-row">
            <span className="ammo-mag ammo-melee">MELEE</span>
          </div>
        ) : (
          <div className="ammo-row">
            <span className={`ammo-mag ${hud.ammo === 0 ? 'ammo-empty' : ''}`}>{hud.ammo}</span>
            <span className="ammo-sep">/</span>
            <span className="ammo-reserve">{hud.reserve}</span>
          </div>
        )}
        {hud.reloading && <div className="ammo-hint">RELOADING…</div>}
        {!hud.reloading && hud.weaponId !== 'knife' && hud.ammo === 0 && <div className="ammo-hint">PRESS R</div>}
        <div className={`team-tag team-${hud.team}`}>
          {teamLabel(hud.team)} · {hud.mapName}
        </div>
      </div>

      <Scoreboard hud={hud} />
    </div>
  );
}
