import { Mascot } from '../components/Mascot';
import { Page } from '../components/ui';

const CREDITS: [string, string, string, string][] = [
  ['Stockfish 19', 'Le moteur qui évalue les positions', 'GPL 3.0', 'https://github.com/nmrugg/stockfish.js'],
  ['Maia-3', 'L’adversaire humain, par le CSSLab de l’Université de Toronto', 'GPL 3.0', 'https://github.com/CSSLab/maia-platform-frontend'],
  ['Problèmes de Lichess', 'La base publique de problèmes', 'CC0', 'https://database.lichess.org/#puzzles'],
  ['Noms des ouvertures', 'La liste de Lichess, traduite ici', 'CC0', 'https://github.com/lichess-org/chess-openings'],
  ['chessground', 'L’échiquier', 'GPL 3.0', 'https://github.com/lichess-org/chessground'],
  ['chessops', 'Les règles du jeu', 'GPL 3.0', 'https://github.com/niklasf/chessops'],
  ['ONNX Runtime Web', 'Fait tourner Maia dans le navigateur', 'MIT', 'https://github.com/microsoft/onnxruntime'],
  ['Pièces RhosGFX', 'Base des pièces Roque et Terre cuite', 'CC0', 'https://github.com/lichess-org/lila/tree/master/public/piece/rhosgfx'],
  ['Pièces Classique', 'Colin M.L. Burnett', 'GPL 2.0 ou plus', 'https://github.com/lichess-org/lila/tree/master/public/piece/cburnett'],
  ['Pièces Merida', 'Armando Hernandez Marroquin', 'GPL 2.0 ou plus', 'https://github.com/lichess-org/lila/tree/master/public/piece/merida'],
  ['Pièces Chessnut', 'Alexis Luengas', 'Apache 2.0', 'https://github.com/LexLuengas/chessnut-pieces'],
  ['Gabarito et Instrument Sans', 'Les polices', 'OFL 1.1', 'https://fontsource.org'],
];

export function About() {
  return (
    <Page title="À propos" parent="/reglages">
      <div className="empty"><Mascot size={84} /><h2>Roque</h2><p>Une app gratuite pour progresser aux échecs, à partir de tes propres parties.</p></div>
      <section className="card"><h3>Joue franc jeu</h3><p>Roque sert à apprendre avant et après tes parties. Demander de l’aide à un moteur pendant une partie en ligne est de la triche, et te fait bannir.</p></section>
      <section className="card"><h3>Tes données</h3><p>Tout reste sur ton appareil. Si tu crées un compte, tes parties et tes progrès sont copiés dans une base protégée, visible par toi seul. Tes amis voient ton pseudo, si tu es en ligne et les parties que vous jouez ensemble, rien d’autre. Aucune publicité, aucun traceur.</p></section>
      <h2>Logiciels libres utilisés</h2>
      <div className="list credits">
        {CREDITS.map(([n, w, l, u]) => <a key={n} className="row" href={u} target="_blank" rel="noreferrer"><span className="row-main"><b>{n}</b><small>{w}</small></span><small>{l}</small></a>)}
      </div>
      <p><small>Roque est distribué sous licence AGPL 3.0, <a href="https://github.com/thomastittley12-beep/roque" target="_blank" rel="noreferrer">code source sur GitHub</a>. Ce projet n’est affilié ni à Chess.com ni à Lichess.</small></p>
    </Page>
  );
}
