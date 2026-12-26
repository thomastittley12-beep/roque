import { useState, type FormEvent } from 'react';
import { CloudCheck, CloudOff, Download, KeyRound, LogOut, RefreshCw, Trash2, Users } from 'lucide-react';
import { FriendFace } from '../components/BotFace';
import { Sign } from '../components/Sign';
import { Button, Coach, Page, Sheet } from '../components/ui';
import { atMost, changePassword, deleteAccount } from '../lib/db/account';
import { TABLES, all, unsent } from '../lib/db/local';
import { plural } from '../lib/format';
import { stopFriends, useName } from '../lib/friends/store';
import { go } from '../lib/router';
import { freeData, startOver, syncNow, toast, useApp } from '../lib/state';

export function Account() {
  const session = useApp((s) => s.session);
  return (
    <Page title="Compte" parent="/">
      {session ? <Connected /> : (
        <>
          <Coach mood="content">Ton compte garde tes parties, tes erreurs et ton classement, sur tous tes appareils. C’est aussi lui qui te permet de jouer contre tes amis.</Coach>
          <Sign onDone={() => go('/', true)} />
        </>
      )}
    </Page>
  );
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Connected() {
  const name = useName();
  const sync = useApp((s) => s.sync);
  const [sheet, setSheet] = useState<'mdp' | 'supprimer'>();
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    // Un serveur qui ne répond pas ne doit pas empêcher de partir.
    await atMost(10_000, syncNow());
    const left = await unsent();
    if (left && !confirm(`${plural(left, 'élément n’est', 'éléments ne sont')} pas encore sur ton compte. Te déconnecter les effacerait. Continuer ?`)) { setBusy(false); return; }
    stopFriends();
    useApp.setState({ session: undefined });
    await startOver();
  };
  const status = { local: 'En attente', envoi: 'Synchronisation…', ok: 'Tout est à jour', attente: 'Hors ligne, je réessaierai', erreur: 'La synchronisation a échoué' }[sync.status];
  return (
    <>
      <section className="card who">
        <FriendFace name={name} size={52} />
        <span className="row-main"><b>{name}</b><small className="with-icon">{sync.status === 'erreur' || sync.status === 'attente' ? <CloudOff size={16} color="var(--bad)" /> : <CloudCheck size={16} color="var(--ok)" />}{status}</small></span>
        <Button icon={<RefreshCw size={18} className={sync.status === 'envoi' ? 'spin' : ''} />} disabled={sync.status === 'envoi'} onClick={() => void syncNow()}>Actualiser</Button>
      </section>
      {sync.error && <p className="err">{sync.error}</p>}
      <div className="list acts">
        <button type="button" className="row" onClick={() => go('/amis')}><span className="row-icon"><Users size={22} /></span><span className="row-main"><b>Mes amis</b><small>Ils te trouvent par ton pseudo</small></span></button>
        <button type="button" className="row" onClick={() => void exportAll()}><span className="row-icon"><Download size={22} /></span><span className="row-main"><b>Exporter mes données</b><small>Un fichier JSON avec tout ce que l’app sait</small></span></button>
        <button type="button" className="row" onClick={() => setSheet('mdp')}><span className="row-icon"><KeyRound size={22} /></span><span className="row-main"><b>Changer de mot de passe</b></span></button>
        <button type="button" className="row" disabled={busy} onClick={() => void leave()}><span className="row-icon"><LogOut size={22} /></span><span className="row-main"><b>{busy ? 'Un instant…' : 'Me déconnecter'}</b><small>Efface aussi les données de cet appareil</small></span></button>
        <button type="button" className="row" onClick={() => setSheet('supprimer')}><span className="row-icon"><Trash2 size={22} color="var(--bad)" /></span><span className="row-main"><b>Supprimer mon compte</b></span></button>
      </div>
      {sheet === 'mdp' && <Password onClose={() => setSheet(undefined)} />}
      {sheet === 'supprimer' && <Delete onClose={() => setSheet(undefined)} />}
    </>
  );
}

function Password({ onClose }: { onClose: () => void }) {
  const [old, setOld] = useState('');
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(undefined);
    try { await changePassword(old, v); toast('Mot de passe changé', 'ok'); onClose(); } catch (x) { setError(message(x)); setBusy(false); }
  };
  return (
    <Sheet title="Changer de mot de passe" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Mot de passe actuel<input type="password" value={old} onChange={(e) => setOld(e.target.value)} autoComplete="current-password" maxLength={72} /></label>
        <label>Nouveau mot de passe<input type="password" value={v} onChange={(e) => setV(e.target.value)} autoComplete="new-password" maxLength={72} /></label>
        {error && <p className="err" role="alert">{error}</p>}
        <Button kind="go" big wide type="submit" disabled={busy || !old}>{busy ? 'Un instant…' : 'Enregistrer'}</Button>
      </form>
    </Sheet>
  );
}

function Delete({ onClose }: { onClose: () => void }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(undefined);
    try { await deleteAccount(v); await freeData(); useApp.setState({ session: undefined, sync: { status: 'local' } }); toast('Compte supprimé'); onClose(); } catch (x) { setError(message(x)); setBusy(false); }
  };
  return (
    <Sheet title="Supprimer ton compte ?" onClose={onClose}>
      <form className="form" onSubmit={run}>
        <p>Tes données en ligne seront effacées pour de bon. Celles de cet appareil restent.</p>
        <label>Mot de passe<input type="password" value={v} onChange={(e) => setV(e.target.value)} autoComplete="current-password" maxLength={72} /></label>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="btns"><Button onClick={onClose}>Annuler</Button><Button kind="danger" type="submit" disabled={busy || !v}>Supprimer</Button></div>
      </form>
    </Sheet>
  );
}

async function exportAll() {
  const data = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await all(t)])));
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `roque-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
