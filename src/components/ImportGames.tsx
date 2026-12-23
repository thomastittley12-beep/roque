import { useRef, useState, type FormEvent } from 'react';
import { Download, FileText } from 'lucide-react';
import { ImportError, fromPgn } from '../lib/import/games';
import { SITE, addGames, linkSite, type Site } from '../lib/import/service';
import { plural } from '../lib/format';
import { go } from '../lib/router';
import { toast, useApp } from '../lib/state';
import { Button, Segmented } from './ui';

const SITES: { value: Site; label: string }[] = [{ value: 'chesscom', label: 'Chess.com' }, { value: 'lichess', label: 'Lichess' }];

/** Relie un compte par son seul nom d'utilisateur : les parties y sont publiques. */
export function SiteForm({ onDone, onPaste, site: init = 'chesscom', cta = 'Importer mes parties' }: { onDone: (added: number) => void; onPaste?: () => void; site?: Site; cta?: string }) {
  const profile = useApp((s) => s.profile);
  const [site, setSite] = useState<Site>(init);
  const [name, setName] = useState<Partial<Record<Site, string>>>({ chesscom: profile.chesscom, lichess: profile.lichess });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [down, setDown] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const user = name[site]?.trim();
    if (!user) { setError('Écris ton nom d’utilisateur.'); return; }
    setBusy(true); setError(undefined); setDown(false);
    try {
      const r = await linkSite(site, user);
      toast(r.added ? `${plural(r.added, 'partie importée', 'parties importées')}` : 'Aucune nouvelle partie', 'ok');
      onDone(r.added);
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
      setDown(x instanceof ImportError && x.down);
      setBusy(false);
    }
  };
  const paste = onPaste ?? (() => { void useApp.getState().update({ onboarded: true }); go('/parties?ajout=pgn'); });
  return (
    <form className="form" onSubmit={submit}>
      <Segmented label="Site" value={site} options={SITES} onChange={(v) => { setSite(v); setError(undefined); setDown(false); }} />
      <label>Ton nom d’utilisateur {SITE[site]}
        <input value={name[site] ?? ''} onChange={(e) => setName({ ...name, [site]: e.target.value })} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" enterKeyHint="go" />
      </label>
      {error && <p className="err" role="alert">{error}</p>}
      <Button kind="go" big wide type="submit" disabled={busy} icon={<Download size={21} />}>{busy ? 'Import en cours…' : cta}</Button>
      {down && <Button wide icon={<FileText size={19} />} onClick={paste}>Coller une partie à la place</Button>}
      <p><small>Pas de mot de passe : tes parties sont publiques sur {SITE[site]}.</small></p>
    </form>
  );
}

export function PgnForm({ onDone }: { onDone: (id?: string) => void }) {
  const profile = useApp((s) => s.profile);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const file = useRef<HTMLInputElement>(null);
  const add = async (pgn: string) => {
    const { games, errors } = fromPgn(pgn, [profile.chesscom ?? '', profile.lichess ?? '', profile.pseudo ?? '']);
    if (!games.length) { setError('Je ne trouve aucune partie dans ce texte. Colle un PGN complet.'); return; }
    const n = await addGames(games);
    toast(`${plural(n, 'partie ajoutée', 'parties ajoutées')}${errors ? `, ${plural(errors, 'illisible')}` : ''}`, 'ok');
    onDone(games.length === 1 ? games[0].id : undefined);
  };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void add(text); }}>
      <label>PGN de la partie
        <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="1. e4 e5 2. Nf3 Nc6…" spellCheck={false} />
      </label>
      <p><small>Dans Chess.com, ouvre ta partie, touche Partager, puis copie le PGN.</small></p>
      {error && <p className="err" role="alert">{error}</p>}
      <div className="btns">
        <Button icon={<FileText size={19} />} onClick={() => file.current?.click()}>Fichier</Button>
        <Button kind="go" type="submit" disabled={!text.trim()}>Ajouter</Button>
      </div>
      <input ref={file} type="file" accept=".pgn,text/plain" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) await add(await f.text()); }} />
    </form>
  );
}
