#!/usr/bin/env bash
# Construit l'app et la publie sur la branche gh-pages, sans toucher à la branche de travail.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
# Aucun fichier caché en ligne : macOS en sème dans les dossiers, avec la liste de leur contenu.
find dist -name '.*' -type f -delete
touch dist/.nojekyll
rev=$(git rev-parse --short HEAD)
git fetch -q origin gh-pages
tree=$(mktemp -d)
trap 'git worktree remove --force "$tree" 2>/dev/null || true' EXIT
git worktree add -q --detach "$tree" origin/gh-pages
find "$tree" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R dist/. "$tree"/
git -C "$tree" add -A
if git -C "$tree" diff --cached --quiet; then echo "Rien de nouveau à publier."; exit 0; fi
git -C "$tree" commit -q -m "Mise en ligne de $rev"
git -C "$tree" push -q origin HEAD:gh-pages
echo "Publié : https://thomastittley12-beep.github.io/roque/"
