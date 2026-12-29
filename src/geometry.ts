import type {
  LosRay,
  LosStatus,
  ModelToken,
  TabletopUnit,
  TerrainPiece,
  UnitLosResult,
  Vec2,
} from './types.ts';

const EPS = 1e-6;

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function distPoints(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Edge-to-edge distance between two circular bases in inches (clamped to >= 0).
 */
export function distBaseToBase(a: Pick<ModelToken, 'x' | 'y' | 'radius'>, b: Pick<ModelToken, 'x' | 'y' | 'radius'>): number {
  return Math.max(0, Math.hypot(b.x - a.x, b.y - a.y) - a.radius - b.radius);
}

/**
 * Transforms a world-space point into the terrain rectangle's local space
 * (centered at 0,0, axis-aligned with half-extents w/2, h/2).
 */
export function worldToTerrainLocal(pt: Vec2, terrain: TerrainPiece): Vec2 {
  const dx = pt.x - terrain.x;
  const dy = pt.y - terrain.y;
  const rad = -degToRad(terrain.angle);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: dx * cos - dy * sin,
    y: dx * sin + dy * cos,
  };
}

export function terrainLocalToWorld(local: Vec2, terrain: TerrainPiece): Vec2 {
  const rad = degToRad(terrain.angle);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: terrain.x + local.x * cos - local.y * sin,
    y: terrain.y + local.x * sin + local.y * cos,
  };
}

export function pointInTerrain(pt: Vec2, terrain: TerrainPiece): boolean {
  const local = worldToTerrainLocal(pt, terrain);
  return Math.abs(local.x) <= terrain.w / 2 + EPS && Math.abs(local.y) <= terrain.h / 2 + EPS;
}

export function circleIntersectsTerrain(
  center: Vec2,
  radius: number,
  terrain: TerrainPiece,
): boolean {
  const local = worldToTerrainLocal(center, terrain);
  const hw = terrain.w / 2;
  const hh = terrain.h / 2;
  const clampedX = Math.max(-hw, Math.min(hw, local.x));
  const clampedY = Math.max(-hh, Math.min(hh, local.y));
  const dx = local.x - clampedX;
  const dy = local.y - clampedY;
  return dx * dx + dy * dy < radius * radius - EPS;
}

/**
 * Slab-method line segment vs rotated rectangle intersection test.
 */
export function segmentIntersectsTerrain(
  a: Vec2,
  b: Vec2,
  terrain: TerrainPiece,
): boolean {
  const la = worldToTerrainLocal(a, terrain);
  const lb = worldToTerrainLocal(b, terrain);
  const dx = lb.x - la.x;
  const dy = lb.y - la.y;
  const hw = terrain.w / 2;
  const hh = terrain.h / 2;

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < EPS) {
    if (la.x < -hw || la.x > hw) return false;
  } else {
    let t1 = (-hw - la.x) / dx;
    let t2 = (hw - la.x) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dy) < EPS) {
    if (la.y < -hh || la.y > hh) return false;
  } else {
    let t1 = (-hh - la.y) / dy;
    let t2 = (hh - la.y) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin;
}

/**
 * Evaluates LOS from one model to another against all terrain pieces.
 * - Any 'blocking' terrain intersected -> 'blocked'
 * - Otherwise, if target is inside 'cover' or 'difficult' (forest/ruins) or ray crosses 'cover' -> 'cover'
 * - Otherwise -> 'clear'
 */
