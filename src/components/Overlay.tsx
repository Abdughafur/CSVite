import type { HudState } from '../game/engine';
import { TEAMS } from '../game/weapons';

interface Props {
  hud: HudState;
  touch: boolean;
  muted: boolean;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onSettings: () => void;
  onTouch: (v: boolean) => void;
  onMute: () => void;
}

function ResultTable({ hud }: { hud: HudState }) {
  const rows = hud.scores.slice().sort((a, b) => b.kills - a.kills || a.deaths - b.deaths).slice(0, 6);
  return (
    <div className="result-table">
      {rows.map((r) => (
        <div key={r.team + r.name} className={`result-row ${r.isPlayer ? 'me' : ''}`}>
          <span className={`r-team r-${r.team}`}>{TEAMS[r.team].short}</span>
          <span className="r-name">{r.name}</span>
          <span className="r-kd">
            {r.kills} / {r.deaths}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Overlay({
  hud,
  touch,
  muted,
  onResume,
  onRestart,
  onMenu,
  onSettings,
  onTouch,
  onMute,
}: Props) {
  if (hud.phase !== 'paused' && hud.phase !== 'matchEnd') return null;

  const matchOver = hud.phase === 'matchEnd';
  const win = hud.winner === hud.team;
  const me = hud.scores.find((s) => s.isPlayer);

  return (
    <div className="overlay">
      <div className={`menu-panel ${matchOver ? 'results-panel' : 'small'}`}>
        {matchOver ? (
          <>
            <h2 className={win ? 'win-text' : 'lose-text'}>{win ? 'VICTORY' : 'DEFEAT'}</h2>
            <p className="sub-text">
              {TEAMS[hud.team].name} {hud.team === 'ct' ? hud.scoreCT : hud.scoreT} : {hud.team === 'ct' ? hud.scoreT : hud.scoreCT}{' '}
              {TEAMS[hud.team === 'ct' ? 't' : 'ct'].name}
            </p>
            <div className="dead-stats">
              <div><span>{me?.kills ?? 0}</span><small>kills</small></div>
              <div><span>{hud.round}</span><small>rounds</small></div>
              <div><span>{me?.deaths ?? 0}</span><small>deaths</small></div>
              <div><span>{hud.totalBots}</span><small>bots</small></div>
            </div>
            <ResultTable hud={hud} />
            <button className="btn btn-primary" onClick={onRestart}>REMATCH</button>
            <button className="btn" onClick={onSettings}>SETTINGS</button>
            <button className="btn btn-ghost" onClick={onMenu}>MAIN MENU</button>
          </>
        ) : (
          <>
            <h2>PAUSED</h2>
            <p className="sub-text">
              {hud.mapName} · Round {hud.round} · {hud.scoreCT} : {hud.scoreT}
            </p>
            <button className="btn btn-primary" onClick={onResume}>RESUME</button>
            <button className="btn" onClick={onRestart}>RESTART MATCH</button>
            <button className="btn" onClick={onSettings}>SETTINGS</button>
            <button className="btn btn-ghost" onClick={onMenu}>MAIN MENU</button>
            <div className="menu-toggles">
              <button className={`chip ${touch ? 'chip-on' : ''}`} onClick={() => onTouch(!touch)}>
                {touch ? 'Touch: ON' : 'Touch: OFF'}
              </button>
              <button className={`chip ${muted ? '' : 'chip-on'}`} onClick={onMute}>
                {muted ? 'Sound: OFF' : 'Sound: ON'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
