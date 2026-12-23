import type { ReactNode } from 'react';
import { hasSession } from '../lib/db/account';
import { useFriends } from '../lib/friends/store';
import { useApp } from '../lib/state';
import { Sign } from './Sign';
import { Button, Coach, Empty, Page } from './ui';

/** Écran réservé aux comptes : sans compte, on propose d'en créer un sur place, puis la suite s'affiche. */
export function Gate({ title, intro, children }: { title: string; intro: ReactNode; children: (me: string) => ReactNode }) {
  const session = useApp((s) => s.session);
  const checked = useApp((s) => s.checked);
  const me = useFriends((s) => s.me);
  if (session) return me === session.userId ? children(me) : <div className="page" />;
  if (!checked) return <div className="page" />;
  return (
    <Page title={title} parent="/jouer">
      {hasSession()
        ? <Empty mood="inquiet" title="Pas de connexion" action={<Button kind="go" onClick={() => location.reload()}>Réessayer</Button>}>Je n’arrive pas à ouvrir ton compte. Vérifie ta connexion Internet.</Empty>
        : <><Coach mood="content">{intro}</Coach><Sign /></>}
    </Page>
  );
}
