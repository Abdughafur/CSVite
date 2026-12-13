interface Props {
  touch: boolean;
  onTouch: (v: boolean) => void;
  onNewGame: () => void;
  onSettings: () => void;
}

export function Menu({ touch, onTouch, onNewGame, onSettings }: Props) {
  return (
    <div className="menu-screen">
      <div className="menu-panel main-panel">
        <div className="brand">
          <span className="brand-cs">CS</span>
          <span className="brand-vite">VITE</span>
        </div>
        <div className="tag">CLASSIC 3D TACTICAL SHOOTER</div>

        <div className="main-actions">
          <button className="btn btn-primary" onClick={onNewGame}>
            NEW GAME
          </button>
          <button className="btn" onClick={onSettings}>
            SETTINGS
          </button>
          <button className={`chip ${touch ? 'chip-on' : ''}`} onClick={() => onTouch(!touch)}>
            {touch ? 'Touch controls: ON' : 'Touch controls: OFF'}
          </button>
        </div>

        <div className="keys">
          <span><b>WASD</b> move</span>
          <span><b>Mouse</b> aim</span>
          <span><b>LMB</b> fire</span>
          <span><b>RMB</b> aim down sights</span>
          <span><b>Space</b> jump</span>
          <span><b>C</b> crouch</span>
          <span><b>Shift</b> sprint</span>
          <span><b>R</b> reload</span>
          <span><b>1-5 / Q</b> weapons</span>
          <span><b>Tab</b> scoreboard</span>
          <span><b>Esc</b> pause</span>
          <span><b>E / Q</b> spectate next / prev</span>
          <span><b>V</b> spectate view</span>
          <span><b>Touch</b> stick + drag</span>
        </div>

        <div className="menu-foot">Counter-Terrorists vs Terrorists · Desert &amp; Factory</div>
      </div>
    </div>
  );
}
