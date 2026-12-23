import { useState } from 'react';
import { Check, Play, RotateCcw, Trash2 } from 'lucide-react';
import { LineTrainer } from '../components/LineTrainer';
import { Button, Coach, Empty, IconButton, Page } from '../components/ui';
import { COURSES } from '../data/courses';
import { showSan } from '../lib/chess/french';
import { remove } from '../lib/db/local';
import { until } from '../lib/format';
import { useRows } from '../lib/hooks';
import { courseLines, fromCard, type Line } from '../lib/lines';
import { go } from '../lib/router';
import { isDue } from '../lib/srs';
import { MINE } from './Train';

export function Course({ id }: { id: string }) {
  const cards = useRows('cards');
  const [job, setJob] = useState<{ lines: Line[]; learn: boolean }>();
  if (!cards) return <div className="page" />;
  if (id === 'reviser') {
    const due = cards.filter((c) => c.kind === 'ouverture' && isDue(c)).sort((a, b) => a.srs.due - b.srs.due).slice(0, 15);
    if (!job && !due.length) return <Page title="Révision" parent="/ouvertures"><Empty mood="fier" title="Rien à réviser" action={<Button kind="go" onClick={() => go('/ouvertures', true)}>Mes ouvertures</Button>}>Reviens demain, ou apprends une nouvelle ligne.</Empty></Page>;
    const lines = job?.lines ?? due.map(fromCard);
    if (!job) setJob({ lines, learn: false });
    return <LineTrainer lines={lines} learn={false} onEnd={() => go('/ouvertures', true)} />;
  }
  const course = COURSES.find((c) => c.id === id);
  if (!course && id !== MINE) return <Page title="Ouvertures" parent="/ouvertures"><Empty title="Ce cours n’existe pas" /></Page>;
  if (job) return <LineTrainer lines={job.lines} learn={job.learn} onEnd={() => setJob(undefined)} />;
  const lines = courseLines(id, cards);
  const next = lines.find((l) => !l.card);
  const due = lines.filter((l) => l.card && isDue(l.card));
  return (
    <Page title={course?.name ?? 'Mes lignes'} parent="/ouvertures">
      <Coach mood="content">{course?.idea ?? 'Les lignes que tu as ajoutées depuis l’explorateur.'}</Coach>
      {due.length > 0 && <Button kind="go" big wide icon={<RotateCcw size={20} />} onClick={() => setJob({ lines: due, learn: false })}>Réviser ({due.length})</Button>}
      {!due.length && next && <Button kind="go" big wide icon={<Play size={20} />} onClick={() => setJob({ lines: [next], learn: true })}>{lines.some((l) => l.card) ? 'Ligne suivante' : 'Commencer'}</Button>}
      {!lines.length && <Empty title="Aucune ligne pour l’instant" action={<Button kind="go" onClick={() => go('/ouvertures/explorer')}>Ouvrir l’explorateur</Button>} />}
      {lines.length > 0 && <div className="list">
        {lines.map((l) => (
          <div key={l.id} className="with-end">
            <button type="button" className="row" onClick={() => setJob({ lines: [l], learn: !l.card })}>
              <span className={`step ${l.card ? 'ok' : ''}`}>{l.card ? <Check size={19} strokeWidth={3} /> : <Play size={17} />}</span>
              <span className="row-main"><b>{l.name}</b><small>{l.card ? `À revoir ${until(l.card.srs.due)}` : `${l.plies.slice(0, 8).map((p, i) => `${i % 2 ? '' : `${i / 2 + 1}.`}${showSan(p.san)}`).join(' ')}…`}</small></span>
            </button>
            {id === MINE && <IconButton label={`Supprimer ${l.name}`} onClick={() => void remove('cards', l.id)}><Trash2 size={19} /></IconButton>}
          </div>
        ))}
      </div>}
      {course && lines.some((l) => l.card) && !due.length && !next && <p className="center">Tu connais toutes les lignes. Elles reviendront au bon moment.</p>}
    </Page>
  );
}
