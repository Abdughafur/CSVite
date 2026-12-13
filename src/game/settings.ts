// Player settings, saved in localStorage.

export type Quality = 'low' | 'medium' | 'high';
export type CrosshairStyle = 'classic' | 'dot' | 'cross' | 'none';

export interface GameSettings {
  /** Mouse sensitivity multiplier. */
  sensitivity: number;
  /** Base field of view in degrees. */
  fov: number;
  master: number;
  sfx: number;
  ambient: number;
  quality: Quality;
  shadows: boolean;
  /** Resolution scale, 0.6 - 1. */
  resolution: number;
  crosshair: CrosshairStyle;
  showFps: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1,
  fov: 78,
  master: 0.9,
  sfx: 0.9,
  ambient: 0.45,
  quality: 'medium',
  shadows: false,
  resolution: 1,
  crosshair: 'classic',
  showFps: false,
};

const KEY = 'csvite.settings.v2';

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage can be off */
  }
}

export function pixelRatioFor(s: GameSettings, touch: boolean): number {
  const cap = touch ? 1.4 : s.quality === 'low' ? 1 : s.quality === 'medium' ? 1.5 : 2;
  const dpr = Math.min(window.devicePixelRatio || 1, cap);
  return Math.max(0.6, dpr * s.resolution);
}
