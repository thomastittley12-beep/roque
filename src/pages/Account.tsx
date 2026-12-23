import { useState, type FormEvent } from 'react';
import { CloudCheck, CloudOff, Download, KeyRound, LogOut, RefreshCw, Trash2 } from 'lucide-react';
import { Button, Coach, Page, Segmented, Sheet } from '../components/ui';
import { changePassword, deleteAccount, signIn, signOut, signUp } from '../lib/db/account';
import { TABLES, all, dirtyRows, touchAll, wipe } from '../lib/db/local';
import { plural } from '../lib/format';
import { go } from '../lib/router';
import { syncNow, toast, useApp } from '../lib/state';

export function Account() {
  const session = useApp((s) => s.session);
  return <Page title="Compte" parent="/">{session ? <Connected /> : <Sign />}</Page>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Sign() {
  const update = useApp((s) => s.update);
  const onboarded = useApp((s) => s.profile.onboarded);
  const [mode, setMode] = useState<'creer' | 'entrer'>('creer');
  const [pseudo, setPseudo] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^[a-zA-Z0-9_-]{3,20}$/.test(pseudo.trim())) { setError('Le pseudo doit avoir de 3 à 20 caractères : lettres sans accent, chiffres, tiret ou soulignement.'); return; }
    if (password.length < 8) { setError('Choisis un mot de passe d’au moins 8 caractères.'); return; }
    setBusy(true); setError(undefined);
    try {
      const s = await (mode === 'creer' ? signUp : signIn)(pseudo, password);
      // Ce qui est déjà sur l'appareil part vers le compte.
      await touchAll();
      useApp.setState({ session: s });
      if (mode === 'creer') await update({ pseudo: pseudo.trim(), onboarded: true });
      await syncNow();
      if (!onboarded) await update({ onboarded: true });
      toast(mode === 'creer' ? 'Compte créé' : 'Te revoilà !', 'ok');
      go('/', true);
    } catch (x) { setError(message(x)); setBusy(false); }
  };
  return (
    <>
      <Coach mood="content">Un compte garde tes parties, tes erreurs et ton classement, et les retrouve sur tous tes appareils. L’app marche très bien sans.</Coach>
      <Segmented label="Action" value={mode} onChange={(m) => { setMode(m); setError(undefined); }} options={[{ value: 'creer', label: 'Créer un compte' }, { value: 'entrer', label: 'Me connecter' }]} />
      <form className="form" onSubmit={submit}>
        <label>Pseudo<input value={pseudo} onChange={(e) => setPseudo(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} /></label>
        <label>Mot de passe<input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'creer' ? 'new-password' : 'current-password'} maxLength={72} /></label>
        <button type="button" className="link" onClick={() => setShow(!show)}>{show ? 'Cacher' : 'Afficher'} le mot de passe</button>
        {error && <p className="err" role="alert">{error}</p>}
        <Button kind="go" big wide type="submit" disabled={busy}>{busy ? 'Un instant…' : mode === 'creer' ? 'Créer mon compte' : 'Me connecter'}</Button>
        {mode === 'creer' && <p><small>Je ne te demande pas ton courriel, donc un mot de passe oublié ne se récupère pas. Laisse ton téléphone l’enregistrer.</small></p>}
      </form>
    </>
  );
}

function Connected() {
  const session = useApp((s) => s.session)!;
  const sync = useApp((s) => s.sync);
  const [sheet, setSheet] = useState<'mdp' | 'supprimer'>();
  const [busy, setBusy] = useState(false);
  const leave = async () => {
    setBusy(true);
    await syncNow();
    const left = (await Promise.all(TABLES.map((t) => dirtyRows(t)))).reduce((n, r) => n + r.length, 0);
    if (left && !confirm(`${plural(left, 'élément n’est', 'éléments ne sont')} pas encore sur ton compte. Te déconnecter les effacerait. Continuer ?`)) { setBusy(false); return; }
    await signOut();
    await wipe();
    location.hash = '/';
    location.reload();
  };
  const status = { local: 'En attente', envoi: 'Synchronisation…', ok: 'Tout est à jour', attente: 'Hors ligne, je réessaierai', erreur: 'La synchronisation a échoué' }[sync.status];
  return (
    <>
      <section className="card who">
        {sync.status === 'erreur' || sync.status === 'attente' ? <CloudOff size={30} color="var(--bad)" /> : <CloudCheck size={30} color="var(--ok)" />}
        <span className="row-main"><b>{session.pseudo}</b><small>{status}</small></span>
        <Button icon={<RefreshCw size={18} className={sync.status === 'envoi' ? 'spin' : ''} />} disabled={sync.status === 'envoi'} onClick={() => void syncNow()}>Actualiser</Button>
      </section>
      {sync.error && <p className="err">{sync.error}</p>}
      <div className="list acts">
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
  const [v, setV] = useState('');
  const [error, setError] = useState<string>();
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { await changePassword(v); toast('Mot de passe changé', 'ok'); onClose(); } catch (x) { setError(message(x)); }
  };
  return (
    <Sheet title="Nouveau mot de passe" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>Mot de passe<input type="password" value={v} onChange={(e) => setV(e.target.value)} autoComplete="new-password" maxLength={72} /></label>
        {error && <p className="err" role="alert">{error}</p>}
        <Button kind="go" big wide type="submit">Enregistrer</Button>
      </form>
    </Sheet>
  );
}

function Delete({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async () => {
    setBusy(true);
    try { await deleteAccount(); useApp.setState({ session: undefined, sync: { status: 'local' } }); toast('Compte supprimé'); onClose(); } catch (x) { setError(message(x)); setBusy(false); }
  };
  return (
    <Sheet title="Supprimer ton compte ?" onClose={onClose}>
      <p>Tes données en ligne seront effacées pour de bon. Celles de cet appareil restent.</p>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="btns"><Button onClick={onClose}>Annuler</Button><Button kind="danger" disabled={busy} onClick={() => void run()}>Supprimer</Button></div>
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