export function evaluateModelLOS(
  shooter: Pick<ModelToken, 'id' | 'x' | 'y' | 'radius'>,
  target: Pick<ModelToken, 'id' | 'x' | 'y' | 'radius'>,
  terrains: TerrainPiece[],
): LosRay {
  const from: Vec2 = { x: shooter.x, y: shooter.y };
  const to: Vec2 = { x: target.x, y: target.y };
  const distance = distBaseToBase(shooter, target);

  // Check center-to-center plus slight tangent offsets so edge-peeking works naturally
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);
  const samplePairs: Array<[Vec2, Vec2]> = [
    [from, to],
    [
      { x: from.x + perpX * shooter.radius * 0.65, y: from.y + perpY * shooter.radius * 0.65 },
      { x: to.x + perpX * target.radius * 0.65, y: to.y + perpY * target.radius * 0.65 },
    ],
    [
      { x: from.x - perpX * shooter.radius * 0.65, y: from.y - perpY * shooter.radius * 0.65 },
      { x: to.x - perpX * target.radius * 0.65, y: to.y - perpY * target.radius * 0.65 },
    ],
  ];

  const blockingTerrains = terrains.filter((t) => t.kind === 'blocking');
  const coverTerrains = terrains.filter((t) => t.kind === 'cover');

  let bestStatus: LosStatus = 'blocked';
  let bestFrom = from;
  let bestTo = to;

  for (const [sFrom, sTo] of samplePairs) {
    const isBlocked = blockingTerrains.some((t) => segmentIntersectsTerrain(sFrom, sTo, t));
    if (isBlocked) {
      continue;
    }
    const targetInCover = coverTerrains.some((t) =>
      circleIntersectsTerrain(to, target.radius * 0.5, t),
    );
    const rayCrossesCover = coverTerrains.some((t) => {
      // Shooting OUT of cover you stand in does not grant cover to the enemy
      if (pointInTerrain(from, t) && !pointInTerrain(to, t)) {
        return false;
      }
      return segmentIntersectsTerrain(sFrom, sTo, t);
    });
    const status: LosStatus = targetInCover || rayCrossesCover ? 'cover' : 'clear';
    if (status === 'clear') {
      bestStatus = 'clear';
      bestFrom = sFrom;
      bestTo = sTo;
      break;
    }
    if (bestStatus === 'blocked') {
      bestStatus = 'cover';
      bestFrom = sFrom;
      bestTo = sTo;
    }
  }

  return {
    from: bestFrom,
    to: bestTo,
    status: bestStatus,
    shooterModelId: shooter.id,
    targetModelId: target.id,
    distance,
  };
}

/**
 * Evaluates LOS from an entire attacking unit to a target unit.
 * In OPR, if most target models are in/behind cover, the target unit gets Cover (+1 Def).
 */
export function evaluateUnitLOS(
  attacker: TabletopUnit,
  target: TabletopUnit,
  terrains: TerrainPiece[],
  weaponRange?: number,
): UnitLosResult {
  const aliveShooters = attacker.models.filter((m) => m.alive);
  const aliveTargets = target.models.filter((m) => m.alive);

  if (aliveShooters.length === 0 || aliveTargets.length === 0) {
    return {
      status: 'blocked',
      minDistance: Infinity,
      shootersWithLos: 0,
      totalAliveShooters: aliveShooters.length,
      coverApplies: false,
      rays: [],
    };
  }

  let minDistance = Infinity;
  let shootersWithLos = 0;
  let clearShooters = 0;
  let coverShooters = 0;
  const rays: LosRay[] = [];

  for (const shooter of aliveShooters) {
    let bestRay: LosRay | null = null;
    for (const tgt of aliveTargets) {
      const ray = evaluateModelLOS(shooter, tgt, terrains);
      if (ray.distance < minDistance) {
        minDistance = ray.distance;
      }
      if (weaponRange !== undefined && weaponRange > 0 && ray.distance > weaponRange + 0.05) {
        continue;
      }
      if (!bestRay) {
        bestRay = ray;
      } else {
        const rank = (s: LosStatus) => (s === 'clear' ? 2 : s === 'cover' ? 1 : 0);
        if (
          rank(ray.status) > rank(bestRay.status) ||
          (rank(ray.status) === rank(bestRay.status) && ray.distance < bestRay.distance)
        ) {
          bestRay = ray;
        }
      }
    }

    if (bestRay) {
      rays.push(bestRay);
      if (bestRay.status !== 'blocked') {
        shootersWithLos++;
        if (bestRay.status === 'clear') clearShooters++;
        else coverShooters++;
      }
    }
  }

  if (shootersWithLos === 0) {
    return {
      status: 'blocked',
      minDistance,
      shootersWithLos: 0,
      totalAliveShooters: aliveShooters.length,
      coverApplies: false,
      rays,
    };
  }

  // Cover applies if most visible shots hit cover (or target unit is mostly inside cover)
  const coverTerrains = terrains.filter((t) => t.kind === 'cover');
  const targetsInCover = aliveTargets.filter((t) =>
    coverTerrains.some((ter) => circleIntersectsTerrain({ x: t.x, y: t.y }, t.radius * 0.5, ter)),
  ).length;
  const coverApplies =
    targetsInCover > aliveTargets.length / 2 || coverShooters >= clearShooters && coverShooters > 0;

  return {
    status: coverApplies ? 'cover' : 'clear',
    minDistance,
    shootersWithLos,
    totalAliveShooters: aliveShooters.length,
    coverApplies,
    rays,
  };
}

/**
 * Checks OPR unit coherency:
 * - Each model must be within 1" (base-to-base) of at least one other model in the unit
 * - All models must be within 9" of every other model (for multi-model units)
 */
