import { useState, type FormEvent, type ReactNode } from 'react';
import { signIn, signOut, signUp } from '../lib/db/account';
import { unsent } from '../lib/db/local';
import { plural } from '../lib/format';
import { dataOwner, joinAccount, toast } from '../lib/state';
import { Button, Segmented } from './ui';

export type SignMode = 'creer' | 'entrer';

/** Les données d'un compte ne passent jamais dans un autre : on demande avant de les effacer d'ici. */
async function replaceOther(): Promise<boolean> {
  const n = await unsent();
  return confirm(`Cet appareil garde les données d’un autre compte. Elles en seront effacées pour ouvrir celui-ci. ${n ? `${plural(n, 'élément n’a jamais été envoyé et serait perdu', 'éléments n’ont jamais été envoyés et seraient perdus')}. ` : ''}Continuer ?`);
}

/** Créer un compte ou s'y connecter. */
export function Sign({ start = 'creer', cta = 'Créer mon compte', onDone, children }: { start?: SignMode; cta?: string; onDone?: (mode: SignMode) => void; children?: ReactNode }) {
  const [mode, setMode] = useState(start);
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
      const owner = await dataOwner();
      if (mode === 'creer' && owner && !await replaceOther()) { setBusy(false); return; }
      const s = await (mode === 'creer' ? signUp : signIn)(pseudo, password);
      if (mode === 'entrer' && owner && owner !== s.userId && !await replaceOther()) { await signOut(); setBusy(false); return; }
      await joinAccount(s, mode === 'creer', pseudo.trim());
      toast(mode === 'creer' ? 'Compte créé' : 'Te revoilà !', 'ok');
      onDone?.(mode);
    } catch (x) { setError(x instanceof Error ? x.message : String(x)); setBusy(false); }
  };
  return (
    <>
      <Segmented label="Action" value={mode} onChange={(m) => { setMode(m); setError(undefined); }} options={[{ value: 'creer', label: 'Créer un compte' }, { value: 'entrer', label: 'J’ai déjà un compte' }]} />
      <form className="form" onSubmit={submit}>
        <label>Pseudo<input value={pseudo} onChange={(e) => setPseudo(e.target.value)} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} /></label>
        <label>Mot de passe<input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'creer' ? 'new-password' : 'current-password'} maxLength={72} /></label>
        <button type="button" className="link" onClick={() => setShow(!show)}>{show ? 'Cacher' : 'Afficher'} le mot de passe</button>
        {error && <p className="err" role="alert">{error}</p>}
        <Button kind="go" big wide type="submit" disabled={busy}>{busy ? 'Un instant…' : mode === 'creer' ? cta : 'Me connecter'}</Button>
        {mode === 'creer' && <p><small>Je ne te demande pas ton courriel, donc un mot de passe oublié ne se récupère pas. Laisse ton téléphone l’enregistrer.</small></p>}
        {children}
      </form>
    </>
  );
}
