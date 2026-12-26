/** Flèches de cavalier en L : chessground ne trace que des lignes droites, on remplace les siennes. */

/** Retrait de la pointe chez chessground : normal, ou plus long quand plusieurs flèches visent la même case. */
const MARGINS = [10 / 64, 20 / 64];

/** Tracé en L (deux cases, puis une) si la ligne relie deux cases à un saut de cavalier. L'unité est la case. */
export function knightPath(x1: number, y1: number, x2: number, y2: number): string | undefined {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const margin = MARGINS.find((m) => Math.abs(len + m - Math.sqrt(5)) < .01);
  if (margin === undefined) return undefined;
  const k = (len + margin) / len;
  const dx = Math.round((x2 - x1) * k), dy = Math.round((y2 - y1) * k);
  if (Math.abs(dx * dy) !== 2) return undefined;
  return Math.abs(dy) === 2
    ? `M${x1},${y1} V${y1 + dy} H${x1 + dx - Math.sign(dx) * margin}`
    : `M${x1},${y1} H${x1 + dx} V${y1 + dy - Math.sign(dy) * margin}`;
}

function bend(root: ParentNode) {
  for (const line of root.querySelectorAll('.cg-shapes line')) {
    const at = (name: string) => Number(line.getAttribute(name));
    const d = knightPath(at('x1'), at('y1'), at('x2'), at('y2'));
    if (!d) continue;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const { name, value } of line.attributes) if (!/^[xy][12]$/.test(name)) path.setAttribute(name, value);
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    line.replaceWith(path);
  }
}

/** Surveille l'échiquier : la flèche est pliée avant d'être affichée, même pendant le tracé. */
export function bendKnightArrows(box: HTMLElement): () => void {
  const seen = new MutationObserver(() => bend(box));
  seen.observe(box, { childList: true, subtree: true });
  bend(box);
  return () => seen.disconnect();
}
