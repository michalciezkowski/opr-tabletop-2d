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
  layout: DeploymentLayout = 'top_bottom',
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
    // Procedural Space Hulk deck with 180-degree POINT SYMMETRY (through table center),
    // automatically oriented to match DeploymentLayout (top_bottom vs left_right vs corners/diagonal)!
    const isHorizontal = layout === 'left_right';
    const margin = 7.5;
    const areaX0 = isHorizontal ? margin : 0;
    const areaY0 = isHorizontal ? 0 : margin;
    const areaW = isHorizontal ? width - margin * 2 : width;
    const areaH = isHorizontal ? height : height - margin * 2;

    const cols = Math.max(10, Math.round(areaW / 2.4));
    const rows = Math.max(10, Math.round(areaH / 2.45));
    const cellW = areaW / cols;
    const cellH = areaH / rows;

    // 1 = solid hull wall, 0 = open corridor / room
    const grid: number[][] = Array.from({ length: rows }, () => Array(cols).fill(1));

    const carveSym = (r: number, c: number) => {
      if (r < 0 || r >= rows || c < 0 || c >= cols) return;
      grid[r][c] = 0;
      grid[rows - 1 - r][cols - 1 - c] = 0;
    };

    const carveRectSym = (r0: number, c0: number, rh: number, cw: number) => {
      for (let r = r0; r < r0 + rh; r++) {
        for (let c = c0; c < c0 + cw; c++) {
          carveSym(r, c);
        }
      }
    };

    const carveLPathSym = (r1: number, c1: number, r2: number, c2: number, wide = false) => {
      const horizFirst = rng() < 0.5;
      const stepCell = (r: number, c: number) => {
        carveSym(r, c);
        if (wide) {
          carveSym(r, Math.min(cols - 1, c + 1));
          carveSym(Math.min(rows - 1, r + 1), c);
        }
      };
      if (horizFirst) {
        const dc = c2 >= c1 ? 1 : -1;
        for (let c = c1; c !== c2; c += dc) stepCell(r1, c);
        const dr = r2 >= r1 ? 1 : -1;
        for (let r = r1; r !== r2; r += dr) stepCell(r, c2);
        stepCell(r2, c2);
      } else {
        const dr = r2 >= r1 ? 1 : -1;
        for (let r = r1; r !== r2; r += dr) stepCell(r, c1);
        const dc = c2 >= c1 ? 1 : -1;
        for (let c = c1; c !== c2; c += dc) stepCell(r2, c);
        stepCell(r2, c2);
      }
    };

    const midR = Math.floor(rows / 2);
    const midC = Math.floor(cols / 2);

    // 1) Central command chamber (3x3 or 4x3 cells -> ~7.2"x7.5", fits 4+ models abreast)
    const centerW = cols >= 24 ? 4 : 3;
    const centerH = rows >= 18 ? 4 : 3;
    carveRectSym(
      midR - Math.floor(centerH / 2),
      midC - Math.floor(centerW / 2),
      centerH,
      centerW,
    );

    // 2) Random rooms in one half (mirrored by point into opposite half -> 4 to 6 side rooms!)
    const roomCount = Math.max(cols, rows) >= 24 ? 3 : 2;
    const roomCenters: Array<{ r: number; c: number }> = [];
    for (let i = 0; i < roomCount; i++) {
      const rw = 2 + Math.floor(rng() * 2);
      const rh = 2 + Math.floor(rng() * 2);
      if (isHorizontal) {
        const segH = Math.floor((rows - 4) / roomCount);
        const rMin = 1 + i * segH;
        const rMax = Math.max(rMin, Math.min(rows - rh - 1, rMin + segH - rh));
        const r0 = rMin + Math.floor(rng() * (rMax - rMin + 1));
        const c0 = 1 + Math.floor(rng() * Math.max(1, midC - rw));
        carveRectSym(r0, c0, rh, rw);
        roomCenters.push({ r: r0 + Math.floor(rh / 2), c: c0 + Math.floor(rw / 2) });
      } else {
        const segW = Math.floor((cols - 4) / roomCount);
        const cMin = 1 + i * segW;
        const cMax = Math.max(cMin, Math.min(cols - rw - 1, cMin + segW - rw));
        const c0 = cMin + Math.floor(rng() * (cMax - cMin + 1));
        const r0 = 1 + Math.floor(rng() * Math.max(1, midR - rh));
        carveRectSym(r0, c0, rh, rw);
        roomCenters.push({ r: r0 + Math.floor(rh / 2), c: c0 + Math.floor(rw / 2) });
      }
    }

    // 3) Connect each room to the central chamber (mix of narrow 1-model & wide corridors)
    roomCenters.forEach((rc, idx) => {
      carveLPathSym(rc.r, rc.c, midR, midC, idx === 0);
    });

    // 4) Connect neighboring rooms with narrow 2.4" flanking corridors
    for (let i = 0; i < roomCenters.length - 1; i++) {
      carveLPathSym(roomCenters[i].r, roomCenters[i].c, roomCenters[i + 1].r, roomCenters[i + 1].c, false);
    }

    // 5) Carve 3 asymmetrical entrances from the staging bay (oriented to match deployment layout!)
    if (isHorizontal) {
      const entryRows = [
        1 + Math.floor(rng() * Math.max(2, Math.floor(rows * 0.22))),
        Math.floor(rows * 0.38) + Math.floor(rng() * Math.max(2, Math.floor(rows * 0.24))),
        Math.floor(rows * 0.72) + Math.floor(rng() * Math.max(2, Math.floor(rows * 0.22))),
      ];
      entryRows.forEach((er, idx) => {
        const target = roomCenters[idx % roomCenters.length] ?? { r: midR, c: midC };
        carveLPathSym(Math.min(rows - 2, er), 0, target.r, target.c, idx === 1);
      });
      // Extra cross-corridor between top & bottom
      const loopC = 2 + Math.floor(rng() * Math.max(1, midC - 2));
      const loopR1 = 1 + Math.floor(rng() * Math.floor(rows * 0.3));
      const loopR2 = rows - 2 - Math.floor(rng() * Math.floor(rows * 0.3));
      carveLPathSym(loopR1, loopC, loopR2, loopC, false);
    } else {
      const entryCols = [
        1 + Math.floor(rng() * Math.max(2, Math.floor(cols * 0.22))),
        Math.floor(cols * 0.38) + Math.floor(rng() * Math.max(2, Math.floor(cols * 0.24))),
        Math.floor(cols * 0.72) + Math.floor(rng() * Math.max(2, Math.floor(cols * 0.22))),
      ];
      entryCols.forEach((ec, idx) => {
        const target = roomCenters[idx % roomCenters.length] ?? { r: midR, c: midC };
        carveLPathSym(0, Math.min(cols - 2, ec), target.r, target.c, idx === 1);
      });
      const loopR = 2 + Math.floor(rng() * Math.max(1, midR - 2));
      const loopC1 = 1 + Math.floor(rng() * Math.floor(cols * 0.3));
      const loopC2 = cols - 2 - Math.floor(rng() * Math.floor(cols * 0.3));
      carveLPathSym(loopR, loopC1, loopR, loopC2, false);
      // For diagonal / corners layouts, also carve side airlocks on left/right edges!
      if (layout === 'corners' || layout === 'diagonal') {
        const sideR = 2 + Math.floor(rng() * Math.max(2, midR - 2));
        carveLPathSym(sideR, 0, roomCenters[0]?.r ?? midR, roomCenters[0]?.c ?? midC, false);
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

    // 8) Point-symmetric tactical consoles (Cover) & plasma leaks (Dangerous) inside rooms
    add('Konsola', 'cover', 'rect', ['cover'], width / 2, height / 2, 2.4, 1.4, 0);
    if (roomCenters.length > 0) {
      const r0 = roomCenters[0];
      const rx = areaX0 + (r0.c + 0.5) * cellW;
      const ry = areaY0 + (r0.r + 0.5) * cellH;
      add('Barykada', 'cover', 'rect', ['cover'], rx, ry, 2.2, 1.2, 0);
      add('Barykada', 'cover', 'rect', ['cover'], width - rx, height - ry, 2.2, 1.2, 0);
    }
    if (roomCenters.length > 1) {
      const r1 = roomCenters[1];
      const rx = areaX0 + (r1.c + 0.5) * cellW;
      const ry = areaY0 + (r1.r + 0.5) * cellH;
      add('Wyciek Plazmy', 'dangerous', 'circle', ['dangerous'], rx, ry, 2.4, 2.4, 0);
      add('Wyciek Plazmy', 'dangerous', 'circle', ['dangerous'], width - rx, height - ry, 2.4, 2.4, 0);
    }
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
    const qw = Math.min(tableW - radius * 2, tableW * 0.42 + extraReachInches);
    const qh = Math.min(tableH - radius * 2, tableH * 0.42 + extraReachInches);
    if (side === 'ai') {
      x = Math.min(qw - radius, x);
      y = Math.min(qh - radius, y);
    } else {
      x = Math.max(tableW - qw + radius, x);
      y = Math.max(tableH - qh + radius, y);
    }
    return { x, y };
  }

  if (layout === 'diagonal') {
    const extraFrac = extraReachInches / Math.min(tableW, tableH);
    const s = x / tableW + y / tableH;
    if (side === 'ai') {
      const maxS = Math.min(1.8, 0.72 + extraFrac);
      if (s > maxS) {
        const excess = (s - maxS) / 2;
        x = Math.max(radius, x - excess * tableW);
        y = Math.max(radius, y - excess * tableH);
      }
    } else {
      const minS = Math.max(0.2, 1.28 - extraFrac);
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
