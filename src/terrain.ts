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
  TerrainDensity,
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
  { id: 'verdun', label: '🪖 Okopy', desc: 'Dwie ciągłe linie okopów przecinające cały stół, leje i drut kolczasty' },
  { id: 'space_hulk', label: '🚀 Korytarze (Space Hulk)', desc: 'Ciasne grodzie, wąskie przejścia i reaktory' },
  { id: 'jungle', label: '🌴 Dżungla', desc: 'Okrągłe placki gęstego lasu (Dense+Cover+Difficult) i skały' },
  { id: 'military_base', label: '🏰 Baza Wojskowa', desc: 'Linie murów, bunkry, stanowiska obronne i pola minowe' },
  { id: 'city', label: '🏙️ Dzielnica Miasta', desc: 'Siatka budynków z ulicami, ruiny (Unstable+Cover) i barykady' },
];

export const DEPLOYMENT_LAYOUTS: Array<{ id: DeploymentLayout; label: string }> = [
  { id: 'top_bottom', label: '↕️ Góra / Dół (klasyczne 12")' },
  { id: 'left_right', label: '↔️ Lewa / Prawa (krótkie krawędzie)' },
  { id: 'diagonal', label: '⤢ Skośne (po przekątnej)' },
  { id: 'corners', label: '◰ Narożniki (po 2 narożniki, ≥24")' },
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
  layout: DeploymentLayout = 'top_bottom',
  density: TerrainDensity = 'standard',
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

  /** Checks if a candidate (x, y, radius) overlaps existing terrain pieces */
  const overlapsExisting = (x: number, y: number, r: number, pad = 1.1): boolean => {
    for (const p of pieces) {
      const pr = Math.max(p.w, p.h) * 0.5;
      if (Math.hypot(x - p.x, y - p.y) < r + pr + pad) return true;
    }
    return false;
  };

  /** Adds a 180° point-symmetric pair of terrains */
  const addPair = (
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
    add(name, kind, shape, traits, x, y, w, h, angle);
    add(name, kind, shape, traits, width - x, height - y, w, h, angle);
  };

  /**
   * Populates both deployment zones (top/bottom, left/right, diagonal, or corners)
   * with thematic Turn-1 LOS protection + low cover so starting edges never feel empty.
   */
  const addDeploymentZoneTerrain = (th: TerrainTheme) => {
    if (th === 'space_hulk') return; // Space Hulk has its own airlock strip consoles/barricades
    const flip = rng() < 0.5 ? 1 : -1;
    const isLR = layout === 'left_right';
    const isDiag = layout === 'diagonal';
    const isCorners = layout === 'corners';

    // Pick 3 symmetric anchor points inside AI's deployment zone (partner is 180° opposite in Player's zone)
    const anchors: Array<{ x: number; y: number; role: 'blocker' | 'cover1' | 'cover2' }> = isLR
      ? [
          { x: randRange(6.2, 9.2, rng), y: height * (flip > 0 ? randRange(0.24, 0.34, rng) : randRange(0.66, 0.76, rng)), role: 'blocker' },
          { x: randRange(4.8, 8.2, rng), y: height * (flip > 0 ? randRange(0.64, 0.78, rng) : randRange(0.22, 0.36, rng)), role: 'cover1' },
          { x: randRange(8.5, 11.2, rng), y: height * randRange(0.44, 0.56, rng), role: 'cover2' },
        ]
      : isDiag
        ? [
            { x: width * randRange(0.14, 0.22, rng), y: height * randRange(0.1, 0.16, rng), role: 'blocker' },
            { x: width * randRange(0.26, 0.36, rng), y: height * randRange(0.08, 0.14, rng), role: 'cover1' },
            { x: width * randRange(0.08, 0.14, rng), y: height * randRange(0.24, 0.34, rng), role: 'cover2' },
          ]
        : isCorners
          ? [
              { x: width * randRange(0.16, 0.24, rng), y: randRange(5.0, 8.2, rng), role: 'blocker' },
              { x: width * randRange(0.76, 0.84, rng), y: randRange(5.0, 8.2, rng), role: 'cover1' },
              { x: width * randRange(0.44, 0.56, rng), y: randRange(6.0, 9.0, rng), role: 'cover2' },
            ]
          : [
              // top_bottom (classic 12" long edges)
              { x: width * (flip > 0 ? randRange(0.22, 0.32, rng) : randRange(0.68, 0.78, rng)), y: randRange(5.4, 8.4, rng), role: 'blocker' },
              { x: width * (flip > 0 ? randRange(0.66, 0.78, rng) : randRange(0.22, 0.34, rng)), y: randRange(5.2, 8.6, rng), role: 'cover1' },
              { x: width * randRange(0.44, 0.56, rng), y: randRange(6.4, 9.4, rng), role: 'cover2' },
            ];

    for (const pt of anchors) {
      const ang = flip * randRange(-24, 24, rng);
      const rot90 = isLR ? 90 : 0;
      if (pt.role === 'blocker') {
        if (overlapsExisting(pt.x, pt.y, 2.4, 0.6)) continue;
        if (th === 'verdun') {
          addPair('Bunkier Zaplecza', 'blocking', 'rect', ['impassable', 'sight_blocking'], pt.x, pt.y, 4.2, 2.8, ang + rot90);
        } else if (th === 'jungle') {
          addPair('Skała Monolit', 'blocking', 'circle', ['impassable', 'sight_blocking'], pt.x, pt.y, 3.6, 3.6, 0);
        } else if (th === 'military_base') {
          addPair('Mur Oporowy', 'blocking', 'rect', ['impassable', 'sight_blocking'], pt.x, pt.y, 5.2, 1.6, ang + rot90);
        } else if (th === 'city') {
          addPair('Niski Budynek', 'blocking', 'rect', ['impassable', 'sight_blocking'], pt.x, pt.y, 4.6, 3.2, rot90);
        } else {
          addPair('Ściana Ruin', 'blocking', 'rect', ['impassable', 'sight_blocking'], pt.x, pt.y, 4.8, 1.4, ang + rot90);
        }
      } else if (pt.role === 'cover1') {
        if (overlapsExisting(pt.x, pt.y, 2.0, 0.5)) continue;
        if (th === 'verdun') {
          addPair('Worki z Piaskiem', 'cover', 'rect', ['cover'], pt.x, pt.y, 4.6, 1.5, ang + rot90);
        } else if (th === 'jungle') {
          addPair('Gęste Zarośla', 'cover', 'circle', ['cover'], pt.x, pt.y, 3.8, 3.8, 0);
        } else if (th === 'military_base') {
          addPair('Barykada', 'cover', 'rect', ['cover'], pt.x, pt.y, 4.8, 1.5, ang + rot90);
        } else if (th === 'city') {
          addPair('Barykada Uliczna', 'cover', 'rect', ['cover'], pt.x, pt.y, 4.6, 1.5, rot90);
        } else {
          addPair('Barykada', 'cover', 'rect', ['cover'], pt.x, pt.y, 4.8, 1.5, ang + rot90);
        }
      } else {
        if (overlapsExisting(pt.x, pt.y, 2.0, 0.5)) continue;
        if (th === 'verdun') {
          addPair('Lej Artyleryjski', 'difficult', 'circle', ['difficult', 'cover_inside'], pt.x, pt.y, 4.0, 4.0, 0);
        } else if (th === 'jungle') {
          addPair('Głaz', 'cover', 'circle', ['cover'], pt.x, pt.y, 3.2, 3.2, 0);
        } else if (th === 'military_base') {
          addPair('Konsola Taktyczna', 'cover', 'rect', ['cover'], pt.x, pt.y, 2.8, 1.6, ang + rot90);
        } else {
          addPair('Gruzowisko', 'difficult', 'rect', ['difficult', 'cover'], pt.x, pt.y, 3.8, 2.6, ang);
        }
      }
    }
  };

  /**
   * Adds thematic small cover / scatter obstacles across open firing lanes.
   * Skirmish automatically gets denser small cover; 'dense' mode adds extra pairs on both scales.
   */
  const addScatterTerrain = (th: TerrainTheme) => {
    if (th === 'space_hulk') return;
    const basePairs = scale === 'skirmish' ? 3 : 2;
    const extraPairs = density === 'dense' ? 2 : 0;
    const targetPairs = basePairs + extraPairs;

    type ScatterSpec = {
      name: string;
      kind: TerrainKind;
      shape: TerrainShape;
      traits: TerrainTrait[];
      w: [number, number];
      h: [number, number];
    };

    const pools: Record<Exclude<TerrainTheme, 'space_hulk'>, ScatterSpec[]> = {
      verdun: [
        { name: 'Worki z Piaskiem', kind: 'cover', shape: 'rect', traits: ['cover'], w: [3.6, 4.8], h: [1.4, 1.7] },
        { name: 'Lej Artyleryjski', kind: 'difficult', shape: 'circle', traits: ['difficult', 'cover_inside'], w: [3.4, 4.4], h: [3.4, 4.4] },
        { name: 'Wrak Pojazdu', kind: 'cover', shape: 'circle', traits: ['cover'], w: [3.0, 3.6], h: [3.0, 3.6] },
        { name: 'Drut Kolczasty', kind: 'dangerous', shape: 'rect', traits: ['dangerous', 'difficult'], w: [4.2, 5.4], h: [1.4, 1.6] },
      ],
      jungle: [
        { name: 'Gęste Zarośla', kind: 'cover', shape: 'circle', traits: ['cover'], w: [3.4, 4.4], h: [3.4, 4.4] },
        { name: 'Głaz', kind: 'cover', shape: 'circle', traits: ['cover'], w: [2.8, 3.6], h: [2.8, 3.6] },
        { name: 'Kwaśne Bajoro', kind: 'dangerous', shape: 'circle', traits: ['dangerous', 'difficult'], w: [3.0, 3.8], h: [3.0, 3.8] },
      ],
      military_base: [
        { name: 'Barykada', kind: 'cover', shape: 'rect', traits: ['cover'], w: [3.6, 4.8], h: [1.4, 1.7] },
        { name: 'Konsola Taktyczna', kind: 'cover', shape: 'rect', traits: ['cover'], w: [2.6, 3.4], h: [1.4, 1.7] },
        { name: 'Gruzowisko', kind: 'difficult', shape: 'rect', traits: ['difficult', 'cover'], w: [3.4, 4.2], h: [2.4, 3.0] },
      ],
      city: [
        { name: 'Barykada Uliczna', kind: 'cover', shape: 'rect', traits: ['cover'], w: [3.6, 4.8], h: [1.4, 1.7] },
        { name: 'Gruzowisko', kind: 'difficult', shape: 'rect', traits: ['difficult', 'cover'], w: [3.4, 4.4], h: [2.4, 3.2] },
        { name: 'Wrak Pojazdu', kind: 'cover', shape: 'circle', traits: ['cover'], w: [3.0, 3.8], h: [3.0, 3.8] },
      ],
      balanced: [
        { name: 'Barykada', kind: 'cover', shape: 'rect', traits: ['cover'], w: [3.6, 4.8], h: [1.4, 1.7] },
        { name: 'Gruzowisko', kind: 'difficult', shape: 'rect', traits: ['difficult', 'cover'], w: [3.4, 4.4], h: [2.4, 3.2] },
        { name: 'Lej Artyleryjski', kind: 'difficult', shape: 'circle', traits: ['difficult', 'cover_inside'], w: [3.4, 4.2], h: [3.4, 4.2] },
      ],
    };

    const pool = pools[th];
    let placed = 0;
    for (let attempt = 0; attempt < 90 && placed < targetPairs; attempt++) {
      const spec = pool[(placed + attempt) % pool.length];
      const w = randRange(spec.w[0], spec.w[1], rng);
      const h = spec.shape === 'circle' ? w : randRange(spec.h[0], spec.h[1], rng);
      const r = Math.max(w, h) * 0.5;
      const x = randRange(width * 0.1, width * 0.9, rng);
      const y = randRange(height * 0.14, height * 0.46, rng);
      // Avoid overlapping center or existing pieces on either symmetric side
      if (Math.hypot(x - width * 0.5, y - height * 0.5) < r + 2.6) continue;
      if (overlapsExisting(x, y, r, 1.3) || overlapsExisting(width - x, height - y, r, 1.3)) continue;
      const ang = spec.shape === 'circle' ? 0 : randRange(-38, 38, rng);
      addPair(spec.name, spec.kind, spec.shape, spec.traits, x, y, w, h, ang);
      placed++;
    }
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
    // Base cover footprint (pure Cover without Unstable hazard)
    add(label, 'cover', 'rect', ['cover'], cx, cy, sizeW, sizeH, angleDeg);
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
    // Two continuous zigzagging trench lines spanning edge-to-edge (extending past table borders)
    // + randomized communication trenches, bunkers, shell craters & razorwire with 180° point symmetry.
    const isVert = layout === 'left_right';
    const flip = rng() < 0.5 ? 1 : -1;

    // Helper: builds a continuous broken/zigzag line of overlapping trench segments flush with table edges
    const addContinuousTrenchLine = (
      labelPrefix: string,
      basePos: number,
      span: number,
      waypoints: number[],
    ) => {
      const segCount = waypoints.length - 1;
      for (let i = 0; i < segCount; i++) {
        const t1 = i === 0 ? -0.35 : (i / segCount) * span;
        const t2 = i === segCount - 1 ? span + 0.35 : ((i + 1) / segCount) * span;
        const p1 = basePos + waypoints[i];
        const p2 = basePos + waypoints[i + 1];
        const dt = t2 - t1;
        const dp = p2 - p1;
        const segLen = Math.hypot(dt, dp) + 0.9; // slight overlap so joints stay seamless
        const midT = (t1 + t2) / 2;
        const midP = (p1 + p2) / 2;
        const angDeg = (Math.atan2(dp, dt) * 180) / Math.PI;
        if (isVert) {
          add(`${labelPrefix} #${i + 1}`, 'cover', 'rect', ['cover_inside'], midP, midT, 2.6, segLen, -angDeg);
        } else {
          add(`${labelPrefix} #${i + 1}`, 'cover', 'rect', ['cover_inside'], midT, midP, segLen, 2.6, angDeg);
        }
      }
    };

    const segs = 4;
    const offsetsA: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const wave = (i % 2 === 0 ? 1 : -1) * flip * randRange(1.4, 3.2, rng);
      offsetsA.push(wave);
    }
    // 180° point-symmetric second line
    const offsetsB = [...offsetsA].reverse().map((v) => -v);

    const span = isVert ? height : width;
    const depth = isVert ? width : height;
    const line1Pos = depth * randRange(0.26, 0.32, rng);
    const line2Pos = depth - line1Pos;

    addContinuousTrenchLine('Linia Okopów A', line1Pos, span, offsetsA);
    addContinuousTrenchLine('Linia Okopów B', line2Pos, span, offsetsB);

    // Randomized communication trenches connecting the two lines
    const connPos1 = span * randRange(0.22, 0.34, rng);
    const connPos2 = span - connPos1;
    const connAng = flip * randRange(5, 14, rng);
    const connLen = Math.max(8, line2Pos - line1Pos - 1.5);
    if (isVert) {
      add('Łącznik', 'cover', 'rect', ['cover_inside'], depth * 0.5, connPos1, connLen, 2.4, connAng);
      add('Łącznik', 'cover', 'rect', ['cover_inside'], depth * 0.5, connPos2, connLen, 2.4, connAng);
    } else {
      add('Łącznik', 'cover', 'rect', ['cover_inside'], connPos1, depth * 0.5, 2.4, connLen, connAng);
      add('Łącznik', 'cover', 'rect', ['cover_inside'], connPos2, depth * 0.5, 2.4, connLen, connAng);
    }

    // Central pillbox + point-symmetric flanking bunkers
    const bx = width * randRange(0.12, 0.22, rng);
    const by = height * randRange(0.32, 0.42, rng);
    const bAng = flip * randRange(6, 22, rng);
    add('Bunkier Kopułowy', 'blocking', 'circle', ['impassable', 'sight_blocking'], width * 0.5, height * 0.5, randRange(4.2, 5.4, rng), randRange(4.2, 5.4, rng), 0);
    add('Bunkier Polowy', 'blocking', 'rect', ['impassable', 'sight_blocking'], flip > 0 ? bx : width - bx, by, 4.4, 3.6, bAng);
    add('Bunkier Polowy', 'blocking', 'rect', ['impassable', 'sight_blocking'], flip > 0 ? width - bx : bx, height - by, 4.4, 3.6, bAng);

    // Shell craters (Difficult + Cover inside) & razorwire (Dangerous)
    const cx = width * randRange(0.34, 0.44, rng);
    const cy = height * randRange(0.42, 0.48, rng);
    const cSz = randRange(4.6, 6.0, rng);
    add('Lej Artyleryjski', 'difficult', 'circle', ['difficult', 'cover_inside'], flip > 0 ? cx : width - cx, cy, cSz, cSz, 0);
    add('Lej Artyleryjski', 'difficult', 'circle', ['difficult', 'cover_inside'], flip > 0 ? width - cx : cx, height - cy, cSz, cSz, 0);

    const wx = width * randRange(0.42, 0.54, rng);
    const wy = height * randRange(0.37, 0.42, rng);
    const wAng = flip * randRange(-18, 18, rng);
    add('Drut Kolczasty', 'dangerous', 'rect', ['dangerous', 'difficult'], wx, wy, randRange(6.2, 8.0, rng), 1.6, wAng);
    add('Drut Kolczasty', 'dangerous', 'rect', ['dangerous', 'difficult'], width - wx, height - wy, randRange(6.2, 8.0, rng), 1.6, wAng);

    // No-man's-land burning tank wreck + flanking minefields for gritty WWI/grimdark trench atmosphere
    const wreckX = width * (flip > 0 ? randRange(0.62, 0.72, rng) : randRange(0.28, 0.38, rng));
    const wreckY = height * randRange(0.45, 0.55, rng);
    add('Płonący Wrak', 'dangerous', 'circle', ['dangerous', 'cover'], wreckX, wreckY, 3.8, 3.8, 0);
    const mfX = width * (flip > 0 ? randRange(0.84, 0.91, rng) : randRange(0.09, 0.16, rng));
    const mfY = height * randRange(0.44, 0.56, rng);
    addPair('Pole Minowe', 'dangerous', 'rect', ['dangerous'], mfX, mfY, 4.0, 3.4, flip * randRange(-12, 12, rng));

    addDeploymentZoneTerrain('verdun');
    addScatterTerrain('verdun');
    return pieces;
  }

  if (theme === 'space_hulk') {
    // Asymmetric procedural Space Hulk / Boarding Actions deck:
    // Distinct rooms separated by solid hull bulkheads + crisp 1-cell (2.25") orthogonal corridors
    // snapped to odd grid lanes so parallel corridors never merge into amorphous blobs!
    const isHorizontal = layout === 'left_right';
    const margin = 6.8;
    const areaX0 = isHorizontal ? margin : 0;
    const areaY0 = isHorizontal ? 0 : margin;
    const areaW = isHorizontal ? width - margin * 2 : width;
    const areaH = isHorizontal ? height : height - margin * 2;

    // Full scale uses wider base corridors (~3.3") for larger squads/vehicles; Skirmish keeps tight (~2.25") tunnels.
    // Force odd grid dimensions so odd lanes (1, 3, 5, ...) always keep a hull wall between parallel corridors.
    const cellTarget = scale === 'full' ? 3.35 : 2.25;
    let cols = Math.max(11, Math.round(areaW / cellTarget));
    let rows = Math.max(11, Math.round(areaH / cellTarget));
    if (cols % 2 === 0) cols += 1;
    if (rows % 2 === 0) rows += 1;
    const cellW = areaW / cols;
    const cellH = areaH / rows;

    // 1 = solid hull bulkhead, 0 = carved corridor or chamber
    const grid: number[][] = Array.from({ length: rows }, () => Array(cols).fill(1));
    const snapOdd = (v: number, max: number) => {
      const clamped = Math.max(1, Math.min(max - 2, v));
      return clamped % 2 === 1 ? clamped : clamped > 1 ? clamped - 1 : clamped + 1;
    };

    const carveCell = (r: number, c: number) => {
      if (r >= 0 && r < rows && c >= 0 && c < cols) grid[r][c] = 0;
    };

    const carveCorridor = (r1: number, c1: number, r2: number, c2: number, wide = false) => {
      const sr1 = snapOdd(r1, rows);
      const sc1 = snapOdd(c1, cols);
      const sr2 = snapOdd(r2, rows);
      const sc2 = snapOdd(c2, cols);
      const horizFirst = rng() < 0.5;
      const carveH = (r: number, c: number) => {
        carveCell(r, c);
        if (wide && r + 1 < rows - 1) carveCell(r + 1, c);
      };
      const carveV = (r: number, c: number) => {
        carveCell(r, c);
        if (wide && c + 1 < cols - 1) carveCell(r, c + 1);
      };
      const carveCorner = (r: number, c: number) => {
        carveCell(r, c);
        if (wide) {
          if (r + 1 < rows - 1) carveCell(r + 1, c);
          if (c + 1 < cols - 1) carveCell(r, c + 1);
          if (r + 1 < rows - 1 && c + 1 < cols - 1) carveCell(r + 1, c + 1);
        }
      };
      if (horizFirst) {
        const dc = sc2 >= sc1 ? 1 : -1;
        for (let c = sc1; c !== sc2; c += dc) carveH(sr1, c);
        carveCorner(sr1, sc2);
        const dr = sr2 >= sr1 ? 1 : -1;
        for (let r = sr1; r !== sr2; r += dr) carveV(r, sc2);
        carveCorner(sr2, sc2);
      } else {
        const dr = sr2 >= sr1 ? 1 : -1;
        for (let r = sr1; r !== sr2; r += dr) carveV(r, sc1);
        carveCorner(sr2, sc1);
        const dc = sc2 >= sc1 ? 1 : -1;
        for (let c = sc1; c !== sc2; c += dc) carveH(sr2, c);
        carveCorner(sr2, sc2);
      }
    };

    interface HulkRoom {
      r0: number;
      c0: number;
      rh: number;
      cw: number;
      cr: number;
      cc: number;
    }

    const rooms: HulkRoom[] = [];
    const canPlaceRoom = (r0: number, c0: number, rh: number, cw: number): boolean => {
      if (r0 < 1 || c0 < 1 || r0 + rh > rows - 1 || c0 + cw > cols - 1) return false;
      // Require at least 1 full hull cell margin around every room so rooms stay distinct
      for (const rm of rooms) {
        const overlapR = r0 <= rm.r0 + rm.rh + 1 && r0 + rh + 1 >= rm.r0;
        const overlapC = c0 <= rm.c0 + rm.cw + 1 && c0 + cw + 1 >= rm.c0;
        if (overlapR && overlapC) return false;
      }
      return true;
    };

    const placeRoom = (r0: number, c0: number, rh: number, cw: number): boolean => {
      if (!canPlaceRoom(r0, c0, rh, cw)) return false;
      for (let r = r0; r < r0 + rh; r++) {
        for (let c = c0; c < c0 + cw; c++) {
          carveCell(r, c);
        }
      }
      rooms.push({
        r0,
        c0,
        rh,
        cw,
        cr: snapOdd(r0 + Math.floor(rh / 2), rows),
        cc: snapOdd(c0 + Math.floor(cw / 2), cols),
      });
      return true;
    };

    // 1) Asymmetric main command/cargo chamber near center (3x3 or 4x3)
    const mainW = scale === 'full' ? 4 : 3;
    const mainH = 3;
    const mainR = snapOdd(Math.floor(rows / 2) - 1 + Math.floor((rng() - 0.5) * 4), rows - mainH);
    const mainC = snapOdd(Math.floor(cols / 2) - 1 + Math.floor((rng() - 0.5) * 6), cols - mainW);
    placeRoom(Math.max(1, Math.min(rows - mainH - 1, mainR)), Math.max(1, Math.min(cols - mainW - 1, mainC)), mainH, mainW);

    // 2) Scatter 6 to 8 varied chambers (2x2, 3x2, 2x3, 3x3) across the entire hull
    const targetRooms = scale === 'full' ? 8 : 6;
    const roomShapes: Array<[number, number]> = [
      [2, 2],
      [2, 3],
      [3, 2],
      [3, 3],
      [2, 4],
    ];
    for (let attempt = 0; attempt < 160 && rooms.length < targetRooms; attempt++) {
      const [rh, cw] = roomShapes[Math.floor(rng() * roomShapes.length)];
      const r0 = snapOdd(1 + Math.floor(rng() * Math.max(1, rows - rh - 2)), rows);
      const c0 = snapOdd(1 + Math.floor(rng() * Math.max(1, cols - cw - 2)), cols);
      placeRoom(r0, c0, rh, cw);
    }

    // 3) Connect all chambers via Prim's Minimum Spanning Tree (guarantees 100% connectivity with crisp corridors)
    if (rooms.length > 1) {
      const connected = new Set<number>([0]);
      const connectedPairs = new Set<string>();
      while (connected.size < rooms.length) {
        let bestA = 0;
        let bestB = 0;
        let bestDist = Infinity;
        for (const a of connected) {
          for (let b = 0; b < rooms.length; b++) {
            if (connected.has(b)) continue;
            const d = Math.abs(rooms[a].cr - rooms[b].cr) + Math.abs(rooms[a].cc - rooms[b].cc);
            if (d < bestDist) {
              bestDist = d;
              bestA = a;
              bestB = b;
            }
          }
        }
        const wideArtery = connected.size <= 2; // Make 2 primary arteries double-wide!
        carveCorridor(rooms[bestA].cr, rooms[bestA].cc, rooms[bestB].cr, rooms[bestB].cc, wideArtery);
        connected.add(bestB);
        connectedPairs.add(`${Math.min(bestA, bestB)}-${Math.max(bestA, bestB)}`);
      }

      // 4) Add 3–4 flanking loop corridors between nearby unconnected chambers (Boarding Actions style)
      const candidates: Array<{ a: number; b: number; d: number }> = [];
      for (let a = 0; a < rooms.length; a++) {
        for (let b = a + 1; b < rooms.length; b++) {
          if (connectedPairs.has(`${a}-${b}`)) continue;
          const d = Math.abs(rooms[a].cr - rooms[b].cr) + Math.abs(rooms[a].cc - rooms[b].cc);
          candidates.push({ a, b, d });
        }
      }
      candidates.sort((x, y) => x.d - y.d);
      const loopCount = Math.min(candidates.length, scale === 'full' ? 4 : 3);
      for (let i = 0; i < loopCount; i++) {
        const pair = candidates[i];
        carveCorridor(rooms[pair.a].cr, rooms[pair.a].cc, rooms[pair.b].cr, rooms[pair.b].cc);
      }
    }

    // 5) Carve 3 distinct airlock entrances on each deployment side connected to the nearest chamber
    const connectAirlock = (r: number, c: number) => {
      carveCell(r, c);
      let nearest = rooms[0] ?? { cr: snapOdd(Math.floor(rows / 2), rows), cc: snapOdd(Math.floor(cols / 2), cols) };
      let bestD = Infinity;
      for (const rm of rooms) {
        const d = Math.abs(rm.cr - r) + Math.abs(rm.cc - c);
        if (d < bestD) {
          bestD = d;
          nearest = rm;
        }
      }
      carveCorridor(r, c, nearest.cr, nearest.cc);
    };

    if (isHorizontal) {
      const leftEntries = [
        snapOdd(Math.floor(rows * randRange(0.12, 0.25, rng)), rows),
        snapOdd(Math.floor(rows * randRange(0.42, 0.58, rng)), rows),
        snapOdd(Math.floor(rows * randRange(0.75, 0.88, rng)), rows),
      ];
      const rightEntries = [
        snapOdd(Math.floor(rows * randRange(0.12, 0.25, rng)), rows),
        snapOdd(Math.floor(rows * randRange(0.42, 0.58, rng)), rows),
        snapOdd(Math.floor(rows * randRange(0.75, 0.88, rng)), rows),
      ];
      leftEntries.forEach((r) => connectAirlock(r, 0));
      rightEntries.forEach((r) => connectAirlock(r, cols - 1));
    } else {
      const topEntries = [
        snapOdd(Math.floor(cols * randRange(0.12, 0.26, rng)), cols),
        snapOdd(Math.floor(cols * randRange(0.42, 0.58, rng)), cols),
        snapOdd(Math.floor(cols * randRange(0.74, 0.88, rng)), cols),
      ];
      const botEntries = [
        snapOdd(Math.floor(cols * randRange(0.12, 0.26, rng)), cols),
        snapOdd(Math.floor(cols * randRange(0.42, 0.58, rng)), cols),
        snapOdd(Math.floor(cols * randRange(0.74, 0.88, rng)), cols),
      ];
      topEntries.forEach((c) => connectAirlock(0, c));
      botEntries.forEach((c) => connectAirlock(rows - 1, c));
      if (layout === 'corners' || layout === 'diagonal') {
        connectAirlock(snapOdd(Math.floor(rows * 0.28), rows), 0);
        connectAirlock(snapOdd(Math.floor(rows * 0.72), rows), cols - 1);
      }
    }

    // 6) Carve 2 short tactical alcoves / dead-end service ducts for classic Space Hulk atmosphere
    for (let s = 0; s < 2 && rooms.length > s; s++) {
      const rm = rooms[rooms.length - 1 - s];
      const dir = Math.floor(rng() * 4);
      const len = 2 + Math.floor(rng() * 2);
      const dr = dir === 0 ? -1 : dir === 1 ? 1 : 0;
      const dc = dir === 2 ? -1 : dir === 3 ? 1 : 0;
      for (let step = 1; step <= len; step++) {
        const nr = rm.cr + dr * step;
        const nc = rm.cc + dc * step;
        if (nr >= 1 && nr < rows - 1 && nc >= 1 && nc < cols - 1) {
          carveCell(nr, nc);
        }
      }
    }

    // 7) Greedy rectangle merging of solid hull cells -> clean minimal set of wall pieces
    const visited: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] !== 1 || visited[r][c]) continue;
        let maxC = c;
        while (maxC + 1 < cols && grid[r][maxC + 1] === 1 && !visited[r][maxC + 1]) {
          maxC++;
        }
        let maxR = r;
        let canExtend = true;
        while (maxR + 1 < rows && canExtend) {
          for (let cc = c; cc <= maxC; cc++) {
            if (grid[maxR + 1][cc] !== 1 || visited[maxR + 1][cc]) {
              canExtend = false;
              break;
            }
          }
          if (canExtend) maxR++;
        }
        for (let rr = r; rr <= maxR; rr++) {
          for (let cc = c; cc <= maxC; cc++) {
            visited[rr][cc] = true;
          }
        }
        const x1 = areaX0 + c * cellW;
        const x2 = areaX0 + (maxC + 1) * cellW;
        const y1 = areaY0 + r * cellH;
        const y2 = areaY0 + (maxR + 1) * cellH;
        add(
          'Kadłub',
          'blocking',
          'rect',
          ['impassable', 'sight_blocking'],
          (x1 + x2) / 2,
          (y1 + y2) / 2,
          x2 - x1,
          y2 - y1,
          0,
        );
      }
    }

    // 8) Place tactical sci-fi Consoles (Cover) & Plasma Leaks (Dangerous) inside larger chambers
    const sortedRooms = [...rooms].sort((a, b) => b.rh * b.cw - a.rh * a.cw);
    const consoleRooms = density === 'dense' ? 5 : 3;
    sortedRooms.slice(0, consoleRooms).forEach((rm, idx) => {
      const rx = areaX0 + (rm.c0 + rm.cw * 0.5) * cellW;
      const ry = areaY0 + (rm.r0 + rm.rh * 0.5) * cellH;
      add(idx === 0 ? 'Konsola Mostka' : 'Konsola', 'cover', 'rect', ['cover'], rx, ry, 2.2, 1.3, 0);
    });
    sortedRooms.slice(consoleRooms, consoleRooms + 2).forEach((rm) => {
      const rx = areaX0 + (rm.c0 + rm.cw * 0.5) * cellW;
      const ry = areaY0 + (rm.r0 + rm.rh * 0.5) * cellH;
      add('Wyciek Plazmy', 'dangerous', 'circle', ['dangerous'], rx, ry, 2.3, 2.3, 0);
    });

    // 9) Deployment-strip airlock consoles/barricades so starting strips have tactical cover
    if (isHorizontal) {
      addPair('Konsola Śluzy', 'cover', 'rect', ['cover'], 3.4, height * 0.3, 1.4, 2.8, 0);
      addPair('Barykada Śluzy', 'cover', 'rect', ['cover'], 3.4, height * 0.7, 1.5, 3.2, 0);
    } else {
      addPair('Konsola Śluzy', 'cover', 'rect', ['cover'], width * 0.3, 3.4, 2.8, 1.4, 0);
      addPair('Barykada Śluzy', 'cover', 'rect', ['cover'], width * 0.7, 3.4, 3.2, 1.5, 0);
    }
    return pieces;
  }

  if (theme === 'jungle') {
    // Organic 180°-symmetric clusters of circular dense forests + rocky outcrops + swamps
    const flip = rng() < 0.5 ? 1 : -1;
    const fx = (f: number) => (flip > 0 ? width * f : width * (1 - f));
    const pairsForest: Array<[number, number, number]> = [
      [randRange(0.14, 0.25, rng), randRange(0.24, 0.38, rng), randRange(6.4, 8.4, rng)],
      [randRange(0.36, 0.48, rng), randRange(0.3, 0.44, rng), randRange(6.2, 7.8, rng)],
      [randRange(0.18, 0.32, rng), randRange(0.6, 0.76, rng), randRange(6.0, 7.6, rng)],
    ];
    for (const [px, py, sz] of pairsForest) {
      const x1 = fx(px);
      const y1 = height * py;
      add('Gęsty Las', 'difficult', 'circle', ['difficult', 'cover', 'dense'], x1, y1, sz, sz, 0);
      add('Gęsty Las', 'difficult', 'circle', ['difficult', 'cover', 'dense'], width - x1, height - y1, sz, sz, 0);
    }
    const pairsRock: Array<[number, number, number]> = [
      [randRange(0.28, 0.4, rng), randRange(0.46, 0.58, rng), randRange(4.0, 5.4, rng)],
      [randRange(0.44, 0.58, rng), randRange(0.2, 0.3, rng), randRange(3.8, 5.0, rng)],
      [randRange(0.1, 0.19, rng), randRange(0.44, 0.56, rng), randRange(3.6, 4.6, rng)],
    ];
    for (const [px, py, sz] of pairsRock) {
      const x1 = fx(px);
      const y1 = height * py;
      add('Skała Monolit', 'blocking', 'circle', ['impassable', 'sight_blocking'], x1, y1, sz, sz, 0);
      add('Skała Monolit', 'blocking', 'circle', ['impassable', 'sight_blocking'], width - x1, height - y1, sz, sz, 0);
    }
    const swampX = fx(randRange(0.26, 0.38, rng));
    const swampY = height * randRange(0.24, 0.34, rng);
    add('Trujące Bagno', 'dangerous', 'circle', ['dangerous', 'difficult'], width * 0.5, height * 0.5, randRange(4.4, 5.8, rng), randRange(4.4, 5.8, rng), 0);
    add('Kwaśne Bajoro', 'dangerous', 'circle', ['dangerous', 'difficult'], swampX, swampY, 4.2, 4.2, 0);
    add('Kwaśne Bajoro', 'dangerous', 'circle', ['dangerous', 'difficult'], width - swampX, height - swampY, 4.2, 4.2, 0);
    addDeploymentZoneTerrain('jungle');
    addScatterTerrain('jungle');
    return pieces;
  }

  if (theme === 'military_base') {
    // Randomized 180°-symmetric fortified base: perimeter walls, angled bastions, central citadel, trenches & mines
    const flip = rng() < 0.5 ? 1 : -1;
    const fx = (f: number) => (flip > 0 ? width * f : width * (1 - f));
    const citAng = flip * randRange(-18, 18, rng);
    add('Cytadela Centrum', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * 0.5, height * 0.5, randRange(6.5, 8.5, rng), randRange(4.4, 5.8, rng), citAng);

    const bx = fx(randRange(0.2, 0.3, rng));
    const by = height * randRange(0.28, 0.38, rng);
    const bAng = flip * randRange(-16, 16, rng);
    addLRuin('Bastion Płn', bx, by, 6.2, 4.8, bAng, flip, 1);
    addLRuin('Bastion Płd', width - bx, height - by, 6.2, 4.8, bAng, -flip, -1);

    const wx = fx(randRange(0.66, 0.78, rng));
    const wy = height * randRange(0.26, 0.36, rng);
    const wAng = flip * randRange(-22, -6, rng);
    add('Mur Fortecy', 'blocking', 'rect', ['impassable', 'sight_blocking'], wx, wy, randRange(7.5, 9.5, rng), 1.8, wAng);
    add('Mur Fortecy', 'blocking', 'rect', ['impassable', 'sight_blocking'], width - wx, height - wy, randRange(7.5, 9.5, rng), 1.8, wAng);

    const tx = fx(randRange(0.3, 0.38, rng));
    const ty = height * randRange(0.46, 0.56, rng);
    add('Okop Obrony', 'cover', 'rect', ['cover_inside'], tx, ty, 2.4, randRange(6.5, 8.5, rng), flip * randRange(-10, 10, rng));
    add('Okop Obrony', 'cover', 'rect', ['cover_inside'], width - tx, height - ty, 2.4, randRange(6.5, 8.5, rng), flip * randRange(-10, 10, rng));

    const gx = fx(randRange(0.44, 0.56, rng));
    const gy = height * randRange(0.22, 0.29, rng);
    add('Barykada Bramy', 'cover', 'rect', ['cover'], gx, gy, 6.2, 1.8, flip * randRange(-12, 12, rng));
    add('Barykada Bramy', 'cover', 'rect', ['cover'], width - gx, height - gy, 6.2, 1.8, flip * randRange(-12, 12, rng));

    const mx = fx(randRange(0.11, 0.19, rng));
    const my = height * randRange(0.44, 0.56, rng);
    add('Pole Minowe', 'dangerous', 'rect', ['dangerous'], mx, my, 4.6, 4.8, 0);
    add('Pole Minowe', 'dangerous', 'rect', ['dangerous'], width - mx, height - my, 4.6, 4.8, 0);
    addDeploymentZoneTerrain('military_base');
    addScatterTerrain('military_base');
    return pieces;
  }

  if (theme === 'city') {
    // Randomized 180°-symmetric urban street grid: city blocks, central L-complex, avenues, ruins & burning wrecks
    const flip = rng() < 0.5 ? 1 : -1;
    const fx = (f: number) => (flip > 0 ? width * f : width * (1 - f));
    const b1x = fx(randRange(0.15, 0.22, rng));
    const b1y = height * randRange(0.26, 0.34, rng);
    const b2x = fx(randRange(0.44, 0.54, rng));
    const b2y = height * randRange(0.23, 0.3, rng);
    const b3x = fx(randRange(0.78, 0.85, rng));
    const b3y = height * randRange(0.28, 0.36, rng);

    add('Kwartał', 'blocking', 'rect', ['impassable', 'sight_blocking'], b1x, b1y, width * randRange(0.16, 0.2, rng), height * randRange(0.16, 0.21, rng), 0);
    add('Kwartał', 'blocking', 'rect', ['impassable', 'sight_blocking'], width - b1x, height - b1y, width * randRange(0.16, 0.2, rng), height * randRange(0.16, 0.21, rng), 0);
    add('Kwartał', 'blocking', 'rect', ['impassable', 'sight_blocking'], b2x, b2y, width * randRange(0.14, 0.18, rng), height * randRange(0.14, 0.18, rng), 0);
    add('Kwartał', 'blocking', 'rect', ['impassable', 'sight_blocking'], width - b2x, height - b2y, width * randRange(0.14, 0.18, rng), height * randRange(0.14, 0.18, rng), 0);
    add('Kwartał', 'blocking', 'rect', ['impassable', 'sight_blocking'], b3x, b3y, width * randRange(0.16, 0.2, rng), height * randRange(0.16, 0.2, rng), 0);
    add('Kwartał', 'blocking', 'rect', ['impassable', 'sight_blocking'], width - b3x, height - b3y, width * randRange(0.16, 0.2, rng), height * randRange(0.16, 0.2, rng), 0);

    // Central L-shaped complex (randomly flipped!)
    add('Kompleks Centrum', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * (0.5 - flip * 0.03), height * 0.52, width * 0.15, height * 0.15, 0);
    add('Skrzydło Centrum', 'blocking', 'rect', ['impassable', 'sight_blocking'], width * (0.5 + flip * 0.03), height * 0.43, width * 0.08, height * 0.1, 0);

    // Street ruins, barricades, rubble & burning wrecks
    const rX = fx(randRange(0.28, 0.36, rng));
    const rY = height * randRange(0.42, 0.5, rng);
    add('Ruiny Uliczne', 'cover', 'rect', ['cover', 'unstable'], rX, rY, 5.2, 3.8, flip * randRange(-10, 10, rng));
    add('Ruiny Uliczne', 'cover', 'rect', ['cover', 'unstable'], width - rX, height - rY, 5.2, 3.8, flip * randRange(-10, 10, rng));
    const barX = fx(randRange(0.28, 0.38, rng));
    const barY = height * randRange(0.64, 0.74, rng);
    add('Barykada Alei', 'cover', 'rect', ['cover'], barX, barY, 4.8, 1.6, 0);
    add('Barykada Alei', 'cover', 'rect', ['cover'], width - barX, height - barY, 4.8, 1.6, 0);
    const rubX = fx(randRange(0.28, 0.36, rng));
    const rubY = height * randRange(0.22, 0.3, rng);
    add('Gruzowisko', 'difficult', 'rect', ['difficult', 'cover'], rubX, rubY, 4.5, 3.5, 0);
    add('Płonący Wrak', 'dangerous', 'circle', ['dangerous', 'cover'], width - rubX, height - rubY, 3.8, 3.8, 0);
    addDeploymentZoneTerrain('city');
    addScatterTerrain('city');
    return pieces;
  }

  // Default: 'balanced' — randomized 180°-symmetric WTC/GW tournament layout!
  const flip = rng() < 0.5 ? 1 : -1;
  const fx = (f: number) => (flip > 0 ? width * f : width * (1 - f));
  const cX = fx(randRange(0.42, 0.48, rng));
  const cY = height * randRange(0.39, 0.46, rng);
  const cAng = flip * randRange(-25, 25, rng);
  addLRuin('Ruiny Centrum N', cX, cY, randRange(5.6, 6.8, rng), randRange(4.4, 5.4, rng), cAng, flip, 1);
  addLRuin('Ruiny Centrum S', width - cX, height - cY, randRange(5.6, 6.8, rng), randRange(4.4, 5.4, rng), cAng, -flip, -1);

  const flX = fx(randRange(0.18, 0.27, rng));
  const flY = height * randRange(0.28, 0.39, rng);
  const flAng = flip * randRange(-32, -8, rng);
  addLRuin('Ruiny Flanki Z', flX, flY, randRange(5.8, 7.0, rng), randRange(4.2, 5.0, rng), flAng, flip, -1);
  addLRuin('Ruiny Flanki W', width - flX, height - flY, randRange(5.8, 7.0, rng), randRange(4.2, 5.0, rng), flAng, -flip, 1);

  const bX = fx(randRange(0.2, 0.3, rng));
  const bY = height * randRange(0.6, 0.72, rng);
  const bAng = flip * randRange(10, 32, rng);
  add('Barykada Korytarza', 'cover', 'rect', ['cover'], bX, bY, 6.5, 1.8, bAng);
  add('Barykada Korytarza', 'cover', 'rect', ['cover'], width - bX, height - bY, 6.5, 1.8, bAng);

  const lX = fx(randRange(0.6, 0.74, rng));
  const lY = height * randRange(0.22, 0.34, rng);
  const lSz = randRange(5.8, 7.2, rng);
  add('Gęsty Las', 'difficult', 'circle', ['difficult', 'cover', 'dense'], lX, lY, lSz, lSz, 0);
  add('Gęsty Las', 'difficult', 'circle', ['difficult', 'cover', 'dense'], width - lX, height - lY, lSz, lSz, 0);

  const dX = fx(randRange(0.11, 0.19, rng));
  const dY = height * randRange(0.45, 0.56, rng);
  add('Strefa Toksyczna', 'dangerous', 'circle', ['dangerous'], dX, dY, 4.2, 4.2, 0);
  add('Strefa Toksyczna', 'dangerous', 'circle', ['dangerous'], width - dX, height - dY, 4.2, 4.2, 0);
  addDeploymentZoneTerrain('balanced');
  addScatterTerrain('balanced');
  return pieces;
}

