import type { HudState } from '../game/engine';
import type { TeamId } from '../game/weapons';

function Rows({ hud, team }: { hud: HudState; team: TeamId }) {
  const rows = hud.scores.filter((s) => s.team === team);
  return (
    <div className="sb-team">
      <div className={`sb-head sb-${team}`}>
        <span>{team === 'ct' ? 'COUNTER-TERRORISTS' : 'TERRORISTS'}</span>
        <span>{team === 'ct' ? hud.scoreCT : hud.scoreT}</span>
      </div>
      <div className="sb-row sb-labels">
        <span>PLAYER</span>
        <span>K</span>
        <span>D</span>
      </div>
      <div className="sb-list">
        {rows.map((r) => (
          <div key={r.team + r.name} className={`sb-row ${r.isPlayer ? 'sb-me' : ''} ${r.alive ? '' : 'sb-dead'}`}>
            <span>
              <i className={`alive-dot ${r.alive ? 'on' : ''}`} />
              {r.name}
            </span>
            <span>{r.kills}</span>
            <span>{r.deaths}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Scoreboard({ hud }: { hud: HudState }) {
  if (!hud.showScores) return null;
  const ct = hud.scores.filter((s) => s.team === 'ct').length;
  const t = hud.scores.filter((s) => s.team === 't').length;
  return (
    <div className="scores">
      <div className="scores-title">
        SCOREBOARD · ROUND {hud.round} · FIRST TO {hud.roundLimit}
      </div>
      <div className="scores-body">
        {ct > 0 && <Rows hud={hud} team="ct" />}
        {t > 0 && <Rows hud={hud} team="t" />}
      </div>
    </div>
  );
}
