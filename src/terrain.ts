import {
  circleIntersectsTerrain,
  resolveBlockingCollision,
  terrainHasTrait,
} from './geometry.ts';
import type {
  DeploymentLayout,
  FactionSide,
  GameScale,
  ObjectiveMarker,
  TabletopUnit,
  TerrainKind,
  TerrainPiece,
  TerrainShape,
  TerrainTheme,
  TerrainTrait,
  Vec2,
} from './types.ts';

export const TERRAIN_META: Record<
  TerrainKind,
  { label: string; shortDesc: string; fill: string; stroke: string; badge: string }
> = {
  blocking: {
    label: 'Blocking / Ściana',
    shortDesc: 'Impassable + blokuje LOS',
    fill: 'rgba(71, 85, 105, 0.88)',
    stroke: '#cbd5e1',
    badge: '🧱',
  },
  cover: {
    label: 'Cover / Osłona',
    shortDesc: '+1 Defense przy ostrzale',
    fill: 'rgba(217, 119, 6, 0.36)',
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
    shortDesc: 'Auto-test Dangerous na 1 przy wejściu',
    fill: 'rgba(220, 38, 38, 0.34)',
    stroke: '#f87171',
    badge: '☢️',
  },
};

export const TERRAIN_TRAIT_LABELS: Record<TerrainTrait, string> = {
  impassable: 'Impassable',
  sight_blocking: 'Blokuje LOS',
  cover: 'Cover (+1 Def)',
  cover_inside: 'Okop (Cover tylko w środku)',
  difficult: 'Difficult (maks. 6")',
  dense: 'Dense (nie widać na wylot)',
  dangerous: 'Dangerous (test na 1)',
  unstable: 'Unstable (Dangerous >6")',
};

export const TERRAIN_THEMES: Array<{ id: TerrainTheme; label: string; desc: string }> = [
  { id: 'balanced', label: '⚖️ Klasyczny Zbalansowany', desc: 'Miks budynków, barykad, lasów i stref zagrożenia' },
  { id: 'verdun', label: '🪖 Okopy (Verdun)', desc: 'Linie okopów (Cover tylko w środku), kratery i drut kolczasty' },
  { id: 'space_hulk', label: '🚀 Korytarze (Space Hulk)', desc: 'Ciasne grodzie, wąskie przejścia i reaktory' },
  { id: 'jungle', label: '🌴 Dżungla', desc: 'Okrągłe placki gęstego lasu (Dense+Cover+Difficult) i skały' },
  { id: 'military_base', label: '🏰 Baza Wojskowa', desc: 'Linie murów, bunkry, stanowiska obronne i pola minowe' },
  { id: 'city', label: '🏙️ Dzielnica Miasta', desc: 'Siatka budynków z ulicami, ruiny (Unstable+Cover) i barykady' },
];

export const DEPLOYMENT_LAYOUTS: Array<{ id: DeploymentLayout; label: string }> = [
  { id: 'top_bottom', label: '↕️ Góra / Dół (klasyczne 12")' },
  { id: 'left_right', label: '↔️ Lewa / Prawa (krótkie krawędzie)' },
  { id: 'diagonal', label: '⤢ Skośne (po przekątnej)' },
  { id: 'corners', label: '◰ Narożniki (przeciwległe ćwiartki)' },
];

export function formatTerrainTraits(terrain: TerrainPiece): string {
  const traits = terrain.traits ?? [];
  return traits.map((t) => TERRAIN_TRAIT_LABELS[t]).join(' • ');
}

export function getTableDimensions(scale: GameScale): { width: number; height: number } {
  return scale === 'full' ? { width: 72, height: 48 } : { width: 48, height: 48 };
}

