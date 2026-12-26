import { parseGame, type Color } from '../chess/core';
import { hashEpd } from '../chess/hash';
import type { GameRow, TimeClass } from '../db/types';

export type NewGame = Omit<GameRow, 'updatedAt' | 'dirty'>;
export class ImportError extends Error {
  /** Vrai quand c'est le site qui ne répond pas : coller une partie reste possible. */
  down = false;
}
const siteDown = (url: string, why: string): ImportError => {
  const e = new ImportError(`${url.includes('chess.com') ? 'Chess.com' : 'Lichess'} ${why}`);
  e.down = true;
  return e;
};

const fold = (s?: string) => (s ?? '').trim().toLowerCase();
const result = (r?: string): GameRow['result'] => (r === '1-0' || r === '0-1' || r === '1/2-1/2' ? r : '*');

async function json(url: string, headers?: Record<string, string>): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(url, { headers, signal: AbortSignal.timeout?.(30_000) });
  } catch {
    throw siteDown(url, 'ne répond pas. Vérifie ta connexion, puis réessaie.');
  }
  if (r.status === 404) throw new ImportError("Ce nom d'utilisateur n'existe pas.");
  if (r.status === 429) throw new ImportError('Trop de demandes à la suite. Réessaie dans une minute.');
  if (!r.ok) throw siteDown(url, `a répondu avec une erreur (${r.status}). Réessaie dans un instant.`);
  return r;
}

interface ChesscomGame {
  url: string; pgn?: string; uuid?: string; rules: string; time_class: TimeClass; time_control: string; end_time: number;
  accuracies?: { white: number; black: number };
  white: { username: string; rating: number; result: string };
  black: { username: string; rating: number; result: string };
}

const ENDS: Record<string, string> = {
  checkmated: 'échec et mat', resigned: 'abandon', timeout: 'temps écoulé', abandoned: 'partie abandonnée', stalemate: 'pat', agreed: 'nulle par accord',
  repetition: 'répétition', insufficient: 'matériel insuffisant', '50move': 'règle des 50 coups', timevsinsufficient: 'temps contre matériel insuffisant',
};

export function fromChesscom(g: ChesscomGame, user: string): NewGame | undefined {
  if (g.rules !== 'chess' || !g.pgn) return undefined;
  const me: Color | null = fold(g.white.username) === fold(user) ? 'white' : fold(g.black.username) === fold(user) ? 'black' : null;
  const res = g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2';
  const why = g.white.result === 'win' ? g.black.result : g.white.result;
  return {
    id: `cc-${g.uuid ?? g.url.split('/').pop()}`,
    source: 'chesscom', url: g.url, pgn: g.pgn,
    white: g.white.username, black: g.black.username, whiteElo: g.white.rating, blackElo: g.black.rating,
    result: res, me, playedAt: g.end_time * 1000, timeClass: g.time_class, timeControl: g.time_control,
    end: ENDS[why], siteAccuracy: g.accuracies,
  };
}

export async function chesscomProfile(user: string): Promise<{ username: string; ratings: Partial<Record<TimeClass, number>> }> {
  const u = encodeURIComponent(fold(user));
  const p = await (await json(`https://api.chess.com/pub/player/${u}`)).json();
  const s = await (await json(`https://api.chess.com/pub/player/${u}/stats`)).json().catch(() => ({}));
  const ratings: Partial<Record<TimeClass, number>> = {};
  for (const k of ['bullet', 'blitz', 'rapid', 'daily'] as const) {
    const r = s[`chess_${k}`]?.last?.rating;
    if (r) ratings[k] = r;
  }
  const username = String(p.url ?? '').split('/').pop() || p.username;
  return { username, ratings };
}

export async function lichessProfile(user: string): Promise<{ username: string; ratings: Partial<Record<TimeClass, number>> }> {
  const p = await (await json(`https://lichess.org/api/user/${encodeURIComponent(user.trim())}`)).json();
  const of = (k: string): number | undefined => (p.perfs?.[k]?.games ? p.perfs[k].rating : undefined);
  return { username: p.username, ratings: { bullet: of('bullet'), blitz: of('blitz'), rapid: of('rapid'), classical: of('classical'), daily: of('correspondence') } };
}

/** Dernières parties, du mois le plus récent au plus ancien. */
export async function fetchChesscom(user: string, o: { max?: number; since?: number; onProgress?: (n: number) => void } = {}): Promise<NewGame[]> {
  const max = o.max ?? 50;
  const u = encodeURIComponent(fold(user));
  const { archives } = (await (await json(`https://api.chess.com/pub/player/${u}/games/archives`)).json()) as { archives: string[] };
  const out: NewGame[] = [];
  for (const url of archives.reverse().slice(0, 24)) {
    if (!url.startsWith('https://api.chess.com/')) continue;
    let games: ChesscomGame[];
    try {
      ({ games } = (await (await json(url)).json()) as { games: ChesscomGame[] });
    } catch (e) {
      // Un vieux mois illisible ne fait pas perdre les parties récentes.
      if (out.length && !o.since) return out;
      throw e;
    }
    for (const g of games.reverse()) {
      const row = fromChesscom(g, user);
      if (!row) continue;
      if (o.since && row.playedAt <= o.since) return out;
      out.push(row);
      if (out.length >= max) return out;
    }
    o.onProgress?.(out.length);
  }
  return out;
}

