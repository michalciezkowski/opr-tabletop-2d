import type {
  LosRay,
  LosStatus,
  ModelToken,
  TabletopUnit,
  TerrainPiece,
  TerrainTrait,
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
export function distBaseToBase(
  a: Pick<ModelToken, 'x' | 'y' | 'radius'>,
  b: Pick<ModelToken, 'x' | 'y' | 'radius'>,
): number {
  return Math.max(0, Math.hypot(b.x - a.x, b.y - a.y) - a.radius - b.radius);
}

/**
 * Returns the effective traits of a terrain piece (backwards compatible with legacy saves without traits[]).
 */
export function getTerrainTraits(terrain: TerrainPiece): TerrainTrait[] {
  if (Array.isArray(terrain.traits) && terrain.traits.length > 0) {
    return terrain.traits;
  }
  switch (terrain.kind) {
    case 'blocking':
      return ['impassable', 'sight_blocking'];
    case 'cover':
      return ['cover'];
    case 'difficult':
      return ['difficult'];
    case 'dangerous':
      return ['dangerous'];
    default:
      return [];
  }
}

export function terrainHasTrait(terrain: TerrainPiece, trait: TerrainTrait): boolean {
  return getTerrainTraits(terrain).includes(trait);
}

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

function getCircleRadius(terrain: TerrainPiece): number {
  return Math.max(0.5, (terrain.w + terrain.h) / 4);
}

export function pointInTerrain(pt: Vec2, terrain: TerrainPiece): boolean {
  if (terrain.shape === 'circle') {
    const r = getCircleRadius(terrain);
    return distPoints(pt, terrain) <= r + EPS;
  }
  const local = worldToTerrainLocal(pt, terrain);
  return Math.abs(local.x) <= terrain.w / 2 + EPS && Math.abs(local.y) <= terrain.h / 2 + EPS;
}

export function circleIntersectsTerrain(
  center: Vec2,
  radius: number,
  terrain: TerrainPiece,
): boolean {
  if (terrain.shape === 'circle') {
    const r = getCircleRadius(terrain) + radius;
    return distPoints(center, terrain) < r - EPS;
  }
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
 * Line segment vs terrain (rotated rectangle OR circle) intersection test.
 */
export function segmentIntersectsTerrain(
  a: Vec2,
  b: Vec2,
  terrain: TerrainPiece,
): boolean {
  if (terrain.shape === 'circle') {
    const r = getCircleRadius(terrain);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < EPS) return distPoints(a, terrain) <= r + EPS;
    const t = Math.max(
      0,
      Math.min(1, ((terrain.x - a.x) * dx + (terrain.y - a.y) * dy) / lenSq),
    );
    const closest = { x: a.x + t * dx, y: a.y + t * dy };
    return distPoints(closest, terrain) <= r + EPS;
  }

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
 * Evaluates LOS from one model to another against multi-trait OPR v3.6 terrains:
 * - 'sight_blocking': blocks LOS completely
 * - 'dense': allows LOS INTO and OUT OF terrain, but blocks shooting THROUGH to the other side!
 * - 'cover': grants +1 Def if target is inside OR ray passes through (when shooter isn't inside same terrain)
 * - 'cover_inside' (Trenches): grants +1 Def ONLY if target's base is inside the terrain (NOT behind it!)
 */
export function evaluateModelLOS(
  shooter: Pick<ModelToken, 'id' | 'x' | 'y' | 'radius'>,
  target: Pick<ModelToken, 'id' | 'x' | 'y' | 'radius'>,
  terrains: TerrainPiece[],
): LosRay {
  const from: Vec2 = { x: shooter.x, y: shooter.y };
  const to: Vec2 = { x: target.x, y: target.y };
  const distance = distBaseToBase(shooter, target);

  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);

  // Shooter can peek from left edge, center, or right edge of its base
  const shooterSamples: Vec2[] = [
    from,
    { x: from.x + perpX * shooter.radius * 0.75, y: from.y + perpY * shooter.radius * 0.75 },
    { x: from.x - perpX * shooter.radius * 0.75, y: from.y - perpY * shooter.radius * 0.75 },
  ];

  // 5 evenly spaced points across target base width to measure % visibility (OPR <50% visible = Cover!)
  const targetOffsets = [-0.8, -0.4, 0, 0.4, 0.8];
  const targetSamples: Vec2[] = targetOffsets.map((f) => ({
    x: to.x + perpX * target.radius * f,
    y: to.y + perpY * target.radius * f,
  }));

  const sightBlockers = terrains.filter((t) => terrainHasTrait(t, 'sight_blocking'));
  const denseTerrains = terrains.filter((t) => terrainHasTrait(t, 'dense'));
  const coverTerrains = terrains.filter((t) => terrainHasTrait(t, 'cover'));
  const coverInsideTerrains = terrains.filter((t) => terrainHasTrait(t, 'cover_inside'));

  const targetInCoverInside = coverInsideTerrains.some((t) =>
    circleIntersectsTerrain(to, target.radius * 0.5, t),
  );
  const targetInCover = coverTerrains.some((t) =>
    circleIntersectsTerrain(to, target.radius * 0.5, t),
  );

  let bestVisibleCount = 0;
  let bestClearRays = 0;
  let bestFrom = from;
  let bestTo = to;

  for (const sFrom of shooterSamples) {
    let visibleCount = 0;
    let clearRays = 0;
    let firstVisTo: Vec2 | null = null;

    for (const sTo of targetSamples) {
      if (sightBlockers.some((t) => segmentIntersectsTerrain(sFrom, sTo, t))) {
        continue;
      }
      const blockedByDense = denseTerrains.some(
        (t) =>
          !circleIntersectsTerrain(from, shooter.radius + 0.1, t) &&
          !circleIntersectsTerrain(to, target.radius + 0.1, t) &&
          segmentIntersectsTerrain(sFrom, sTo, t),
      );
      if (blockedByDense) {
        continue;
      }

      visibleCount++;
      if (!firstVisTo) firstVisTo = sTo;

      const rayCrossesCover = coverTerrains.some((t) => {
        if (
          circleIntersectsTerrain(from, shooter.radius + 0.15, t) &&
          !circleIntersectsTerrain(to, target.radius * 0.5, t)
        ) {
          return false;
        }
        return segmentIntersectsTerrain(sFrom, sTo, t);
      });

      if (!targetInCoverInside && !targetInCover && !rayCrossesCover) {
        clearRays++;
      }
    }

    if (
      visibleCount > bestVisibleCount ||
      (visibleCount === bestVisibleCount && clearRays > bestClearRays)
    ) {
      bestVisibleCount = visibleCount;
      bestClearRays = clearRays;
      bestFrom = sFrom;
      bestTo = firstVisTo ?? to;
    }
  }

  let bestStatus: LosStatus = 'blocked';
  if (bestVisibleCount > 0) {
    // OPR partial obscurement: if less than 50% of target base is visible (<= 2 of 5 rays), target gets Cover!
    const obscuredByBlocker = bestVisibleCount <= 2;
    const obscuredByCover = bestClearRays <= 2;
    bestStatus = obscuredByBlocker || obscuredByCover ? 'cover' : 'clear';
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

export function evaluateUnitLOS(
  attacker: TabletopUnit,
  target: TabletopUnit,
  terrains: TerrainPiece[],
  weaponRange?: number,
  allUnits?: TabletopUnit[],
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

  // OPR v3.6 Core Rules (p. 12): Models from other living units (friendly or enemy)
  // act as Sight Blockers and can grant Cover (fallen models and embarked units do not block LOS).
  let effectiveTerrains = terrains;
  if (allUnits && allUnits.length > 0) {
    const modelBlockers: TerrainPiece[] = [];
    for (const u of allUnits) {
      if (
        u.id === attacker.id ||
        u.id === target.id ||
        u.activity === 'destroyed' ||
        u.embarkedInId
      ) {
        continue;
      }
      for (const m of u.models) {
        if (!m.alive) continue;
        modelBlockers.push({
          id: `los-model-${m.id}`,
          name: u.name,
          kind: 'blocking',
          shape: 'circle',
          traits: ['sight_blocking'],
          x: m.x,
          y: m.y,
          w: m.radius * 2,
          h: m.radius * 2,
          angle: 0,
        });
      }
    }
    if (modelBlockers.length > 0) {
      effectiveTerrains = [...terrains, ...modelBlockers];
    }
  }

  let minDistance = Infinity;
  let shootersWithLos = 0;
  let clearShooters = 0;
  let coverShooters = 0;
  const rays: LosRay[] = [];
  const rank = (s: LosStatus) => (s === 'clear' ? 2 : s === 'cover' ? 1 : 0);
  const targetBestStatus = new Map<string, LosStatus>();
  for (const tgt of aliveTargets) {
    targetBestStatus.set(tgt.id, 'blocked');
  }

  for (const shooter of aliveShooters) {
    let bestRay: LosRay | null = null;
    for (const tgt of aliveTargets) {
      const ray = evaluateModelLOS(shooter, tgt, effectiveTerrains);
      if (ray.distance < minDistance) {
        minDistance = ray.distance;
      }
      const prevTgtStatus = targetBestStatus.get(tgt.id) ?? 'blocked';
      if (rank(ray.status) > rank(prevTgtStatus)) {
        targetBestStatus.set(tgt.id, ray.status);
      }
      if (weaponRange !== undefined && weaponRange > 0 && ray.distance > weaponRange + 0.05) {
        continue;
      }
      if (!bestRay) {
        bestRay = ray;
      } else {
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

  // OPR v3.6 Core Rules (p. 12): If the majority (>50%) of living models in the target unit
  // are inside Cover terrain or obscured/blocked behind a Sight Blocker, the unit gets Cover (+1 Def).
  const protectedTargets = aliveTargets.filter(
    (t) => (targetBestStatus.get(t.id) ?? 'blocked') !== 'clear',
  ).length;
  const coverApplies =
    protectedTargets > aliveTargets.length / 2 ||
    (coverShooters >= clearShooters && coverShooters > 0);

  return {
    status: coverApplies ? 'cover' : 'clear',
    minDistance,
    shootersWithLos,
    totalAliveShooters: aliveShooters.length,
    coverApplies,
    rays,
  };
}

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
 * Space Hulk hull bulkheads ('Kadłub' / 'Grodź') are sealed ceiling-to-floor walls
 * that even Flying units cannot fly over or pass through.
 */
export function isHullBulkhead(terrain: TerrainPiece): boolean {
  return terrainHasTrait(terrain, 'impassable') && /kadłub|grodź|bulkhead|hull/i.test(terrain.name);
}

export function getMovementBlockers(
  terrains: TerrainPiece[],
  ignoreBlocking: boolean,
): TerrainPiece[] {
  if (!ignoreBlocking) {
    return terrains.filter((t) => terrainHasTrait(t, 'impassable'));
  }
  return terrains.filter((t) => isHullBulkhead(t));
}

/**
 * Clamps a position inside table bounds and pushes it outside any 'impassable' terrain (rect or circle).
 * Flying units (ignoreBlocking=true) may pass over regular walls, but NEVER through Space Hulk hull bulkheads.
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

  const blockers = getMovementBlockers(terrains, ignoreBlocking);
  if (blockers.length === 0) {
    return { x, y };
  }
  for (let iter = 0; iter < 3; iter++) {
    for (const terrain of blockers) {
      if (!circleIntersectsTerrain({ x, y }, radius, terrain)) continue;

      if (terrain.shape === 'circle') {
        const tr = getCircleRadius(terrain);
        const dx = x - terrain.x;
        const dy = y - terrain.y;
        const dist = Math.hypot(dx, dy);
        const minDist = tr + radius + 0.05;
        const nx = dist > EPS ? dx / dist : 1;
        const ny = dist > EPS ? dy / dist : 0;
        x = Math.max(radius, Math.min(tableW - radius, terrain.x + nx * minDist));
        y = Math.max(radius, Math.min(tableH - radius, terrain.y + ny * minDist));
        continue;
      }

      const local = worldToTerrainLocal({ x, y }, terrain);
      const hw = terrain.w / 2;
      const hh = terrain.h / 2;
      const clampedX = Math.max(-hw, Math.min(hw, local.x));
      const clampedY = Math.max(-hh, Math.min(hh, local.y));
      const dx = local.x - clampedX;
      const dy = local.y - clampedY;
      const dist = Math.hypot(dx, dy);

      let pushedLocal: Vec2;
      if (dist < EPS) {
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

export function movementCrossesTerrainTrait(
  from: Vec2,
  to: Vec2,
  radius: number,
  terrains: TerrainPiece[],
  trait: TerrainTrait,
): boolean {
  return terrains
    .filter((t) => terrainHasTrait(t, trait))
    .some(
      (t) =>
        segmentIntersectsTerrain(from, to, t) ||
        circleIntersectsTerrain(to, radius * 0.6, t),
    );
}

/** Backwards-compatible wrapper for checking legacy TerrainKind */
export function movementCrossesTerrainKind(
  from: Vec2,
  to: Vec2,
  radius: number,
  terrains: TerrainPiece[],
  kind: TerrainPiece['kind'],
): boolean {
  const traitMap: Record<TerrainPiece['kind'], TerrainTrait> = {
    blocking: 'impassable',
    cover: 'cover',
    difficult: 'difficult',
    dangerous: 'dangerous',
  };
  return movementCrossesTerrainTrait(from, to, radius, terrains, traitMap[kind]);
}

/**
 * Lightweight A* pathfinder on a 2" grid around 'impassable' terrains.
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
  avoidDangerous = false,
): Vec2[] {
  if (
    maxDistance <= 0.05 ||
    !Number.isFinite(tableW) ||
    !Number.isFinite(tableH) ||
    tableW <= 0 ||
    tableH <= 0
  ) {
    return [from];
  }

  const blockers = getMovementBlockers(terrains, ignoreBlocking);
  const dangerousList = avoidDangerous
    ? terrains.filter((t) => terrainHasTrait(t, 'dangerous'))
    : [];
  const goalInDangerous =
    dangerousList.length > 0 &&
    dangerousList.some((t) => circleIntersectsTerrain(to, radius + 0.05, t));

  const directClear =
    !blockers.some((t) => segmentIntersectsTerrain(from, to, t)) &&
    (goalInDangerous || !dangerousList.some((t) => segmentIntersectsTerrain(from, to, t)));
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

  const cell = 1.2;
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
  const dangerGrid = new Uint8Array(cols * rows);
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (gx === startG.gx && gy === startG.gy) continue;
      if (gx === goalG.gx && gy === goalG.gy) continue;
      const wp = toWorld(gx, gy);
      if (blockers.some((t) => circleIntersectsTerrain(wp, radius + 0.05, t))) {
        blockedGrid[key(gx, gy)] = 1;
      } else if (
        dangerousList.length > 0 &&
        dangerousList.some((t) => circleIntersectsTerrain(wp, radius + 0.1, t))
      ) {
        dangerGrid[key(gx, gy)] = 1;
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
      const tentative = gScore[current] + cost + (dangerGrid[nk] ? 8 : 0);
      if (tentative < gScore[nk]) {
        cameFrom[nk] = current;
        gScore[nk] = tentative;
        fScore[nk] = tentative + Math.hypot(goalG.gx - nx, goalG.gy - ny);
        open.push(nk);
      }
    }
  }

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
  if (direct < 0.05 || terrains.length === 0) return direct;
  const blockers = getMovementBlockers(terrains, ignoreBlocking);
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
    ignoreBlocking,
  );
  const last = path[path.length - 1];
  if (!last || distPoints(last, to) > 1.8) {
    return Infinity;
  }
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += distPoints(path[i - 1], path[i]);
  }
  return Math.max(direct, total);
}