export function createDefaultObjectives(
  scale: GameScale,
  terrains: TerrainPiece[] = [],
): ObjectiveMarker[] {
  const { width, height } = getTableDimensions(scale);
  const raw: ObjectiveMarker[] =
    scale === 'skirmish'
      ? [
          { id: 1, x: width * 0.25, y: height * 0.5, owner: 'neutral' },
          { id: 2, x: width * 0.5, y: height * 0.32, owner: 'neutral' },
          { id: 3, x: width * 0.5, y: height * 0.68, owner: 'neutral' },
          { id: 4, x: width * 0.75, y: height * 0.5, owner: 'neutral' },
        ]
      : [
          { id: 1, x: width * 0.22, y: height * 0.34, owner: 'neutral' },
          { id: 2, x: width * 0.5, y: height * 0.3, owner: 'neutral' },
          { id: 3, x: width * 0.78, y: height * 0.34, owner: 'neutral' },
          { id: 4, x: width * 0.22, y: height * 0.66, owner: 'neutral' },
          { id: 5, x: width * 0.5, y: height * 0.7, owner: 'neutral' },
          { id: 6, x: width * 0.78, y: height * 0.66, owner: 'neutral' },
        ];

  // Push any objective out of impassable terrain so every marker is reachable
  return raw.map((o) => {
    const safe = resolveBlockingCollision({ x: o.x, y: o.y }, 1.2, terrains, width, height, false);
    return { ...o, x: Math.round(safe.x * 10) / 10, y: Math.round(safe.y * 10) / 10 };
  });
}

function randRange(min: number, max: number, rng: () => number): number {
  return min + rng() * (max - min);
}

/**
 * Generates a thematic tabletop following OPR v3.6 multi-trait terrain guidelines.
 */
