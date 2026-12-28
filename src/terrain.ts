import type { GameScale, ObjectiveMarker, TerrainKind, TerrainPiece } from './types.ts';

export const TERRAIN_META: Record<
  TerrainKind,
  { label: string; shortDesc: string; fill: string; stroke: string; badge: string }
> = {
  blocking: {
    label: 'Blocking / Ściana',
    shortDesc: 'Blokuje LOS i ruch (Impassable)',
    fill: 'rgba(71, 85, 105, 0.88)',
    stroke: '#cbd5e1',
    badge: '🧱',
  },
  cover: {
    label: 'Cover / Osłona',
    shortDesc: '+1 Defense przy ostrzale',
    fill: 'rgba(217, 119, 6, 0.38)',
    stroke: '#f59e0b',
    badge: '🛡️',
  },
  difficult: {
    label: 'Difficult / Las-Gruz',
    shortDesc: 'Ruch maks. 6" (chyba że Strider/Flying)',
    fill: 'rgba(22, 163, 74, 0.34)',
    stroke: '#4ade80',
    badge: '🌲',
  },
  dangerous: {
    label: 'Dangerous / Zagrożenie',
    shortDesc: 'Test na 1 przy wejściu (rana)',
    fill: 'rgba(220, 38, 38, 0.34)',
    stroke: '#f87171',
    badge: '☢️',
  },
};

export function getTableDimensions(scale: GameScale): { width: number; height: number } {
  return scale === 'full' ? { width: 72, height: 48 } : { width: 48, height: 48 };
}

export function createDefaultObjectives(scale: GameScale): ObjectiveMarker[] {
  const { width, height } = getTableDimensions(scale);
  if (scale === 'skirmish') {
    return [
      { id: 1, x: width * 0.25, y: height * 0.5, owner: 'neutral' },
      { id: 2, x: width * 0.5, y: height * 0.32, owner: 'neutral' },
      { id: 3, x: width * 0.5, y: height * 0.68, owner: 'neutral' },
      { id: 4, x: width * 0.75, y: height * 0.5, owner: 'neutral' },
    ];
  }
  return [
    { id: 1, x: width * 0.2, y: height * 0.35, owner: 'neutral' },
    { id: 2, x: width * 0.5, y: height * 0.3, owner: 'neutral' },
    { id: 3, x: width * 0.8, y: height * 0.35, owner: 'neutral' },
    { id: 4, x: width * 0.2, y: height * 0.65, owner: 'neutral' },
    { id: 5, x: width * 0.5, y: height * 0.7, owner: 'neutral' },
    { id: 6, x: width * 0.8, y: height * 0.65, owner: 'neutral' },
  ];
}

function randRange(min: number, max: number, rng: () => number): number {
  return min + rng() * (max - min);
}

/**
 * Generates a balanced tactical tabletop with all 4 OPR terrain types,
 * keeping deployment edges (top/bottom 8") mostly open for clean setup.
 */
export function generateBalancedTerrain(
  scale: GameScale,
  rng: () => number = Math.random,
): TerrainPiece[] {
  const { width, height } = getTableDimensions(scale);
  const pieces: TerrainPiece[] = [];
  let seq = 1;

  const add = (
    name: string,
    kind: TerrainKind,
    x: number,
    y: number,
    w: number,
    h: number,
    angle: number,
  ) => {
    pieces.push({
      id: `ter-${seq++}`,
      name,
      kind,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      w: Math.round(w * 10) / 10,
      h: Math.round(h * 10) / 10,
      angle: Math.round(angle),
    });
  };

  // Central LOS-blocking structure + flanking ruins
  add(
    'Bunkier Centralny',
    'blocking',
    width * 0.5 + randRange(-3, 3, rng),
    height * 0.5 + randRange(-2, 2, rng),
    randRange(5, 7, rng),
    randRange(3.5, 5, rng),
    randRange(-18, 18, rng),
  );

  // Left & Right LOS blockers
  add(
    'Ruiny Zachodnie',
    'blocking',
    width * 0.24 + randRange(-2, 2, rng),
    height * 0.36 + randRange(-2, 2, rng),
    randRange(4.5, 6.5, rng),
    randRange(2.8, 4, rng),
    randRange(-25, 25, rng),
  );
  add(
    'Ruiny Wschodnie',
    'blocking',
    width * 0.76 + randRange(-2, 2, rng),
    height * 0.64 + randRange(-2, 2, rng),
    randRange(4.5, 6.5, rng),
    randRange(2.8, 4, rng),
    randRange(-25, 25, rng),
  );

  // Cover barricades / low walls
  add(
    'Barykada Północna',
    'cover',
    width * 0.35 + randRange(-3, 3, rng),
    height * 0.28 + randRange(-2, 2, rng),
    randRange(5, 7, rng),
    randRange(1.6, 2.4, rng),
    randRange(-15, 15, rng),
  );
  add(
    'Barykada Południowa',
    'cover',
    width * 0.65 + randRange(-3, 3, rng),
    height * 0.72 + randRange(-2, 2, rng),
    randRange(5, 7, rng),
    randRange(1.6, 2.4, rng),
    randRange(-15, 15, rng),
  );
  add(
    'Osłona Flankowa',
    'cover',
    width * 0.2 + randRange(-2, 2, rng),
    height * 0.66 + randRange(-2, 2, rng),
    randRange(4, 5.5, rng),
    randRange(2.2, 3, rng),
    randRange(-20, 20, rng),
  );

  // Difficult terrain (forests / rubble)
  add(
    'Gęsty Las',
    'difficult',
    width * 0.78 + randRange(-2, 2, rng),
    height * 0.3 + randRange(-2, 2, rng),
    randRange(5.5, 7.5, rng),
    randRange(4.5, 6, rng),
    randRange(-20, 20, rng),
  );
  add(
    'Gruzowisko',
    'difficult',
    width * 0.32 + randRange(-2, 2, rng),
    height * 0.68 + randRange(-2, 2, rng),
    randRange(5, 6.5, rng),
    randRange(4, 5, rng),
    randRange(-20, 20, rng),
  );

  // Dangerous terrain (acid pool / razorwire)
  add(
    'Strefa Toksyczna',
    'dangerous',
    width * 0.52 + randRange(-6, 6, rng),
    height * 0.25 + randRange(-2, 2, rng),
    randRange(4, 5.5, rng),
    randRange(3, 4, rng),
    randRange(-20, 20, rng),
  );

  if (scale === 'full') {
    add(
      'Wieża Przekaźnikowa',
      'blocking',
      width * 0.38 + randRange(-2, 2, rng),
      height * 0.5 + randRange(-3, 3, rng),
      5.5,
      4,
      randRange(-15, 15, rng),
    );
    add(
      'Okopy Południowe',
      'cover',
      width * 0.62 + randRange(-2, 2, rng),
      height * 0.48 + randRange(-3, 3, rng),
      6.5,
      2.2,
      randRange(-15, 15, rng),
    );
    add(
      'Pole Minowe',
      'dangerous',
      width * 0.14 + randRange(-1, 2, rng),
      height * 0.5 + randRange(-2, 2, rng),
      4.5,
      3.5,
      randRange(-15, 15, rng),
    );
  }

  return pieces;
}