/** Backwards-compatible alias */
export function generateBalancedTerrain(
  scale: GameScale,
  rng: () => number = Math.random,
): TerrainPiece[] {
  return generateThemedTerrain(scale, 'balanced', rng);
}

export function getDiagonalMaxS(tableW: number, tableH: number): number {
  // Guarantees at least 24" perpendicular distance between opposing diagonal deployment zones
  return Math.max(0.42, 1 - 12 * Math.hypot(1 / tableW, 1 / tableH));
}

export function getCornerBoxSize(tableW: number, tableH: number): { w: number; h: number } {
  // Two top corners (AI) vs two bottom corners (Player) with >= 24" vertical gap
  const h = Math.min(12, Math.max(8, (tableH - 24) / 2));
  const w = Math.min(20, Math.round(tableW * 0.34));
  return { w, h };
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
    // AI uses the two TOP corners (left + right), Player uses the two BOTTOM corners (left + right), >=24" apart
    const box = getCornerBoxSize(tableW, tableH);
    const useRightCorner = index % 2 === 1;
    const x = useRightCorner
      ? randRange(tableW - box.w + 2.5, tableW - 2.5, rng)
      : randRange(2.5, box.w - 2.5, rng);
    const y =
      side === 'ai'
        ? randRange(2.5, box.h - 2, rng)
        : randRange(tableH - box.h + 2, tableH - 2.5, rng);
    return { x, y };
  }

  if (layout === 'diagonal') {
    // AI in top-left triangle (x/W + y/H <= sMax), Player in bottom-right (x/W + y/H >= 2 - sMax), >=24" apart
    const sMax = getDiagonalMaxS(tableW, tableH);
    const t = Math.max(0.12, Math.min(0.88, frac + (rng() - 0.5) * 0.14));
    const fill = randRange(0.35, 0.8, rng) * sMax;
    const ax = Math.max(3, Math.min(tableW - 3, t * fill * tableW));
    const ay = Math.max(3, Math.min(tableH - 3, (1 - t) * fill * tableH));
    if (side === 'ai') return { x: ax, y: ay };
    return { x: tableW - ax, y: tableH - ay };
  }

  // Default: 'top_bottom' (classic 12" long edges, 24" gap on 48" table)
  const y = side === 'ai' ? randRange(3.5, 9.5, rng) : randRange(tableH - 9.5, tableH - 3.5, rng);
  const x = Math.max(4, Math.min(tableW - 4, 4 + frac * (tableW - 8) + jitter()));
  return { x, y };
}

