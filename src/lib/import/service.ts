import { useApp } from '../state';
import { all, ids, putMany } from '../db/local';
import { fetchChesscom, fetchLichess, type NewGame } from './games';

/** Récupère les parties récentes qui ne sont pas encore dans l'app. */
export async function refreshGames(site: 'chesscom' | 'lichess', max = 60): Promise<number> {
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
