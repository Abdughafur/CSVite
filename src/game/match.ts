import type { MapId } from './maps';
import type { TeamId } from './weapons';

export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';

export interface MatchConfig {
  map: MapId;
  team: TeamId;
  /** Bots in the match, human player NOT included. 1 - 99. */
  botCount: number;
  /** Rounds needed to win the match. */
  rounds: number;
  /** Seconds in one round. */
  roundTime: number;
  difficulty: Difficulty;
}

export const MIN_BOTS = 1;
export const MAX_BOTS = 99;

export const DEFAULT_MATCH: MatchConfig = {
  map: 'desert',
  team: 'ct',
  botCount: 9,
  rounds: 5,
  roundTime: 120,
  difficulty: 'normal',
};

export const DIFFICULTY: Record<Difficulty, { label: string; skill: number; reaction: number; aim: number }> = {
  easy: { label: 'Easy', skill: 0.34, reaction: 0.62, aim: 1.85 },
  normal: { label: 'Normal', skill: 0.52, reaction: 0.4, aim: 1.35 },
  hard: { label: 'Hard', skill: 0.68, reaction: 0.26, aim: 1.0 },
  expert: { label: 'Expert', skill: 0.82, reaction: 0.16, aim: 0.78 },
};

export function clampBots(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_MATCH.botCount;
  return Math.max(MIN_BOTS, Math.min(MAX_BOTS, Math.round(n)));
}

/** CT bots use floor(n/2), T bots use ceil(n/2). */
export function splitBots(botCount: number): { ct: number; t: number } {
  const n = clampBots(botCount);
  return { ct: Math.floor(n / 2), t: Math.ceil(n / 2) };
}

/** Team populations including the human player. */
export function teamPopulations(cfg: MatchConfig): { ct: number; t: number } {
  const bots = splitBots(cfg.botCount);
  return {
    ct: bots.ct + (cfg.team === 'ct' ? 1 : 0),
    t: bots.t + (cfg.team === 't' ? 1 : 0),
  };
}
