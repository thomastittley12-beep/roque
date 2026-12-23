/**
 * Précision d'un joueur sur une partie, réglée sur celle de Chess.com.
 *
 * Chaque coup garde exp(−3 × points espérés perdus) ; un sans-faute vaut 100. La pente a été mesurée
 * sur 146 joueurs de vraies parties publiques : l'écart moyen avec Chess.com est de 3,7 points
 * (5,6 avec la formule de Lichess), sans dérive entre les bonnes et les mauvaises parties.
 */
const DECAY = 3;
const SLOPE = 267;

export function accuracyOf(losses: number[]): number {
  if (!losses.length) return 100;
  const kept = losses.reduce((s, l) => s + Math.exp(-DECAY * Math.max(0, l)), 0) / losses.length;
  return Math.max(5, 100 - SLOPE * (1 - kept));
}
