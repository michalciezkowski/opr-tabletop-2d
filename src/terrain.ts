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

  /** Helper: WTC/GW-style L-shaped ruin (Cover footprint + two Sight-Blocking walls forming an L) */
  const addLRuin = (
    label: string,
    cx: number,
    cy: number,
    sizeW: number,
    sizeH: number,
    angleDeg: number,
    flipX = 1,
    flipY = 1,
  ) => {
    // Base cover footprint
    add(label, 'cover', 'rect', ['cover', 'unstable'], cx, cy, sizeW, sizeH, angleDeg);
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const toW = (lx: number, ly: number) => ({
      x: cx + lx * cos - ly * sin,
      y: cy + lx * sin + ly * cos,
    });
    const wallThick = 1.2;
    // Horizontal arm of the L
    const p1 = toW(0, flipY * (sizeH / 2 - wallThick / 2));
    add('Ściana Ruin', 'blocking', 'rect', ['impassable', 'sight_blocking'], p1.x, p1.y, sizeW, wallThick, angleDeg);
    // Vertical arm of the L
    const p2 = toW(flipX * (sizeW / 2 - wallThick / 2), 0);
    add('Ściana Ruin', 'blocking', 'rect', ['impassable', 'sight_blocking'], p2.x, p2.y, wallThick, sizeH, angleDeg);
  };

  if (theme === 'verdun') {
    // Trench Crusade / Verdun: connected zigzag trench network + communication trenches + pillboxes + craters + wire
    // North zigzag trench line (AI side)
    add('Okop Płn-Z', 'cover', 'rect', ['cover_inside'], width * 0.2, height * 0.27, width * 0.24, 2.5, 4);
    add('Okop Płn-Śr', 'cover', 'rect', ['cover_inside'], width * 0.5, height * 0.31, width * 0.26, 2.5, -5);
    add('Okop Płn-W', 'cover', 'rect', ['cover_inside'], width * 0.8, height * 0.27, width * 0.24, 2.5, 4);
    // South zigzag trench line (Player side)
    add('Okop Płd-Z', 'cover', 'rect', ['cover_inside'], width * 0.2, height * 0.73, width * 0.24, 2.5, -4);
    add('Okop Płd-Śr', 'cover', 'rect', ['cover_inside'], width * 0.5, height * 0.69, width * 0.26, 2.5, 5);
    add('Okop Płd-W', 'cover', 'rect', ['cover_inside'], width * 0.8, height * 0.73, width * 0.24, 2.5, -4);
    // Vertical communication trenches connecting lines
    add('Łącznik Zach.', 'cover', 'rect', ['cover_inside'], width * 0.28, height * 0.5, 2.4, height * 0.38, 8);
    add('Łącznik Wsch.', 'cover', 'rect', ['cover_inside'], width * 0.72, height * 0.5, 2.4, height * 0.38, -8);
    // Central No-Man's-Land pillbox + flanking bunkers
    add('Bunkier Kopułowy', 'blocking', 'circle', ['impassable', 'sight_blocking'], width * 0.5, height * 0.5, 4.8, 4.8, 0);
    add('Bunkier Płn.', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.14, height * 0.36, 4.2, 3.6, 12);
    add('Bunkier Płd.', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.86, height * 0.64, 4.2, 3.6, 12);
    // Shell craters (Difficult + Cover inside) & razorwire (Dangerous)
    add('Lej Artyleryjski', 'difficult', 'circle', ['difficult', 'cover_inside'], width * 0.4, height * 0.46, 5.2, 5.2, 0);
    add('Lej Artyleryjski', 'difficult', 'circle', ['difficult', 'cover_inside'], width * 0.6, height * 0.54, 5.2, 5.2, 0);
    add('Drut Kolczasty', 'dangerous', 'rect', ['dangerous', 'difficult'], width * 0.48, height * 0.39, 7.5, 1.5, -6);
    add('Drut Kolczasty', 'dangerous', 'rect', ['dangerous', 'difficult'], width * 0.52, height * 0.61, 7.5, 1.5, -6);
    return pieces;
  }

  if (theme === 'space_hulk') {
    // True Space Hulk boarding corridors: solid hull blocks leaving ONLY playable corridors & rooms!
    // Narrow corridors = 2.4" wide (fits 1x 32mm model, diameter 1.26")
    // Wide corridors / halls = 6.2" wide (fits 4x 32mm models abreast)
    const topRoomY = 8.0; // AI staging bay: y in [0, 8]
    const botRoomY = height - 8.0; // Player staging bay: y in [H-8, H]

    // Vertical corridor centers & half-widths:
    // Left narrow (2.4"), Center wide (6.2"), Right narrow (2.4")
    const xL = Math.round(width * 0.16 * 10) / 10;
    const xC = width / 2;
    const xR = Math.round(width * 0.84 * 10) / 10;
    const hwNarrow = 1.2; // 2.4" corridor (1 model 32mm)
    const hwWide = 3.1; // 6.2" corridor (4 models 32mm)

    // Horizontal corridor centers & half-heights between topRoomY and botRoomY:
    // Upper narrow cross-corridor (2.4"), Center wide cross-hall (6.0"), Lower narrow cross-corridor (2.4")
    const yUpper = 15.5;
    const yMid = height / 2; // 24"
    const yLower = height - 15.5; // 32.5"
    const hhNarrow = 1.2; // 2.4"
    const hhWide = 3.0; // 6.0"

    // Helper: fill a solid hull rectangle from [x1..x2] x [y1..y2]
    const addHull = (label: string, x1: number, y1: number, x2: number, y2: number) => {
      const rw = x2 - x1;
      const rh = y2 - y1;
      if (rw < 0.8 || rh < 0.8) return;
      add(
        label,
        'blocking',
        'rect',
        ['impassable', 'sight_blocking'],
        (x1 + x2) / 2,
        (y1 + y2) / 2,
        rw,
        rh,
        0,
      );
    };

    // Horizontal bands of solid hull (4 bands between topRoomY, yUpper, yMid, yLower, botRoomY)
    const yBands: Array<[number, number]> = [
      [topRoomY, yUpper - hhNarrow],
      [yUpper + hhNarrow, yMid - hhWide],
      [yMid + hhWide, yLower - hhNarrow],
      [yLower + hhNarrow, botRoomY],
    ];

    // Vertical solid hull columns (4 columns around xL, xC, xR)
    const xCols: Array<[number, number]> = [
      [0, xL - hwNarrow],
      [xL + hwNarrow, xC - hwWide],
      [xC + hwWide, xR - hwNarrow],
      [xR + hwNarrow, width],
    ];

    for (let bi = 0; bi < yBands.length; bi++) {
      const [y1, y2] = yBands[bi];
      for (let ci = 0; ci < xCols.length; ci++) {
        const [x1, x2] = xCols[ci];
        addHull('Kadłub', x1, y1, x2, y2);
      }
    }

    // Tactical cover consoles inside wide halls & plasma leaks in side junctions
    add('Konsola', 'cover', 'rect', ['cover'], xC, yMid, 2.6, 1.4, 0);
    add('Barykada Śluzy', 'cover', 'rect', ['cover'], xC - 5.5, yMid, 1.4, 2.4, 0);
    add('Barykada Śluzy', 'cover', 'rect', ['cover'], xC + 5.5, yMid, 1.4, 2.4, 0);
    add('Wyciek Plazmy', 'dangerous', 'circle', ['dangerous'], xL, yMid, 2.2, 2.2, 0);
    add('Wyciek Plazmy', 'dangerous', 'circle', ['dangerous'], xR, yMid, 2.2, 2.2, 0);
    return pieces;
  }

  if (theme === 'jungle') {
    // Organic clusters of circular dense forests (Difficult+Cover+Dense) + circular rocky outcrops + swamps
    const forests: Array<[number, number, number]> = [
      [0.18, 0.32, 7.6],
      [0.82, 0.68, 7.6],
      [0.44, 0.38, 7.2],
      [0.56, 0.62, 7.2],
      [0.24, 0.68, 6.8],
      [0.76, 0.32, 6.8],
    ];
    for (const [fx, fy, sz] of forests) {
      add(
        'Gęsty Las',
        'difficult',
        'circle',
        ['difficult', 'cover', 'dense'],
        width * fx + randRange(-1.5, 1.5, rng),
        height * fy + randRange(-1.5, 1.5, rng),
        sz,
        sz,
        0,
      );
    }
    const rocks: Array<[number, number, number]> = [
      [0.34, 0.52, 4.8],
      [0.66, 0.48, 4.8],
      [0.5, 0.24, 4.4],
      [0.5, 0.76, 4.4],
      [0.14, 0.5, 4.0],
      [0.86, 0.5, 4.0],
    ];
    for (const [rx, ry, sz] of rocks) {
      add(
        'Skała Monolit',
        'blocking',
        'circle',
        ['impassable', 'sight_blocking'],
        width * rx + randRange(-1.2, 1.2, rng),
        height * ry + randRange(-1.2, 1.2, rng),
        sz,
        sz,
        0,
      );
    }
    add('Trujące Bagno', 'dangerous', 'circle', ['dangerous', 'difficult'], width * 0.5, height * 0.5, 5.2, 5.2, 0);
    add('Kwaśne Bajoro', 'dangerous', 'circle', ['dangerous', 'difficult'], width * 0.32, height * 0.28, 4.0, 4.0, 0);
    add('Kwaśne Bajoro', 'dangerous', 'circle', ['dangerous', 'difficult'], width * 0.68, height * 0.72, 4.0, 4.0, 0);
    return pieces;
  }

  if (theme === 'military_base') {
    // Symmetrical WTC-inspired fortified base: perimeter walls, angled bastions, central citadel, trenches & mines
    add('Cytadela Centrum', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.5, height * 0.5, 7.5, 5, 0);
    addLRuin('Bastion Płn-Z', width * 0.25, height * 0.33, 6.2, 4.8, 0, 1, 1);
    addLRuin('Bastion Płd-W', width * 0.75, height * 0.67, 6.2, 4.8, 0, -1, -1);
    add('Mur Fortecy Płn', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.72, height * 0.3, 8.5, 1.8, -12);
    add('Mur Fortecy Płd', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.28, height * 0.7, 8.5, 1.8, -12);
    add('Okop Obrony L', 'cover', 'rect', ['cover_inside'], width * 0.34, height * 0.5, 2.4, 7.5, 0);
    add('Okop Obrony P', 'cover', 'rect', ['cover_inside'], width * 0.66, height * 0.5, 2.4, 7.5, 0);
    add('Barykada Bramy', 'cover', 'rect', ['cover'], width * 0.5, height * 0.26, 6.5, 1.8, 0);
    add('Barykada Bramy', 'cover', 'rect', ['cover'], width * 0.5, height * 0.74, 6.5, 1.8, 0);
    add('Pole Minowe', 'dangerous', 'rect', ['dangerous'], width * 0.14, height * 0.5, 4.8, 5, 0);
    add('Pole Minowe', 'dangerous', 'rect', ['dangerous'], width * 0.86, height * 0.5, 4.8, 5, 0);
    return pieces;
  }

  if (theme === 'city') {
    // Dense asymmetric urban street grid inspired by reference #1: large city blocks, L-building, avenues & ruins
    add('Kwartał Płn-Z', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.18, height * 0.29, width * 0.19, height * 0.2, 0);
    add('Kwartał Płn-Śr', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.48, height * 0.26, width * 0.17, height * 0.16, 0);
    add('Kwartał Płn-W', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.82, height * 0.32, width * 0.18, height * 0.18, 0);
    // Central L-shaped complex (two joined rectangles like reference #1!)
    add('Kompleks Centrum', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.47, height * 0.52, width * 0.16, height * 0.16, 0);
    add('Skrzydło Centrum', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.53, height * 0.43, width * 0.08, height * 0.1, 0);
    add('Kwartał Płd-Z', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.18, height * 0.68, width * 0.18, height * 0.18, 0);
    add('Kwartał Płd-Śr', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.52, height * 0.74, width * 0.17, height * 0.16, 0);
    add('Kwartał Płd-W', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.82, height * 0.71, width * 0.19, height * 0.2, 0);
    // Street ruins, rubble & barricades along avenues
    add('Ruiny Uliczne', 'cover', 'rect', ['cover', 'unstable'], width * 0.32, height * 0.44, 5.2, 3.8, 0);
    add('Ruiny Uliczne', 'cover', 'rect', ['cover', 'unstable'], width * 0.68, height * 0.56, 5.2, 3.8, 0);
    add('Barykada Alei', 'cover', 'rect', ['cover'], width * 0.32, height * 0.68, 4.8, 1.6, 0);
    add('Barykada Alei', 'cover', 'rect', ['cover'], width * 0.68, height * 0.32, 4.8, 1.6, 0);
    add('Gruzowisko', 'difficult', 'rect', ['difficult'], width * 0.32, height * 0.26, 4.5, 3.5, 0);
    add('Płonący Wrak', 'dangerous', 'circle', ['dangerous', 'cover'], width * 0.68, height * 0.74, 3.8, 3.8, 0);
    return pieces;
  }

  // Default: 'balanced' — WTC/GW tournament-inspired 180-degree rotationally symmetric layout (references #2–#4!)
  addLRuin('Ruiny Centrum N', width * 0.46, height * 0.44, 6.2, 4.8, 12, 1, 1);
  addLRuin('Ruiny Centrum S', width * 0.54, height * 0.56, 6.2, 4.8, 12, -1, -1);
  addLRuin('Ruiny Flanki Z', width * 0.22, height * 0.34, 6.5, 4.5, -24, 1, -1);
  addLRuin('Ruiny Flanki W', width * 0.78, height * 0.66, 6.5, 4.5, -24, -1, 1);
  add('Barykada Korytarza', 'cover', 'rect', ['cover'], width * 0.24, height * 0.64, 6.5, 1.8, 22);
  add('Barykada Korytarza', 'cover', 'rect', ['cover'], width * 0.76, height * 0.36, 6.5, 1.8, 22);
  add('Gęsty Las Płn', 'difficult', 'circle', ['difficult', 'cover', 'dense'], width * 0.66, height * 0.26, 6.4, 6.4, 0);
  add('Gęsty Las Płd', 'difficult', 'circle', ['difficult', 'cover', 'dense'], width * 0.34, height * 0.74, 6.4, 6.4, 0);
  add('Strefa Toksyczna', 'dangerous', 'circle', ['dangerous'], width * 0.14, height * 0.5, 4.2, 4.2, 0);
  add('Strefa Toksyczna', 'dangerous', 'circle', ['dangerous'], width * 0.86, height * 0.5, 4.2, 4.2, 0);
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