export function generateThemedTerrain(
  scale: GameScale,
  theme: TerrainTheme = 'balanced',
  rng: () => number = Math.random,
): TerrainPiece[] {
  const { width, height } = getTableDimensions(scale);
  const pieces: TerrainPiece[] = [];
  let seq = 1;

  const add = (
    name: string,
    kind: TerrainKind,
    shape: TerrainShape,
    traits: TerrainTrait[],
    x: number,
    y: number,
    w: number,
    h: number,
    angle = 0,
  ) => {
    pieces.push({
      id: `ter-${seq++}`,
      name,
      kind,
      shape,
      traits,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      w: Math.round(w * 10) / 10,
      h: Math.round(h * 10) / 10,
      angle: Math.round(angle),
    });
  };

  if (theme === 'verdun') {
    // Long trench lines (Cover ONLY when standing inside!) + shell craters + barbed wire + pillboxes
    const trenchRows = [0.28, 0.5, 0.72];
    for (const ry of trenchRows) {
      add('Okop Zachodni', 'cover', 'rect', ['cover_inside'], width * 0.25, height * ry, width * 0.26, 2.6, randRange(-4, 4, rng));
      add('Okop Wschodni', 'cover', 'rect', ['cover_inside'], width * 0.75, height * ry, width * 0.26, 2.6, randRange(-4, 4, rng));
    }
    add('Bunkier Centralny', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.5, height * 0.5, 5.5, 4, 0);
    add('Lej po Bombie', 'difficult', 'circle', ['difficult', 'cover_inside'], width * 0.5, height * 0.3, 5.5, 5.5, 0);
    add('Lej po Bombie', 'difficult', 'circle', ['difficult', 'cover_inside'], width * 0.5, height * 0.7, 5.5, 5.5, 0);
    add('Drut Kolczasty', 'dangerous', 'rect', ['dangerous', 'difficult'], width * 0.35, height * 0.4, 7, 1.8, randRange(-8, 8, rng));
    add('Drut Kolczasty', 'dangerous', 'rect', ['dangerous', 'difficult'], width * 0.65, height * 0.6, 7, 1.8, randRange(-8, 8, rng));
    add('Bunkier Flankowy', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.14, height * 0.5, 4, 4, 0);
    add('Bunkier Flankowy', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.86, height * 0.5, 4, 4, 0);
    return pieces;
  }

  if (theme === 'space_hulk') {
    // Tight corridors & bulkhead walls (Impassable + Sight Blocking) with 6-7" hallways
    add('Gródź Północna L', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.26, height * 0.33, width * 0.28, 2.2, 0);
    add('Gródź Północna P', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.74, height * 0.33, width * 0.28, 2.2, 0);
    add('Gródź Południowa L', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.26, height * 0.67, width * 0.28, 2.2, 0);
    add('Gródź Południowa P', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.74, height * 0.67, width * 0.28, 2.2, 0);
    add('Ściana Sekcji', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.38, height * 0.5, 2.2, 9, 0);
    add('Ściana Sekcji', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.62, height * 0.5, 2.2, 9, 0);
    add('Konsola / Skrzynie', 'cover', 'rect', ['cover'], width * 0.5, height * 0.5, 3.8, 2.2, 0);
    add('Barykada Korytarza', 'cover', 'rect', ['cover'], width * 0.16, height * 0.5, 3.5, 1.8, 90);
    add('Barykada Korytarza', 'cover', 'rect', ['cover'], width * 0.84, height * 0.5, 3.5, 1.8, 90);
    add('Wyciek Plazmy', 'dangerous', 'circle', ['dangerous'], width * 0.5, height * 0.26, 4.2, 4.2, 0);
    add('Wyciek Plazmy', 'dangerous', 'circle', ['dangerous'], width * 0.5, height * 0.74, 4.2, 4.2, 0);
    return pieces;
  }

  if (theme === 'jungle') {
    // Round dense forest patches (Difficult + Cover + Dense) + round LOS-blocking rocks + acid swamps
    const forestSpots = [
      [0.24, 0.34, 7.5],
      [0.76, 0.34, 7.5],
      [0.5, 0.5, 8.0],
      [0.26, 0.68, 7.0],
      [0.74, 0.68, 7.0],
    ];
    for (const [fx, fy, sz] of forestSpots) {
      add(
        'Gęsta Dżungla',
        'difficult',
        'circle',
        ['difficult', 'cover', 'dense'],
        width * fx + randRange(-2, 2, rng),
        height * fy + randRange(-2, 2, rng),
        sz,
        sz,
        0,
      );
    }
    const rockSpots = [
      [0.36, 0.48, 4.8],
      [0.64, 0.52, 4.8],
      [0.5, 0.26, 4.4],
      [0.5, 0.74, 4.4],
    ];
    for (const [rx, ry, sz] of rockSpots) {
      add(
        'Skała Monolit',
        'blocking',
        'circle',
        ['impassable', 'sight_blocking'],
        width * rx + randRange(-1.5, 1.5, rng),
        height * ry + randRange(-1.5, 1.5, rng),
        sz,
        sz,
        0,
      );
    }
    add('Trujące Bagno', 'dangerous', 'circle', ['dangerous', 'difficult'], width * 0.16, height * 0.5, 5.2, 5.2, 0);
    add('Trujące Bagno', 'dangerous', 'circle', ['dangerous', 'difficult'], width * 0.84, height * 0.5, 5.2, 5.2, 0);
    return pieces;
  }

  if (theme === 'military_base') {
    // Fortified walls, corner bunkers, sandbag emplacements, minefields
    add('Bunkier Dowodzenia', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.5, height * 0.5, 7, 5, 0);
    add('Mur Obrony Płn.', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.26, height * 0.34, 8, 2, 0);
    add('Mur Obrony Płd.', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.74, height * 0.66, 8, 2, 0);
    add('Wieża Strażnicza', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.76, height * 0.34, 4.5, 4.5, 0);
    add('Wieża Strażnicza', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.24, height * 0.66, 4.5, 4.5, 0);
    add('Worki z Piaskiem', 'cover', 'rect', ['cover'], width * 0.5, height * 0.28, 6.5, 1.8, 0);
    add('Worki z Piaskiem', 'cover', 'rect', ['cover'], width * 0.5, height * 0.72, 6.5, 1.8, 0);
    add('Okop Obrony', 'cover', 'rect', ['cover_inside'], width * 0.32, height * 0.5, 5, 2.2, 90);
    add('Okop Obrony', 'cover', 'rect', ['cover_inside'], width * 0.68, height * 0.5, 5, 2.2, 90);
    add('Pole Minowe', 'dangerous', 'rect', ['dangerous'], width * 0.14, height * 0.48, 5, 4, 0);
    add('Pole Minowe', 'dangerous', 'rect', ['dangerous'], width * 0.86, height * 0.52, 5, 4, 0);
    return pieces;
  }

  if (theme === 'city') {
    // Urban city blocks with 6-8" avenues, unstable ruins, street barricades
    add('Kamienica Centrum', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.5, height * 0.5, 6.5, 5.5, 0);
    add('Blok Płn-Zach', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.24, height * 0.34, 6.5, 5, 0);
    add('Blok Płn-Wsch', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.76, height * 0.34, 6.5, 5, 0);
    add('Blok Płd-Zach', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.24, height * 0.66, 6.5, 5, 0);
    add('Blok Płd-Wsch', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.76, height * 0.66, 6.5, 5, 0);
    add('Ruiny (Unstable)', 'cover', 'rect', ['cover', 'unstable'], width * 0.37, height * 0.46, 5, 4, 0);
    add('Ruiny (Unstable)', 'cover', 'rect', ['cover', 'unstable'], width * 0.63, height * 0.54, 5, 4, 0);
    add('Barykada Uliczna', 'cover', 'rect', ['cover'], width * 0.5, height * 0.28, 5.5, 1.6, 0);
    add('Barykada Uliczna', 'cover', 'rect', ['cover'], width * 0.5, height * 0.72, 5.5, 1.6, 0);
    add('Gruzowisko', 'difficult', 'rect', ['difficult'], width * 0.14, height * 0.5, 4.5, 5.5, 0);
    add('Płonący Wrak', 'dangerous', 'circle', ['dangerous', 'cover'], width * 0.86, height * 0.5, 4.2, 4.2, 0);
    return pieces;
  }

  // Default: 'balanced'
  add('Bunkier Centralny', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.5 + randRange(-2, 2, rng), height * 0.5 + randRange(-2, 2, rng), randRange(5, 7, rng), randRange(3.5, 5, rng), randRange(-15, 15, rng));
  add('Ruiny Zachodnie', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.24 + randRange(-2, 2, rng), height * 0.36 + randRange(-2, 2, rng), randRange(4.5, 6.5, rng), randRange(2.8, 4, rng), randRange(-20, 20, rng));
  add('Ruiny Wschodnie', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.76 + randRange(-2, 2, rng), height * 0.64 + randRange(-2, 2, rng), randRange(4.5, 6.5, rng), randRange(2.8, 4, rng), randRange(-20, 20, rng));
  add('Barykada Północna', 'cover', 'rect', ['cover'], width * 0.35 + randRange(-3, 3, rng), height * 0.28 + randRange(-2, 2, rng), randRange(5, 7, rng), randRange(1.6, 2.4, rng), randRange(-15, 15, rng));
  add('Okop Południowy', 'cover', 'rect', ['cover_inside'], width * 0.65 + randRange(-3, 3, rng), height * 0.72 + randRange(-2, 2, rng), randRange(5.5, 7, rng), 2.4, randRange(-12, 12, rng));
  add('Osłona Flankowa', 'cover', 'rect', ['cover'], width * 0.2 + randRange(-2, 2, rng), height * 0.66 + randRange(-2, 2, rng), randRange(4, 5.5, rng), randRange(2.2, 3, rng), randRange(-20, 20, rng));
  add('Gęsty Las', 'difficult', 'circle', ['difficult', 'cover', 'dense'], width * 0.78 + randRange(-2, 2, rng), height * 0.3 + randRange(-2, 2, rng), 7, 7, 0);
  add('Ruiny Gruzu', 'difficult', 'rect', ['difficult', 'unstable'], width * 0.32 + randRange(-2, 2, rng), height * 0.68 + randRange(-2, 2, rng), randRange(5, 6.5, rng), randRange(4, 5, rng), randRange(-20, 20, rng));
  add('Strefa Toksyczna', 'dangerous', 'circle', ['dangerous'], width * 0.52 + randRange(-5, 5, rng), height * 0.26 + randRange(-2, 2, rng), 4.6, 4.6, 0);

  if (scale === 'full') {
    add('Wieża Przekaźnikowa', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.38, height * 0.5, 5.5, 4, randRange(-15, 15, rng));
    add('Okopy Środkowe', 'cover', 'rect', ['cover_inside'], width * 0.62, height * 0.48, 6.5, 2.4, randRange(-12, 12, rng));
    add('Pole Minowe', 'dangerous', 'rect', ['dangerous'], width * 0.14, height * 0.5, 4.5, 3.5, randRange(-15, 15, rng));
  }

  return pieces;
}

