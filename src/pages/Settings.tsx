import { useRef, useState } from 'react';
import { CircleUserRound, Download, Info, Trash2, Users } from 'lucide-react';
import { Piece } from '../components/Board';
import { SiteForm } from '../components/ImportGames';
import { Button, Page, Row, Segmented, Sheet, Toggle } from '../components/ui';
import { MAIA_BYTES, dropMaia, loadMaia } from '../lib/engine/maia';
import { useMaia } from '../lib/hooks';
import { SITE, type Site } from '../lib/import/service';
import { hush, say } from '../lib/speech';
import { go } from '../lib/router';
import { toast, useApp } from '../lib/state';

const BOARDS = [['roque', 'Sapin'], ['brique', 'Brique'], ['bleu', 'Bleu'], ['bois', 'Bois'], ['gris', 'Ardoise']] as const;
const PIECES = [['roque', 'Roque'], ['brique', 'Terre cuite'], ['classique', 'Classique'], ['merida', 'Merida'], ['chessnut', 'Chessnut']] as const;

export function Settings() {
  const profile = useApp((s) => s.profile);
  const session = useApp((s) => s.session);
  const set = useApp((s) => s.set);
  const st = profile.settings;
  const maia = useMaia();
  const [site, setSite] = useState<Site>();
  return (
    <Page title="Réglages" parent="/">
      <div className="list">
        <Row icon={<CircleUserRound size={27} color="var(--brick)" />} title={session ? session.pseudo : 'Compte Roque'} sub={session ? 'Synchronisé avec tes autres appareils' : 'Pour retrouver tes progrès partout'} to="/compte" />
        {(['chesscom', 'lichess'] as Site[]).map((s) => <Row key={s} icon={<Users size={25} color="var(--ink3)" />} title={SITE[s]} sub={profile[s] ?? 'Non relié'} end={profile[s] ? 'Changer' : 'Relier'} onClick={() => setSite(s)} />)}
      </div>

      <h2>Échiquier</h2>
      <section className="card">
        <div className="picks" role="radiogroup" aria-label="Couleur de l’échiquier">
          {BOARDS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={st.board === k} className="pick" data-board={k} onClick={() => void set({ board: k })}><span className="swatch"><i /><i /><i /><i /></span>{l}</button>)}
        </div>
        <PiecePicks value={st.pieces} onChange={(v) => void set({ pieces: v })} />
      </section>
      <div className="list">
        <Toggle label="Coordonnées" sub="Lettres et chiffres au bord" on={st.coords} onChange={(v) => void set({ coords: v })} />
        <Toggle label="Barre d’évaluation" on={st.evalBar} onChange={(v) => void set({ evalBar: v })} />
      </div>
      <section className="card"><h3>Notation des coups</h3>
        <Segmented label="Notation" value={st.notation} onChange={(v) => void set({ notation: v })} options={[{ value: 'figurine', label: '♘f3' }, { value: 'francais', label: 'Cf3' }, { value: 'anglais', label: 'Nf3' }]} />
      </section>

      <h2>Coach</h2>
      <div className="list">
        <Toggle label="Voix" sub="Lit les explications à voix haute" on={st.voice} onChange={(v) => void set({ voice: v }).then(() => (v ? say('Salut, moi c’est Roque.') : hush()))} />
        <Toggle label="Sons" on={st.sounds} onChange={(v) => void set({ sounds: v })} />
      </div>
      <section className="card"><h3>Analyse de tes parties</h3>
        <Segmented label="Profondeur" value={st.analysis} onChange={(v) => void set({ analysis: v })} options={[{ value: 'rapide', label: 'Rapide' }, { value: 'standard', label: 'Standard' }, { value: 'profonde', label: 'Profonde' }]} />
        <small>{{ rapide: 'Une dizaine de secondes par partie. Parfait pour en faire plusieurs.', standard: 'Le bon équilibre, environ trente secondes sur un téléphone récent.', profonde: 'Plus précis sur les positions difficiles, mais compte quelques minutes.' }[st.analysis]}</small>
      </section>
      <section className="card"><h3>Adversaire humain</h3>
        <p>Maia joue comme un vrai joueur de ton niveau. Il se télécharge une fois ({Math.round(MAIA_BYTES / 1e6)} Mo), puis fonctionne sans connexion.</p>
        {maia.status === 'pret'
          ? <Button icon={<Trash2 size={18} />} onClick={() => void dropMaia().then(() => toast('Maia est effacé de cet appareil'))}>Libérer l’espace</Button>
          : <Button icon={<Download size={18} />} disabled={maia.status === 'chargement'} onClick={() => void loadMaia().then(() => toast('Maia est prêt', 'ok'), () => toast('Le téléchargement a échoué', 'erreur'))}>{maia.status === 'chargement' ? `Téléchargement, ${Math.round(maia.progress * 100)} %` : 'Préparer maintenant'}</Button>}
      </section>

      <h2>Apparence</h2>
      <Segmented label="Thème" value={st.theme} onChange={(v) => void set({ theme: v })} options={[{ value: 'sombre', label: 'Sombre' }, { value: 'clair', label: 'Clair' }, { value: 'auto', label: 'Auto' }]} />
      <div className="list"><Row icon={<Info size={25} color="var(--ink3)" />} title="À propos et licences" onClick={() => go('/apropos')} /></div>
      {site && <Sheet title="Relier un compte" onClose={() => setSite(undefined)}><SiteForm site={site} cta="Relier et importer" onDone={() => setSite(undefined)} /></Sheet>}
    </Page>
  );
}

function PiecePicks({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={box} className="picks" role="radiogroup" aria-label="Pièces">
      {PIECES.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} className="pick" onClick={() => onChange(k)}>
          <span className="swatch pieces">{k === value ? <><Piece role="knight" color="white" size={34} /><Piece role="queen" color="black" size={34} /></> : <img src={`${import.meta.env.BASE_URL}pieces/${k}.svg`} width={68} height={34} alt="" />}</span>{l}
        </button>
      ))}
    </div>
  );
}
