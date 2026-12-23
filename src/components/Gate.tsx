import type { ReactNode } from 'react';
import { useFriends } from '../lib/friends/store';
import { useApp } from '../lib/state';
import { Sign } from './Sign';
import { Coach, Page } from './ui';

/** Écran réservé aux comptes : sans compte, on propose d'en créer un sur place, puis la suite s'affiche. */
export function Gate({ title, intro, children }: { title: string; intro: ReactNode; children: (me: string) => ReactNode }) {
  const session = useApp((s) => s.session);
  const me = useFriends((s) => s.me);
  if (session) return me === session.userId ? children(me) : <div className="page" />;
  return (
    <Page title={title} parent="/jouer">
      <Coach mood="content">{intro}</Coach>
      <Sign />
    </Page>
  );
}
