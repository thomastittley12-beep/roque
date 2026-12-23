import type { Color } from '../chess/core';
import type { Cls } from '../review/classes';
import type { Review, PhaseStat } from '../review/analyze';
import type { Tag } from '../chess/explain';

export type Table = 'profile' | 'games' | 'reviews' | 'attempts' | 'cards' | 'runs';

export interface Row {
  id: string;
  updatedAt: number;
  /** 1 tant que la ligne n'a pas été envoyée au compte. */
  dirty?: 0 | 1;
  deleted?: boolean;
}

export type Source = 'chesscom' | 'lichess' | 'pgn' | 'coach' | 'bot' | 'finale' | 'ami';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily' | 'classical';

export interface GameSummary {
  accuracy: { white: number; black: number };
  counts: { white: Partial<Record<Cls, number>>; black: Partial<Record<Cls, number>> };
  phases: { white: PhaseStat[]; black: PhaseStat[] };
  /** Causes de tes erreurs. */
  tags: Partial<Record<Tag, number>>;
  rating: { white: number; black: number };
  opening?: { eco: string; name: string };
  moves: number;
}

export interface GameRow extends Row {
  source: Source;
  url?: string;
  pgn: string;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  me: Color | null;
  playedAt: number;
  timeClass?: TimeClass;
  timeControl?: string;
  end?: string;
  /** Précision affichée par le site d'origine, quand il la donne. */
  siteAccuracy?: { white: number; black: number };
  summary?: GameSummary;
}

export interface ReviewRow extends Row { review: Review }

export type PuzzleMode = 'classe' | 'jour' | 'perso' | 'rush' | 'battle' | 'erreur';
export interface AttemptRow extends Row {
  puzzleId: string;
  mode: PuzzleMode;
  ok: boolean;
  ms: number;
  puzzleRating: number;
  delta: number;
  ratingAfter: number;
  themes: string[];
  at: number;
}

export interface CardRow extends Row {
  kind: 'erreur' | 'ouverture';
  /** Position à jouer. */
  fen: string;
  /** Coups acceptés, en UCI. */
  solution: string[];
  /** Tout ce qui sert à l'affichage : coup joué, explication, ligne d'ouverture. */
  info: {
    played?: string; text?: string; gameId?: string; ply?: number; prev?: string; tags?: Tag[]; best?: string[];
    course?: string; line?: string; depth?: number; me?: Color;
  };
  srs: { due: number; stability: number; difficulty: number; reps: number; lapses: number; state: number; last?: number; steps: number };
}

export type RunMode = 'rush3' | 'rush5' | 'survie' | 'battle' | 'vision' | 'finale';
export interface RunRow extends Row {
  mode: RunMode;
  score: number;
  at: number;
  detail: Record<string, unknown>;
}

export type Notation = 'figurine' | 'francais' | 'anglais';
export interface Settings {
  theme: 'sombre' | 'clair' | 'auto';
  board: string;
  pieces: string;
  notation: Notation;
  sounds: boolean;
  voice: boolean;
  /** Profondeur de l'analyse des parties. */
  analysis: 'rapide' | 'standard' | 'profonde';
  evalBar: boolean;
  suggestions: boolean;
  threats: boolean;
  coachLevel: number;
  coords: boolean;
}

export interface ProfileRow extends Row {
  pseudo?: string;
  chesscom?: string;
  lichess?: string;
  puzzle: { rating: number; rd: number; vol: number; peak: number };
  settings: Settings;
  createdAt: number;
  onboarded?: boolean;
}

export interface Tables {
  profile: ProfileRow;
  games: GameRow;
  reviews: ReviewRow;
  attempts: AttemptRow;
  cards: CardRow;
  runs: RunRow;
}