interface LichessGame {
  id: string; variant: string; speed: string; createdAt: number; lastMoveAt: number; status: string; winner?: Color; pgn: string;
  players: Record<Color, { user?: { name: string }; rating?: number; aiLevel?: number; analysis?: { accuracy?: number } }>;
}
const LSTATUS: Record<string, string> = { mate: 'échec et mat', resign: 'abandon', outoftime: 'temps écoulé', timeout: 'partie abandonnée', stalemate: 'pat', draw: 'nulle' };

export function fromLichess(g: LichessGame, user: string): NewGame | undefined {
  if (g.variant !== 'standard' || !g.pgn) return undefined;
  const name = (c: Color) => g.players[c].user?.name ?? (g.players[c].aiLevel ? `Stockfish niveau ${g.players[c].aiLevel}` : 'Anonyme');
  const me: Color | null = fold(name('white')) === fold(user) ? 'white' : fold(name('black')) === fold(user) ? 'black' : null;
  const speed = g.speed === 'ultraBullet' ? 'bullet' : g.speed === 'correspondence' ? 'daily' : g.speed;
  const acc = [g.players.white.analysis?.accuracy, g.players.black.analysis?.accuracy];
  return {
    id: `li-${g.id}`, source: 'lichess', url: `https://lichess.org/${g.id}`, pgn: g.pgn,
    white: name('white'), black: name('black'), whiteElo: g.players.white.rating, blackElo: g.players.black.rating,
    result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2',
    me, playedAt: g.lastMoveAt || g.createdAt, timeClass: speed as TimeClass, end: LSTATUS[g.status],
    siteAccuracy: acc[0] !== undefined && acc[1] !== undefined ? { white: acc[0], black: acc[1] } : undefined,
  };
}

export async function fetchLichess(user: string, o: { max?: number; since?: number } = {}): Promise<NewGame[]> {
  const q = new URLSearchParams({ max: String(o.max ?? 50), pgnInJson: 'true', clocks: 'true', accuracy: 'true' });
  if (o.since) q.set('since', String(o.since + 1));
  const r = await json(`https://lichess.org/api/games/user/${encodeURIComponent(user.trim())}?${q}`, { Accept: 'application/x-ndjson' });
  return (await r.text()).split('\n').filter(Boolean).flatMap((l) => fromLichess(JSON.parse(l) as LichessGame, user) ?? []);
}

/** Coupe un texte, sans casser un caractère en deux. */
const clip = (s: string, max: number): string => [...s].slice(0, max).join('');

/**
 * Parties collées ou lues dans un fichier PGN. `names` sert à te reconnaître.
 * Tout est ramené aux tailles que le compte accepte : une seule partie refusée bloquerait l'envoi de toutes les autres.
 */
export function fromPgn(text: string, names: string[] = []): { games: NewGame[]; errors: number } {
  const games: NewGame[] = [];
  let errors = 0;
  // La base refuse un caractère nul ou un demi-caractère (\p{Cs}).
  // Une seule ligne vide est cherchée à la fois : avec « \s* », quelques milliers de lignes vides figeaient l'app.
  const blocks = text.replace(/[\r\0\p{Cs}]/gu, '').split(/\n[ \t]*\n(?=[ \t]*\[Event )/).map((b) => b.trim()).filter(Boolean);
  for (const b of blocks) {
    try {
      const g = b.length <= 60_000 ? parseGame(b) : undefined;
      if (!g?.plies.length) { errors++; continue; }
      const h = g.headers;
      const elo = (k: string) => { const n = Number(h[k]); return Number.isInteger(n) && n > 0 && n < 10_000 ? n : undefined; };
      const white = clip(h.White && h.White !== '?' ? h.White : 'Blancs', 80);
      const black = clip(h.Black && h.Black !== '?' ? h.Black : 'Noirs', 80);
      const link = h.Link ?? h.Site ?? '';
      const mine = names.map(fold).filter(Boolean);
      const date = (h.UTCDate ?? h.Date ?? '').replace(/\./g, '-');
      const at = Date.parse(`${date}T${h.UTCTime ?? '12:00:00'}Z`);
      games.push({
        id: `pgn-${hashEpd(`${white}|${black}|${date}|${g.plies.map((p) => p.uci).join(' ')}`)}`,
        source: 'pgn', url: /^https:\/\//.test(link) && link.length <= 300 ? link : undefined,
        pgn: b, white, black, whiteElo: elo('WhiteElo'), blackElo: elo('BlackElo'), result: result(h.Result),
        me: mine.includes(fold(white)) ? 'white' : mine.includes(fold(black)) ? 'black' : null,
        playedAt: Number.isFinite(at) ? at : Date.now(), timeControl: h.TimeControl && clip(h.TimeControl, 40),
      });
    } catch {
      errors++;
    }
  }
  return { games, errors };
}

