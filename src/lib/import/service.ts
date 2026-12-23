import { useApp } from '../state';
import { all, ids, putMany } from '../db/local';
import { eloFrom } from '../coach/bots';
import { chesscomProfile, fetchChesscom, fetchLichess, lichessProfile, type NewGame } from './games';

export type Site = 'chesscom' | 'lichess';
export const SITE: Record<Site, string> = { chesscom: 'Chess.com', lichess: 'Lichess' };

/** Récupère les parties récentes qui ne sont pas encore dans l'app. */
export async function refreshGames(site: Site, max = 60): Promise<number> {
  const user = useApp.getState().profile[site];
  if (!user) return 0;
  const known = (await all('games')).filter((g) => g.source === site);
  const since = known.length ? Math.max(...known.map((g) => g.playedAt)) : undefined;
  const list = site === 'chesscom' ? await fetchChesscom(user, { max, since }) : await fetchLichess(user, { max, since });
  return addGames(list);
}

export async function addGames(list: NewGame[]): Promise<number> {
  const have = await ids('games');
  const fresh = list.filter((g) => !have.has(g.id));
  await putMany('games', fresh);
  return fresh.length;
}

/** Relie un nom d'utilisateur, règle le niveau du coach la première fois, puis importe. */
export async function linkSite(site: Site, user: string): Promise<{ name: string; added: number }> {
  const { profile, update } = useApp.getState();
  const { username, ratings } = await (site === 'chesscom' ? chesscomProfile(user) : lichessProfile(user));
  const first = !profile.chesscom && !profile.lichess;
  const r = ratings.rapid ?? ratings.blitz ?? ratings.daily ?? ratings.bullet;
  await update({
    [site]: username, onboarded: true,
    ...(first && r ? { settings: { ...profile.settings, coachLevel: site === 'chesscom' ? eloFrom(r) : Math.max(600, Math.min(2600, Math.round(r / 50) * 50)) } } : {}),
  });
  return { name: username, added: await refreshGames(site) };
}