/** Backwards-compatible alias */
export function generateBalancedTerrain(
  scale: GameScale,
  rng: () => number = Math.random,
): TerrainPiece[] {
  return generateThemedTerrain(scale, 'balanced', rng);
}

/**
 * Picks a randomized valid deployment center inside the side's deployment zone
 * according to the selected DeploymentLayout.
 */
export function sampleDeploymentPoint(
  side: FactionSide,
  layout: DeploymentLayout,
  tableW: number,
  tableH: number,
  index: number,
  total: number,
  rng: () => number = Math.random,
): Vec2 {
  const frac = total <= 1 ? 0.5 : (index + 0.5) / total;
  const jitter = () => (rng() - 0.5) * 4.5;

  if (layout === 'left_right') {
    const x = side === 'ai' ? randRange(3.5, 10.5, rng) : randRange(tableW - 10.5, tableW - 3.5, rng);
    const y = Math.max(4, Math.min(tableH - 4, 4 + frac * (tableH - 8) + jitter()));
    return { x, y };
  }

  if (layout === 'corners') {
    // AI in top-left quadrant, Player in bottom-right quadrant
    const halfW = tableW * 0.42;
    const halfH = tableH * 0.4;
    if (side === 'ai') {
      return {
        x: Math.max(4, Math.min(halfW - 2, 4 + frac * (halfW - 6) + jitter())),
        y: randRange(4, Math.min(14, halfH - 2), rng),
      };
    }
    return {
      x: Math.max(tableW - halfW + 2, Math.min(tableW - 4, tableW - halfW + 2 + frac * (halfW - 6) + jitter())),
      y: randRange(Math.max(tableH - 14, tableH - halfH + 2), tableH - 4, rng),
    };
  }

  if (layout === 'diagonal') {
    // AI in top-left triangle (x/W + y/H < 0.72), Player in bottom-right triangle (x/W + y/H > 1.28)
    const t = Math.max(0.1, Math.min(0.9, frac + (rng() - 0.5) * 0.14));
    if (side === 'ai') {
      const depth = randRange(0.12, 0.3, rng);
      return {
        x: Math.max(4, Math.min(tableW - 4, t * tableW * 0.62 + depth * 6)),
        y: Math.max(4, Math.min(tableH - 4, (1 - t) * tableH * 0.55 + depth * 4)),
      };
    }
    const depth = randRange(0.12, 0.3, rng);
    return {
      x: Math.max(4, Math.min(tableW - 4, tableW - (t * tableW * 0.62 + depth * 6))),
      y: Math.max(4, Math.min(tableH - 4, tableH - ((1 - t) * tableH * 0.55 + depth * 4))),
    };
  }

  // Default: 'top_bottom' (classic 12" long edges)
  const y = side === 'ai' ? randRange(3.5, 9.5, rng) : randRange(tableH - 9.5, tableH - 3.5, rng);
  const x = Math.max(4, Math.min(tableW - 4, 4 + frac * (tableW - 8) + jitter()));
  return { x, y };
}