export function checkUnitCoherency(unit: TabletopUnit): {
  coherent: boolean;
  brokenModelIds: string[];
} {
  const alive = unit.models.filter((m) => m.alive);
  if (alive.length <= 1) {
    return { coherent: true, brokenModelIds: [] };
  }

  const broken = new Set<string>();
  for (let i = 0; i < alive.length; i++) {
    let minNeighbor = Infinity;
    let maxSpan = 0;
    for (let j = 0; j < alive.length; j++) {
      if (i === j) continue;
      const d = distBaseToBase(alive[i], alive[j]);
      if (d < minNeighbor) minNeighbor = d;
      if (d > maxSpan) maxSpan = d;
    }
    if (minNeighbor > 1.05 || maxSpan > 9.05) {
      broken.add(alive[i].id);
    }
  }

  return {
    coherent: broken.size === 0,
    brokenModelIds: [...broken],
  };
}

/**
 * Clamps a position inside table bounds and pushes it outside any 'blocking' terrain.
 */
export function resolveBlockingCollision(
  pt: Vec2,
  radius: number,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  ignoreBlocking = false,
): Vec2 {
  let x = Math.max(radius, Math.min(tableW - radius, pt.x));
  let y = Math.max(radius, Math.min(tableH - radius, pt.y));

  if (ignoreBlocking) {
    return { x, y };
  }

  const blockers = terrains.filter((t) => t.kind === 'blocking');
  for (let iter = 0; iter < 3; iter++) {
    for (const terrain of blockers) {
      if (!circleIntersectsTerrain({ x, y }, radius, terrain)) continue;
      const local = worldToTerrainLocal({ x, y }, terrain);
      const hw = terrain.w / 2;
      const hh = terrain.h / 2;
      const clampedX = Math.max(-hw, Math.min(hw, local.x));
      const clampedY = Math.max(-hh, Math.min(hh, local.y));
      let dx = local.x - clampedX;
      let dy = local.y - clampedY;
      const dist = Math.hypot(dx, dy);

      let pushedLocal: Vec2;
      if (dist < EPS) {
        // Center is inside rectangle: push out via nearest edge
        const penX = hw - Math.abs(local.x);
        const penY = hh - Math.abs(local.y);
        if (penX < penY) {
          pushedLocal = {
            x: (local.x >= 0 ? hw : -hw) + (local.x >= 0 ? radius + 0.05 : -(radius + 0.05)),
            y: local.y,
          };
        } else {
          pushedLocal = {
            x: local.x,
            y: (local.y >= 0 ? hh : -hh) + (local.y >= 0 ? radius + 0.05 : -(radius + 0.05)),
          };
        }
      } else {
        const push = radius + 0.05 - dist;
        pushedLocal = {
          x: local.x + (dx / dist) * push,
          y: local.y + (dy / dist) * push,
        };
      }
      const world = terrainLocalToWorld(pushedLocal, terrain);
      x = Math.max(radius, Math.min(tableW - radius, world.x));
      y = Math.max(radius, Math.min(tableH - radius, world.y));
    }
  }

  return { x, y };
}

/**
 * Checks whether a movement segment crosses any terrain of a given kind.
 */
export function movementCrossesTerrainKind(
  from: Vec2,
  to: Vec2,
  radius: number,
  terrains: TerrainPiece[],
  kind: TerrainPiece['kind'],
): boolean {
  return terrains
    .filter((t) => t.kind === kind)
    .some(
      (t) =>
        segmentIntersectsTerrain(from, to, t) ||
        circleIntersectsTerrain(to, radius * 0.6, t),
    );
}

/**
 * Lightweight A* pathfinder on a 2" grid (with 8-directional movement) so AI units
 * cleanly navigate around 'blocking' terrain instead of getting stuck on walls.
 */