/**
 * Clamps a model position inside its side's deployment zone during the Deploy phase.
 * Supports OPR Scout (+9" beyond zone) and Ambush/Infiltrate (anywhere on table).
 */
export function clampToDeploymentZone(
  pt: Vec2,
  radius: number,
  side: FactionSide,
  layout: DeploymentLayout,
  tableW: number,
  tableH: number,
  extraReachInches = 0,
  unrestricted = false,
): Vec2 {
  let x = Math.max(radius, Math.min(tableW - radius, pt.x));
  let y = Math.max(radius, Math.min(tableH - radius, pt.y));
  if (unrestricted) return { x, y };

  if (layout === 'left_right') {
    const depth = Math.min(tableW - radius * 2, 12 + extraReachInches);
    if (side === 'ai') x = Math.min(depth - radius, x);
    else x = Math.max(tableW - depth + radius, x);
    return { x, y };
  }

  if (layout === 'corners') {
    const box = getCornerBoxSize(tableW, tableH);
    const qw = Math.min(tableW / 2, box.w + extraReachInches);
    const qh = Math.min(tableH - radius * 2, box.h + extraReachInches);
    // Clamp vertically to AI top corners or Player bottom corners
    if (side === 'ai') y = Math.min(qh - radius, y);
    else y = Math.max(tableH - qh + radius, y);
    // Snap horizontally into whichever of the two adjacent corners (left or right) is closer
    if (x > qw - radius && x < tableW - qw + radius) {
      x = x < tableW / 2 ? qw - radius : tableW - qw + radius;
    }
    return { x, y };
  }

  if (layout === 'diagonal') {
    const sMax = getDiagonalMaxS(tableW, tableH);
    const extraFrac = extraReachInches * Math.hypot(1 / tableW, 1 / tableH);
    const s = x / tableW + y / tableH;
    if (side === 'ai') {
      const maxS = Math.min(1.8, sMax + extraFrac);
      if (s > maxS) {
        const excess = (s - maxS) / 2;
        x = Math.max(radius, x - excess * tableW);
        y = Math.max(radius, y - excess * tableH);
      }
    } else {
      const minS = Math.max(0.2, 2 - sMax - extraFrac);
      if (s < minS) {
        const deficit = (minS - s) / 2;
        x = Math.min(tableW - radius, x + deficit * tableW);
        y = Math.min(tableH - radius, y + deficit * tableH);
      }
    }
    return { x, y };
  }

  // Default: 'top_bottom'
  const depth = Math.min(tableH - radius * 2, 12 + extraReachInches);
  if (side === 'ai') y = Math.min(depth - radius, y);
  else y = Math.max(tableH - depth + radius, y);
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