/**
 * Randomly deploys all units inside their deployment zones, avoiding impassable terrain
 * and avoiding overlapping other units.
 */
export function deployUnitsInZones(
  units: TabletopUnit[],
  layout: DeploymentLayout,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  rng: () => number = Math.random,
): void {
  const blockers = terrains.filter((t) => terrainHasTrait(t, 'impassable'));
  const placedCenters: Array<{ x: number; y: number; r: number }> = [];

  for (const side of ['player', 'ai'] as FactionSide[]) {
    const sideUnits = units.filter((u) => u.side === side);
    sideUnits.forEach((unit, idx) => {
      const alive = unit.models.filter((m) => m.alive);
      if (alive.length === 0) return;
      const baseR = alive[0].radius;
      const formR = Math.max(baseR + 0.8, Math.sqrt(alive.length) * baseR * 1.25);

      let chosen = sampleDeploymentPoint(side, layout, tableW, tableH, idx, sideUnits.length, rng);
      for (let attempt = 0; attempt < 24; attempt++) {
        const cand =
          attempt === 0
            ? chosen
            : sampleDeploymentPoint(side, layout, tableW, tableH, idx, sideUnits.length, rng);
        const hitsWall = blockers.some((t) => circleIntersectsTerrain(cand, formR * 0.65, t));
        const hitsOther = placedCenters.some(
          (p) => Math.hypot(cand.x - p.x, cand.y - p.y) < formR + p.r + 0.8,
        );
        if (!hitsWall && !hitsOther) {
          chosen = cand;
          break;
        }
      }

      const curCx = alive.reduce((s, m) => s + m.x, 0) / alive.length;
      const curCy = alive.reduce((s, m) => s + m.y, 0) / alive.length;
      const dx = chosen.x - curCx;
      const dy = chosen.y - curCy;

      for (const m of alive) {
        const safe = resolveBlockingCollision(
          { x: m.x + dx, y: m.y + dy },
          m.radius,
          terrains,
          tableW,
          tableH,
          false,
        );
        m.x = safe.x;
        m.y = safe.y;
        m.startX = safe.x;
        m.startY = safe.y;
      }
      placedCenters.push({ x: chosen.x, y: chosen.y, r: formR });
    });
  }
}
