# Roque

Entraîneur d'échecs gratuit, en français, pensé pour le téléphone.

**En ligne : https://thomastittley12-beep.github.io/roque/**

- **Bilan de partie** : importe tes parties de Chess.com, de Lichess ou d'un PGN. Stockfish relit chaque coup, l'app l'explique en français et te fait rejouer tes erreurs.
- **Coach** : une partie contre un adversaire humain simulé (Maia-3), avec commentaires, indices en deux temps, alertes et reprises.
- **Entre amis** : ajoute un ami par son pseudo, défie-le et joue en direct, avec pendules, coups préparés, nulle et revanche. La partie finie se relit comme les autres.
- **Jouer la position** : à partir de n'importe quelle erreur, rejoue la suite contre Stockfish et compare ton coup au meilleur.
- **Problèmes** : classés, contre la montre, survie, duel, à la carte, problème du jour, et tes propres erreurs en révision espacée.
- **Apprendre** : tactique, ouvertures, finales contre Stockfish, vision, analyse libre et statistiques.

Tout le calcul se fait sur ton appareil. L'app s'installe et marche hors ligne ; seules les parties entre amis ont besoin du réseau et d'un compte. Elle sert à apprendre avant et après tes parties, jamais pendant.

## Lancer le projet

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests automatiques
npm run build      # vérifie les types et produit dist/
npm run deploy     # construit et publie sur GitHub Pages
```

## Organisation

| Dossier | Contenu |
|---|---|
| `src/lib/chess` | règles, motifs tactiques, explications en français |
| `src/lib/review` | analyse, étiquettes, précision, niveau estimé |
| `src/lib/engine` | Stockfish et Maia dans des workers |
| `src/lib/puzzles` | chargement, classement Glicko-2, duel |
| `src/lib/db` | stockage local (IndexedDB) et synchronisation Supabase |
| `src/lib/friends` | amis, défis et parties en direct |
| `src/pages`, `src/components` | écrans |
| `src/data` | cours d'ouvertures, finales, leçons |
| `public/engine`, `public/maia` | Stockfish 19 et Maia-3 |
| `public/puzzles` | problèmes, produits par `scripts/build-puzzles.ts` |
| `supabase` | schéma de la base, création de compte, et `functions/jeu` : l'arbitre des parties entre amis (`regles.ts` sert aussi à l'app et aux tests) |

## Refaire les problèmes

Télécharge `lichess_db_puzzle.csv.zst` sur https://database.lichess.org, puis :

```bash
npx tsx scripts/build-puzzles.ts chemin/vers/lichess_db_puzzle.csv.zst
```

## Licences

Le code est sous AGPL-3.0. Roque utilise Stockfish (GPL-3.0), Maia-3 du CSSLab (GPL-3.0), chessops et chessground (GPL-3.0), et les problèmes de Lichess (CC0). Les crédits complets sont dans l'app, à la page « À propos ».

Roque n'est affilié ni à Chess.com, ni à Lichess.
