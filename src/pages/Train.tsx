import { BookOpen, Compass, Crosshair, GraduationCap, Microscope, Trophy } from 'lucide-react';
import { Card, Page, Row } from '../components/ui';
import { MiniBoard } from '../components/Board';
import { COURSES } from '../data/courses';
import { ENDGAMES } from '../data/endgames';
import { LESSONS } from '../data/lessons';
import type { CardRow } from '../lib/db/types';
import { plural } from '../lib/format';
import { useRows } from '../lib/hooks';
import { pliesFromSans } from '../lib/chess/core';
import { go } from '../lib/router';
import { isDue } from '../lib/srs';
import { useMemo } from 'react';

export const MINE = 'mes-lignes';
const linesOf = (cards: CardRow[] | undefined, id: string) => (cards ?? []).filter((c) => c.kind === 'ouverture' && c.info.course === id);

export function Train({ section }: { section?: 'ouvertures' }) {
  const cards = useRows('cards');
  const runs = useRows('runs');
  const attempts = useRows('attempts');
  const done = new Set((runs ?? []).filter((r) => r.mode === 'finale' && r.score > 0).map((r) => r.detail.id));
  const best = Math.max(0, ...(runs ?? []).filter((r) => r.mode === 'vision').map((r) => r.score));
  const due = (cards ?? []).filter((c) => c.kind === 'ouverture' && isDue(c)).length;
  const known = (cards ?? []).filter((c) => c.kind === 'ouverture').length;
  const seenThemes = new Set((attempts ?? []).filter((a) => a.mode === 'perso' && a.ok).flatMap((a) => a.themes));
  if (section === 'ouvertures') return <Openers cards={cards} />;
  return (
    <Page title="Apprendre">
      <div className="list">
        <Row icon={<GraduationCap size={28} color="#e8b931" />} title="Tactique" sub="Une idée à la fois, avec exemple et exercices" end={`${LESSONS.filter((l) => seenThemes.has(l.theme)).length}/${LESSONS.length}`} to="/entrainer/tactique" />
        <Row icon={<BookOpen size={27} color="#d9744a" />} title="Ouvertures" sub={due ? `${plural(due, 'ligne')} à revoir` : known ? `${plural(known, 'ligne apprise', 'lignes apprises')}` : 'Apprends-les coup par coup'} end={due || undefined} to="/ouvertures" />
        <Row icon={<Trophy size={27} color="#6fb676" />} title="Finales" sub="Gagne ou tiens la nulle contre Stockfish" end={`${ENDGAMES.filter((e) => done.has(e.id)).length}/${ENDGAMES.length}`} to="/finales" />
        <Row icon={<Crosshair size={27} color="#7fa8d6" />} title="Vision" sub="Trouve les cases les yeux fermés, ou presque" end={best || undefined} to="/vision" />
      </div>
      <div className="sect"><h2>Outils</h2></div>
      <div className="list">
        <Row icon={<Microscope size={27} color="#c9a7e0" />} title="Analyse libre" sub="Une position, trois meilleures suites" to="/analyse" />
        <Row icon={<Compass size={27} color="#8fc7bd" />} title="Explorateur d’ouvertures" sub="La théorie, tes parties, et ce que jouent les autres" to="/ouvertures/explorer" />
      </div>
    </Page>
  );
}

function Openers({ cards }: { cards?: CardRow[] }) {
  const mine = linesOf(cards, MINE);
  const due = (cards ?? []).filter((c) => c.kind === 'ouverture' && isDue(c)).length;
  const groups = [{ t: 'Avec les blancs', c: COURSES.filter((c) => c.me === 'white') }, { t: 'Avec les noirs', c: COURSES.filter((c) => c.me === 'black') }];
  return (
    <Page title="Ouvertures" parent="/entrainer">
      {due > 0 && <Card className="resume" onClick={() => go('/ouvertures/reviser')}><span className="row-main"><b>Révision du jour</b><small>{plural(due, 'ligne')} à rejouer de mémoire</small></span><span className="count num">{due}</span></Card>}
      <div className="list">
        <Row icon={<Compass size={27} color="#8fc7bd" />} title="Explorateur" sub="Cherche une ligne et ajoute-la à tes révisions" to="/ouvertures/explorer" />
        {mine.length > 0 && <Row icon={<BookOpen size={27} color="#e8b931" />} title="Mes lignes" sub={plural(mine.length, 'ligne ajoutée', 'lignes ajoutées')} to={`/ouvertures/${MINE}`} />}
      </div>
      {groups.map((g) => (
        <div key={g.t} className="stack">
          <div className="sect"><h2>{g.t}</h2></div>
          <div className="courses">
            {g.c.map((c) => {
              const n = linesOf(cards, c.id).length;
              return (
                <Card key={c.id} onClick={() => go(`/ouvertures/${c.id}`)} className="course">
                  <Preview moves={c.lines[0].moves} side={c.me} />
                  <span className="row-main"><b>{c.name}</b><small>{['Facile', 'Moyen', 'Exigeant'][c.level - 1]}, {n ? `${n}/${c.lines.length} sues` : plural(c.lines.length, 'ligne')}</small></span>
                </Card>
              );
            })}
          </div>
        </div>
      ))}
    </Page>
  );
}

/** La position qui fait reconnaître l'ouverture : après quelques coups de la première ligne. */
function Preview({ moves, side }: { moves: string; side: 'white' | 'black' }) {
  const p = useMemo(() => pliesFromSans(moves.split(' ').slice(0, 6)).at(-1)!, [moves]);
  return <MiniBoard fen={p.fen} side={side} last={p.uci} />;
}
