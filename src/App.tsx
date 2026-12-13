import { useEffect, useRef, useState } from 'react';
import { GameEngine, EMPTY_HUD, type HudState } from './game/engine';
import { DEFAULT_MATCH, type MatchConfig } from './game/match';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type GameSettings } from './game/settings';
import { Menu } from './components/Menu';
import { NewGame } from './components/NewGame';
import { SettingsPanel } from './components/SettingsPanel';
import { Hud } from './components/Hud';
import { Overlay } from './components/Overlay';
import { TouchControls } from './components/TouchControls';

type Screen = 'main' | 'config' | 'settings';

function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const small = Math.min(window.innerWidth, window.innerHeight) < 760;
  const hasTouch = (navigator.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window;
  return coarse || (hasTouch && small);
}

export default function App() {
  const viewRef = useRef<HTMLCanvasElement | null>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const [hud, setHud] = useState<HudState>(EMPTY_HUD);
  const [touch, setTouch] = useState<boolean>(() => isTouchDevice());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [config, setConfig] = useState<MatchConfig>({ ...DEFAULT_MATCH });
  const [screen, setScreen] = useState<Screen>('main');

  useEffect(() => {
    const view = viewRef.current;
    const hudCanvas = hudCanvasRef.current;
    if (!view || !hudCanvas) return;
    const game = new GameEngine(view, hudCanvas, setHud);
    setEngine(game);
    game.start();

    const onResize = () => game.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      game.destroy();
    };
  }, []);

  useEffect(() => {
    engine?.setTouchMode(touch);
  }, [engine, touch]);

  useEffect(() => {
    engine?.applySettings(settings);
    saveSettings(settings);
  }, [engine, settings]);

  const muted = settings.master === 0;
  const toggleMute = () =>
    setSettings((s) => ({ ...s, master: s.master === 0 ? 0.9 : 0 }));

  const startMatch = () => {
    engine?.startMatch(config);
    setScreen('main');
  };

  const patchSettings = (patch: Partial<GameSettings>) => setSettings((s) => ({ ...s, ...patch }));

  const inMenu = hud.phase === 'menu';

  return (
    <div className="game-root">
      <canvas ref={viewRef} className="view-canvas" />
      <canvas ref={hudCanvasRef} className="hud-canvas" />

      {!inMenu && (
        <Hud
          hud={hud}
          muted={muted}
          showFps={settings.showFps}
          touch={touch}
          onMute={toggleMute}
          onPause={() => engine?.pause()}
          onSpectateNext={() => engine?.cycleSpectate(1)}
          onSpectatePrev={() => engine?.cycleSpectate(-1)}
          onSpectateMode={() => engine?.toggleSpectateMode()}
        />
      )}

      {engine && (
        <TouchControls
          engine={engine}
          visible={touch && hud.phase === 'playing'}
          weaponId={hud.weaponId}
        />
      )}

      {inMenu && screen === 'main' && (
        <Menu
          touch={touch}
          onTouch={setTouch}
          onNewGame={() => setScreen('config')}
          onSettings={() => setScreen('settings')}
        />
      )}

      {inMenu && screen === 'config' && (
        <NewGame
          config={config}
          onChange={setConfig}
          onStart={startMatch}
          onBack={() => setScreen('main')}
        />
      )}

      {inMenu && screen === 'settings' && (
        <SettingsPanel
          settings={settings}
          onChange={patchSettings}
          onBack={() => setScreen('main')}
          onReset={() => setSettings({ ...DEFAULT_SETTINGS })}
        />
      )}

      <Overlay
        hud={hud}
        touch={touch}
        muted={muted}
        onResume={() => engine?.resume()}
        onRestart={() => engine?.restartMatch()}
        onMenu={() => {
          engine?.quitToMenu();
          setScreen('main');
        }}
        onSettings={() => {
          engine?.quitToMenu();
          setScreen('settings');
        }}
        onTouch={setTouch}
        onMute={toggleMute}
      />
    </div>
  );
}
