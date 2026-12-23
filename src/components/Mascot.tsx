/** Roque, la tour : le coach de l'app. Dérivé de la tour de RhosGFX (domaine public). */
export type Mood = 'content' | 'fier' | 'pensif' | 'inquiet' | 'surpris';

const FACES: Record<Mood, { brows: string; mouth: string; look: [number, number] }> = {
  content: { brows: 'M26.5 36.5q3-2 5.5-.3M45.5 36.5q-3-2-5.5-.3', mouth: 'M30.5 49.5q5.5 4.5 11 0', look: [0, 0] },
  fier: { brows: 'M26.5 35.5q3-2.5 5.5-1M45.5 35.5q-3-2.5-5.5-1', mouth: 'M29.5 48.5q6.5 7.5 13 0z', look: [0, -0.4] },
  pensif: { brows: 'M26.5 36.8q3-1 5.5.2M45.5 34.5q-3-1.8-5.5-.3', mouth: 'M32.5 51h7', look: [1.1, -1] },
  inquiet: { brows: 'M26.5 37.3q2.5-.3 5.3-2.3M45.5 37.3q-2.5-.3-5.3-2.3', mouth: 'M31 52q5-3.8 10 0', look: [0, 0.4] },
  surpris: { brows: 'M26.5 34.3q3-2.5 5.5-1M45.5 34.3q-3-2.5-5.5-1', mouth: 'M36 48.8a2.6 3 0 1 0 .01 0z', look: [0, 0] },
};

export function Mascot({ mood = 'content', size = 56 }: { mood?: Mood; size?: number }) {
  const f = FACES[mood];
  const [dx, dy] = f.look;
  const ink = '#2b1710';
  return (
    <svg className="mascot" width={size} height={size} viewBox="6 6 60 64" aria-hidden="true">
      <path d="M52.53 11.56h-4.65a6 6 0 0 0-4.78 2.37 6 6 0 0 0-4.78-2.37h-4.65a6 6 0 0 0-4.78 2.37 6 6 0 0 0-4.78-2.37h-4.65c-3.31 0-6 2.69-6 6v10.35c0 1.43.49 2.83 1.38 3.96l2.61 3.27v17.64l-2.03 1.95a6.1 6.1 0 0 0-.8.94 6.307 6.307 0 0 0-1.16 3.65v2.85c0 2.85 2.32 5.17 5.17 5.17h34.72c2.85 0 5.17-2.32 5.17-5.17v-2.85c0-1.31-.4-2.58-1.16-3.65-.25-.35-.52-.67-.79-.93l-2.04-1.96V35.14l2.6-3.27a6.407 6.407 0 0 0 1.39-3.96V17.56c0-3.31-2.69-6-6-6Z" fill="#2b1710" />
      <path d="M21.46 27.92h29.07v30.05H21.46z" fill="#c8643f" />
      <path d="M54.1 57.97c-.09-.12-.18-.24-.29-.34l-3.27-3.14H21.46l-3.27 3.14c-.11.11-.21.22-.29.34-.28.39-.43.86-.43 1.35v2.85c0 .65.53 1.17 1.17 1.17h34.71c.65 0 1.17-.53 1.17-1.17v-2.85c0-.49-.15-.96-.43-1.35Zm-1.57-42.41h-4.65c-1.1 0-2 .9-2 2v3.22h-5.55v-3.22c0-1.1-.9-2-2-2h-4.65c-1.1 0-2 .9-2 2v3.22h-5.55v-3.22c0-1.1-.9-2-2-2h-4.65c-1.1 0-2 .9-2 2v10.35q0 .195.03.39c.04.26.13.51.26.74.06.12.14.23.22.33l3.48 4.36h29.07l3.48-4.36c.33-.42.51-.93.51-1.46V17.56c0-1.1-.9-2-2-2" fill="#e08a5c" />
      <path d="M17.47 62.17c0 .65.53 1.17 1.17 1.17h34.71c.65 0 1.17-.53 1.17-1.17v-2.85c0-.49-.15-.96-.43-1.35H17.9c-.28.39-.43.86-.43 1.35zm37.06-34.25H17.47c0 .53.18 1.05.51 1.46l3.48 4.36h29.07l3.48-4.36c.33-.42.51-.93.51-1.46Z" fill="#a4462c" />
      <ellipse cx="29.5" cy="42.5" rx="3.9" ry="4.5" fill="#fffaf0" />
      <ellipse cx="42.5" cy="42.5" rx="3.9" ry="4.5" fill="#fffaf0" />
      <circle cx={29.9 + dx} cy={43 + dy} r="2.3" fill={ink} />
      <circle cx={42.1 + dx} cy={43 + dy} r="2.3" fill={ink} />
      <circle cx={30.7 + dx} cy={42.1 + dy} r=".8" fill="#fff" />
      <circle cx={42.9 + dx} cy={42.1 + dy} r=".8" fill="#fff" />
      <path d={f.brows} stroke={ink} strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d={f.mouth} stroke={ink} strokeWidth="1.7" fill={mood === 'fier' || mood === 'surpris' ? ink : 'none'} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