export function findPathAvoidingBlocking(
  from: Vec2,
  to: Vec2,
  maxDistance: number,
  radius: number,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  ignoreBlocking = false,
): Vec2[] {
  if (maxDistance <= 0.05) return [from];

  const blockers = ignoreBlocking ? [] : terrains.filter((t) => t.kind === 'blocking');

  // Fast path: straight line has no blocking obstacle
  const directClear = !blockers.some((t) => segmentIntersectsTerrain(from, to, t));
  if (directClear) {
    const d = distPoints(from, to);
    if (d <= maxDistance) {
      return [from, resolveBlockingCollision(to, radius, terrains, tableW, tableH, ignoreBlocking)];
    }
    const ratio = maxDistance / Math.max(d, EPS);
    const step = {
      x: from.x + (to.x - from.x) * ratio,
      y: from.y + (to.y - from.y) * ratio,
    };
    return [from, resolveBlockingCollision(step, radius, terrains, tableW, tableH, ignoreBlocking)];
  }

  // Grid A* (cell size 2")
  const cell = 2;
  const cols = Math.ceil(tableW / cell);
  const rows = Math.ceil(tableH / cell);
  const toGrid = (p: Vec2) => ({
    gx: Math.max(0, Math.min(cols - 1, Math.floor(p.x / cell))),
    gy: Math.max(0, Math.min(rows - 1, Math.floor(p.y / cell))),
  });
  const toWorld = (gx: number, gy: number): Vec2 => ({
    x: Math.min(tableW - radius, Math.max(radius, (gx + 0.5) * cell)),
    y: Math.min(tableH - radius, Math.max(radius, (gy + 0.5) * cell)),
  });

  const startG = toGrid(from);
  const goalG = toGrid(to);
  const key = (gx: number, gy: number) => gy * cols + gx;

  const blockedGrid = new Uint8Array(cols * rows);
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (gx === startG.gx && gy === startG.gy) continue;
      if (gx === goalG.gx && gy === goalG.gy) continue;
      const wp = toWorld(gx, gy);
      if (blockers.some((t) => circleIntersectsTerrain(wp, radius + 0.25, t))) {
        blockedGrid[key(gx, gy)] = 1;
      }
    }
  }

  const gScore = new Float32Array(cols * rows).fill(Infinity);
  const fScore = new Float32Array(cols * rows).fill(Infinity);
  const cameFrom = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);

  const startK = key(startG.gx, startG.gy);
  const goalK = key(goalG.gx, goalG.gy);
  gScore[startK] = 0;
  fScore[startK] = Math.hypot(goalG.gx - startG.gx, goalG.gy - startG.gy);

  const open: number[] = [startK];
  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  let bestNode = startK;
  let bestDistToGoal = fScore[startK];

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestIdx]]) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    if (current === goalK) {
      bestNode = current;
      break;
    }
    if (closed[current]) continue;
    closed[current] = 1;

    const cx = current % cols;
    const cy = Math.floor(current / cols);
    const hNow = Math.hypot(goalG.gx - cx, goalG.gy - cy);
    if (hNow < bestDistToGoal) {
      bestDistToGoal = hNow;
      bestNode = current;
    }

    for (const [dx, dy, cost] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nk = key(nx, ny);
      if (closed[nk] || blockedGrid[nk]) continue;
      const tentative = gScore[current] + cost;
      if (tentative < gScore[nk]) {
        cameFrom[nk] = current;
        gScore[nk] = tentative;
        fScore[nk] = tentative + Math.hypot(goalG.gx - nx, goalG.gy - ny);
        open.push(nk);
      }
    }
  }

  // Reconstruct path
  const rawWaypoints: Vec2[] = [];
  let cur = bestNode;
  while (cur !== -1 && cur !== startK) {
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    rawWaypoints.push(toWorld(cx, cy));
    cur = cameFrom[cur];
  }
  rawWaypoints.reverse();
  if (bestNode === goalK && rawWaypoints.length > 0) {
    rawWaypoints[rawWaypoints.length - 1] = to;
  }

  // Clip path to maxDistance
  const result: Vec2[] = [from];
  let spent = 0;
  let prev = from;
  for (const wp of rawWaypoints) {
    const segLen = distPoints(prev, wp);
    if (spent + segLen >= maxDistance) {
      const remain = maxDistance - spent;
      const ratio = segLen > EPS ? remain / segLen : 0;
      const clipped = resolveBlockingCollision(
        { x: prev.x + (wp.x - prev.x) * ratio, y: prev.y + (wp.y - prev.y) * ratio },
        radius,
        terrains,
        tableW,
        tableH,
        ignoreBlocking,
      );
      result.push(clipped);
      break;
    }
    const safeWp = resolveBlockingCollision(wp, radius, terrains, tableW, tableH, ignoreBlocking);
    result.push(safeWp);
    spent += segLen;
    prev = safeWp;
  }

  return result;
}

/**
 * Computes actual travel distance between two points:
 * - Straight-line if Flying (ignoreBlocking) or if no Blocking terrain lies on the segment.
 * - Shortest A* path length around Blocking obstacles otherwise.
 */
export function computePathDistance(
  from: Vec2,
  to: Vec2,
  radius: number,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  ignoreBlocking = false,
): number {
  const direct = distPoints(from, to);
  if (ignoreBlocking || direct < 0.05 || terrains.length === 0) return direct;
  const blockers = terrains.filter((t) => t.kind === 'blocking');
  if (blockers.length === 0 || !blockers.some((t) => segmentIntersectsTerrain(from, to, t))) {
    return direct;
  }
  const path = findPathAvoidingBlocking(
    from,
    to,
    999,
    radius,
    terrains,
    tableW,
    tableH,
    false,
  );
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += distPoints(path[i - 1], path[i]);
  }
  return Math.max(direct, total);
}
