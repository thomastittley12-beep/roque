import type { ProfileRow, Settings } from './types';

export const SETTINGS: Settings = {
  theme: 'sombre', board: 'roque', pieces: 'classique', notation: 'figurine', sounds: true, voice: false, analysis: 'standard',
  evalBar: true, suggestions: false, threats: true, coachLevel: 800, coords: true,
};

export const newProfile = (): Omit<ProfileRow, 'updatedAt' | 'dirty'> => ({
  id: 'me', puzzle: { rating: 800, rd: 250, vol: 0.06, peak: 800 }, settings: SETTINGS, createdAt: Date.now(),
});
