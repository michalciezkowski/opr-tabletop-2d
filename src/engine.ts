import {
  computePathDistance,
  distBaseToBase,
  distPoints,
  movementCrossesTerrainTrait,
  resolveBlockingCollision,
} from './geometry.ts';
import { getUnitMaxMove, unitHasRule } from './parser.ts';
import type {
  ModelToken,
  ObjectiveMarker,
  TabletopState,
  TabletopUnit,
  TerrainPiece,
  Vec2,
} from './types.ts';

export function faceUnitToward(attacker: TabletopUnit, target: TabletopUnit): void {
  const tc = getUnitCentroid(target);
  for (const m of attacker.models) {
    if (!m.alive) continue;
    const dx = tc.x - m.x;
    const dy = tc.y - m.y;
    if (Math.hypot(dx, dy) > 0.05) {
      m.facing = Math.atan2(dy, dx);
    }
  }
}

export function getUnitCentroid(unit: TabletopUnit): Vec2 {
  const alive = unit.models.filter((m) => m.alive);
  const pool = alive.length > 0 ? alive : unit.models;
  if (pool.length === 0) return { x: 0, y: 0 };
  const sum = pool.reduce((acc, m) => ({ x: acc.x + m.x, y: acc.y + m.y }), { x: 0, y: 0 });
  return { x: sum.x / pool.length, y: sum.y / pool.length };
}

export function snapshotUnitStartPositions(unit: TabletopUnit): void {
  for (const m of unit.models) {
    m.startX = m.x;
    m.startY = m.y;
  }
}

export function getModelMovedDistance(
  model: ModelToken,
  terrains: TerrainPiece[] = [],
  tableW = 72,
  tableH = 48,
  ignoreBlocking = false,
): number {
  return computePathDistance(
    { x: model.startX, y: model.startY },
    { x: model.x, y: model.y },
    model.radius,
    terrains,
    tableW,
    tableH,
    ignoreBlocking,
  );
}

export function getUnitMaxMovedDistance(
  unit: TabletopUnit,
  terrains: TerrainPiece[] = [],
  tableW = 72,
  tableH = 48,
): number {
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  let maxD = 0;
  for (const m of unit.models) {
    if (!m.alive) continue;
    const d = getModelMovedDistance(m, terrains, tableW, tableH, isFlying);
    if (d > maxD) maxD = d;
  }
  return maxD;
}

/**
 * Computes tight coherent formation slot offsets around (0,0) for N models.
 */
function computeFormationOffsets(count: number, radius: number): Vec2[] {
  const spacing = radius * 2 + 0.25;
  const cols = Math.min(count, Math.max(1, Math.ceil(Math.sqrt(count * 1.6))));
  const rows = Math.ceil(count / cols);
  const offsets: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    offsets.push({
      x: (col - (cols - 1) / 2) * spacing,
      y: (row - (rows - 1) / 2) * spacing,
    });
  }
  const meanX = offsets.reduce((s, o) => s + o.x, 0) / count;
  const meanY = offsets.reduce((s, o) => s + o.y, 0) / count;
  return offsets.map((o) => ({ x: o.x - meanX, y: o.y - meanY }));
}

function clampToStartRadius(pt: Vec2, m: ModelToken, maxMoveRadius?: number): Vec2 {
  if (maxMoveRadius === undefined || maxMoveRadius < 0) return pt;
  const fx = pt.x - m.startX;
  const fy = pt.y - m.startY;
  const d = Math.hypot(fx, fy);
  if (d > maxMoveRadius && d > 1e-6) {
    const s = maxMoveRadius / d;
    return { x: m.startX + fx * s, y: m.startY + fy * s };
  }
  return pt;
}

function hasAnyBaseOverlap(
  pos: Vec2,
  self: ModelToken,
  allUnits: TabletopUnit[],
): boolean {
  for (const u of allUnits) {
    if (u.activity === 'destroyed' || u.embarkedInId) continue;
    for (const other of u.models) {
      if (!other.alive || other.id === self.id) continue;
      const dist = Math.hypot(pos.x - other.x, pos.y - other.y);
      if (dist < self.radius + other.radius - 0.01) {
        return true;
      }
    }
  }
  return false;
}

function pushOutOfOtherModels(
  pos: Vec2,
  self: ModelToken,
  allUnits: TabletopUnit[],
): Vec2 {
  let x = pos.x;
  let y = pos.y;
  for (let iter = 0; iter < 5; iter++) {
    let pushed = false;
    for (const u of allUnits) {
      if (u.activity === 'destroyed' || u.embarkedInId) continue;
      for (const other of u.models) {
        if (!other.alive || other.id === self.id) continue;
        const dx = x - other.x;
        const dy = y - other.y;
        const dist = Math.hypot(dx, dy);
        const minDist = self.radius + other.radius + 0.04;
        if (dist < minDist) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const ny = dist > 1e-4 ? dy / dist : 0;
          x = other.x + nx * minDist;
          y = other.y + ny * minDist;
          pushed = true;
        }
      }
    }
    if (!pushed) break;
  }
  return { x, y };
}

/**
 * Regroups alive models of a unit into a tight coherent formation around its current centroid,
 * respecting blocking terrain, other units' bases, table bounds, and optional movement cap.
 */
export function regroupUnitFormation(
  unit: TabletopUnit,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  maxMoveRadius?: number,
  strength = 1.0,
  allUnits: TabletopUnit[] = [],
): void {
  const alive = unit.models.filter((m) => m.alive);
  if (alive.length <= 1) return;

  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const centroid = getUnitCentroid(unit);
  const offsets = computeFormationOffsets(alive.length, alive[0].radius);

  // Pull each model toward its formation slot around centroid
  for (let i = 0; i < alive.length; i++) {
    const m = alive[i];
    const targetX = centroid.x + offsets[i].x;
    const targetY = centroid.y + offsets[i].y;
    const blended = {
      x: m.x + (targetX - m.x) * strength,
      y: m.y + (targetY - m.y) * strength,
    };
    const clamped = clampToStartRadius(blended, m, maxMoveRadius);
    const separated = allUnits.length > 0 ? pushOutOfOtherModels(clamped, m, allUnits) : clamped;
    const resolved = resolveBlockingCollision(separated, m.radius, terrains, tableW, tableH, isFlying);
    if (
      maxMoveRadius !== undefined &&
      Math.hypot(resolved.x - m.startX, resolved.y - m.startY) > maxMoveRadius + 0.08
    ) {
      // Do not let obstacle push exceed maxMoveRadius
      continue;
    }
    m.x = resolved.x;
    m.y = resolved.y;
  }

  // Separate overlapping bases so models never stack on top of each other (even at maxMoveRadius edge)
  for (let iter = 0; iter < 6; iter++) {
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius + 0.06;
        if (dist < minDist) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const ny = dist > 1e-4 ? dy / dist : 0;
          const overlap = minDist - dist;
          const canMove = (m: ModelToken, cand: Vec2) =>
            maxMoveRadius === undefined ||
            Math.hypot(cand.x - m.startX, cand.y - m.startY) <= maxMoveRadius + 0.05;

          const halfA = resolveBlockingCollision(
            clampToStartRadius({ x: a.x - nx * overlap * 0.5, y: a.y - ny * overlap * 0.5 }, a, maxMoveRadius),
            a.radius,
            terrains,
            tableW,
            tableH,
            isFlying,
          );
          const halfB = resolveBlockingCollision(
            clampToStartRadius({ x: b.x + nx * overlap * 0.5, y: b.y + ny * overlap * 0.5 }, b, maxMoveRadius),
            b.radius,
            terrains,
            tableW,
            tableH,
            isFlying,
          );

          const okA = canMove(a, halfA);
          const okB = canMove(b, halfB);
          if (okA && okB) {
            a.x = halfA.x;
            a.y = halfA.y;
            b.x = halfB.x;
            b.y = halfB.y;
          } else if (okA) {
            const fullA = resolveBlockingCollision(
              clampToStartRadius({ x: a.x - nx * overlap, y: a.y - ny * overlap }, a, maxMoveRadius),
              a.radius,
              terrains,
              tableW,
              tableH,
              isFlying,
            );
            a.x = fullA.x;
            a.y = fullA.y;
          } else if (okB) {
            const fullB = resolveBlockingCollision(
              clampToStartRadius({ x: b.x + nx * overlap, y: b.y + ny * overlap }, b, maxMoveRadius),
              b.radius,
              terrains,
              tableW,
              tableH,
              isFlying,
            );
            b.x = fullB.x;
            b.y = fullB.y;
          }
        }
      }
    }
  }
}

/**
 * Moves either a whole unit formation (sticky/glued with automatic re-cohesion after obstacles)
 * or a single model, resolving collisions with 'blocking' terrain, table bounds, and movement cap.
 */
export function moveUnitOrModel(
  unit: TabletopUnit,
  modelId: string | null,
  dx: number,
  dy: number,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  maxMoveRadius?: number,
  allUnits: TabletopUnit[] = [],
): { enteredDifficult: boolean; enteredDangerous: boolean; enteredUnstable: boolean } {
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const isStrider = unitHasRule(unit, /\bStrider\b/i);
  let enteredDifficult = false;
  let enteredDangerous = false;
  let enteredUnstable = false;

  const targets = modelId
    ? unit.models.filter((m) => m.alive && m.id === modelId)
    : unit.models.filter((m) => m.alive);

  const collisionPool = allUnits.length > 0 ? allUnits : [unit];
  const otherUnits = collisionPool.filter((u) => u.id !== unit.id);

  for (const m of targets) {
    const prev = { x: m.x, y: m.y };
    const clamped = clampToStartRadius({ x: m.x + dx, y: m.y + dy }, m, maxMoveRadius);
    // In single-model drag, also prevent overlapping teammates; in group drag, avoid other units first
    const overlapCheckPool = modelId !== null ? collisionPool : otherUnits;
    const noOverlap =
      overlapCheckPool.length > 0 ? pushOutOfOtherModels(clamped, m, overlapCheckPool) : clamped;
    const next = resolveBlockingCollision(
      noOverlap,
      m.radius,
      terrains,
      tableW,
      tableH,
      isFlying,
    );
    // Hard guarantee: cannot exceed movement cap (measured AROUND Blocking obstacles unless Flying!) or overlap another base
    const pathDist =
      maxMoveRadius !== undefined
        ? computePathDistance(
            { x: m.startX, y: m.startY },
            next,
            m.radius,
            terrains,
            tableW,
            tableH,
            isFlying,
          )
        : 0;
    const exceedsCap = maxMoveRadius !== undefined && pathDist > maxMoveRadius + 0.08;
    const stillOverlaps =
      modelId !== null && hasAnyBaseOverlap(next, m, collisionPool);
    const finalPos = exceedsCap || stillOverlaps ? prev : next;

    if (
      !isFlying &&
      !isStrider &&
      movementCrossesTerrainTrait(prev, finalPos, m.radius, terrains, 'difficult')
    ) {
      enteredDifficult = true;
    }
    if (!isFlying && movementCrossesTerrainTrait(prev, finalPos, m.radius, terrains, 'dangerous')) {
      enteredDangerous = true;
    }
    if (!isFlying && movementCrossesTerrainTrait(prev, finalPos, m.radius, terrains, 'unstable')) {
      enteredUnstable = true;
    }
    if (Math.hypot(finalPos.x - prev.x, finalPos.y - prev.y) > 0.04) {
      m.facing = Math.atan2(finalPos.y - prev.y, finalPos.x - prev.x);
    }
    m.x = finalPos.x;
    m.y = finalPos.y;
  }

  // In group/sticky mode, gently pull models back together into formation after passing obstacles
  if (modelId === null && targets.length > 1) {
    regroupUnitFormation(unit, terrains, tableW, tableH, maxMoveRadius, 0.35, allUnits);
  }

  // If this unit is a Transport, keep embarked passengers' positions synced with it
  if (unit.transportCapacity !== null && allUnits.length > 0) {
    const c = getUnitCentroid(unit);
    for (const p of allUnits) {
      if (p.embarkedInId === unit.id && p.activity !== 'destroyed') {
        for (const pm of p.models) {
          pm.x = c.x;
          pm.y = c.y;
          pm.startX = c.x;
          pm.startY = c.y;
        }
      }
    }
  }

  unit.hasMoved = true;
  return { enteredDifficult, enteredDangerous, enteredUnstable };
}

/**
 * Ensures no model (including Flying units, which may pass OVER Blocking terrain
 * during movement) ends its movement standing on top of Blocking/Impassable terrain.
 */
export function evictUnitFromBlocking(
  unit: TabletopUnit,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  maxMoveRadius?: number,
  allUnits: TabletopUnit[] = [],
): void {
  const pool = allUnits.length > 0 ? allUnits : [unit];
  for (const m of unit.models) {
    if (!m.alive) continue;
    const evicted = resolveBlockingCollision(
      { x: m.x, y: m.y },
      m.radius,
      terrains,
      tableW,
      tableH,
      false, // NEVER allow ending on Blocking, even for Flying
    );
    const separated = pushOutOfOtherModels(evicted, m, pool);
    const finalSafe = resolveBlockingCollision(
      separated,
      m.radius,
      terrains,
      tableW,
      tableH,
      false,
    );
    if (
      maxMoveRadius === undefined ||
      Math.hypot(finalSafe.x - m.startX, finalSafe.y - m.startY) <= maxMoveRadius + 0.1
    ) {
      m.x = finalSafe.x;
      m.y = finalSafe.y;
    } else {
      // If pushing forward would exceed maxMoveRadius, step back toward startX/startY until outside Blocking
      const dx = m.startX - m.x;
      const dy = m.startY - m.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1e-4) {
        for (let step = 0.5; step <= dist; step += 0.5) {
          const cand = { x: m.x + (dx / dist) * step, y: m.y + (dy / dist) * step };
          const check = resolveBlockingCollision(cand, m.radius, terrains, tableW, tableH, false);
          if (Math.hypot(check.x - cand.x, check.y - cand.y) < 0.05) {
            m.x = cand.x;
            m.y = cand.y;
            break;
          }
        }
      }
    }
  }
}

/**
 * Evaluates objective marker ownership at end of round (3" radius, OPR rules:
 * sticky control once seized, contested becomes neutral).
 */
export function updateObjectiveOwnership(
  objectives: ObjectiveMarker[],
  units: TabletopUnit[],
): string[] {
  const changes: string[] = [];
  for (const obj of objectives) {
    const prev = obj.owner;
    let playerNear = false;
    let aiNear = false;
    for (const u of units) {
      if (u.activity === 'destroyed' || u.morale === 'shaken' || u.embarkedInId) continue;
      const inRange = u.models.some(
        (m) => m.alive && distBaseToBase(m, { x: obj.x, y: obj.y, radius: 0.5 }) <= 3.05,
      );
      if (inRange) {
        if (u.side === 'player') playerNear = true;
        else aiNear = true;
      }
    }
    if (playerNear && aiNear) {
      obj.owner = 'neutral';
      if (prev !== 'neutral') changes.push(`#${obj.id}: sporny (Contested → Neutralny)`);
    } else if (playerNear) {
      obj.owner = 'player';
      if (prev !== 'player') changes.push(`#${obj.id}: przejęty przez 🔵 Gracza`);
    } else if (aiNear) {
      obj.owner = 'ai';
      if (prev !== 'ai') changes.push(`#${obj.id}: przejęty przez 🔴 AI`);
    }
  }
  return changes;
}

export function getEffectiveMaxMove(
  unit: TabletopUnit,
  action: 'advance' | 'rush' | 'charge',
  terrains: TerrainPiece[],
): number {
  if (unit.consolidatePending) {
    return 3;
  }
  if (unit.disembarkLimit !== undefined) {
    return unit.disembarkLimit;
  }
  const base = getUnitMaxMove(unit, action);
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const isStrider = unitHasRule(unit, /\bStrider\b/i);
  if (isFlying || isStrider) return base;

  const inDifficult = unit.models.some(
    (m) =>
      m.alive &&
      movementCrossesTerrainTrait({ x: m.x, y: m.y }, { x: m.x, y: m.y }, m.radius, terrains, 'difficult'),
  );
  return inDifficult ? Math.min(base, 6) : base;
}

export function unitIsInTerrainTrait(
  unit: TabletopUnit,
  terrains: TerrainPiece[],
  trait: 'dangerous' | 'unstable' | 'difficult',
): boolean {
  return unit.models.some(
    (m) =>
      m.alive &&
      movementCrossesTerrainTrait({ x: m.x, y: m.y }, { x: m.x, y: m.y }, m.radius, terrains, trait),
  );
}

/**
 * Records which side finished activating all of its living units first in the current round
 * (OPR v3.6 p. 7: that side gets the first turn in the next round).
 */
export function recordFirstFinishedSide(state: TabletopState): void {
  if (state.firstFinishedSide !== null) return;
  for (const side of ['player', 'ai'] as const) {
    const living = state.units.filter((u) => u.side === side && u.activity !== 'destroyed');
    if (living.length > 0 && living.every((u) => u.activity === 'activated')) {
      state.firstFinishedSide = side;
      return;
    }
  }
}

export function canEndRound(state: TabletopState): boolean {
  const living = state.units.filter((u) => u.activity !== 'destroyed');
  if (living.length === 0) return false;
  return living.every((u) => u.activity === 'activated');
}

export function advanceToNextRound(state: TabletopState): string {
  if (state.gameOver) {
    return state.gameOverVerdict ?? 'Bitwa została już zakończona po 4 rundach.';
  }

  const changes = updateObjectiveOwnership(state.objectives, state.units);
  const playerObj = state.objectives.filter((o) => o.owner === 'player').length;
  const aiObj = state.objectives.filter((o) => o.owner === 'ai').length;
  state.playerVp = (state.playerVp ?? 0) + playerObj;
  state.aiVp = (state.aiVp ?? 0) + aiObj;
  const finishedRound = state.round;
  const changesText = changes.length > 0 ? ` Zmiany: ${changes.join(', ')}.` : '';

  state.selectedUnitId = null;
  state.selectedModelId = null;
  state.targetUnitId = null;
  state.selectedWeaponId = null;

  if (finishedRound >= state.maxRounds) {
    const verdict =
      playerObj > aiObj
        ? '🏆 Zwycięstwo Gracza!'
        : aiObj > playerObj
          ? '🤖 Zwycięstwo AI!'
          : state.playerVp > state.aiVp
            ? '🏆 Zwycięstwo Gracza (na VP)!'
            : state.aiVp > state.playerVp
              ? '🤖 Zwycięstwo AI (na VP)!'
              : '🤝 Remis!';
    state.gameOver = true;
    state.gameOverVerdict = verdict;
    for (const u of state.units) {
      if (u.activity !== 'destroyed') {
        u.activity = 'activated';
        u.pendingMelee = undefined;
      }
    }
    return `Koniec Rundy ${finishedRound} (koniec bitwy).${changesText} Znaczniki — Gracz: ${playerObj} (${state.playerVp} VP), AI: ${aiObj} (${state.aiVp} VP). ${verdict}`;
  }

  for (const u of state.units) {
    const hasAlive = u.models.some((m) => m.alive);
    if (u.activity === 'destroyed' || !hasAlive) {
      u.activity = 'destroyed';
      continue;
    }
    u.activity = 'ready';
    u.fatigued = false;
    u.currentAction = null;
    u.hasMoved = false;
    u.hasAttacked = false;
    u.usedWeaponIds = [];
    u.attackKindUsed = null;
    u.dangerousTestedThisActivation = false;
    u.pendingMelee = undefined;
    u.consolidatePending = false;
    u.disembarkLimit = undefined;
    snapshotUnitStartPositions(u);
  }

  state.round += 1;
  // OPR v3.6 p. 7: player who finished activating first last round goes first next round
  const nextStarter = state.firstFinishedSide ?? 'player';
  state.turnSide = nextStarter;
  state.firstFinishedSide = null;

  const starterLabel = nextStarter === 'player' ? '🔵 Gracz' : '🔴 AI';
  return `Koniec Rundy ${finishedRound}.${changesText} Znaczniki — Gracz: ${playerObj} (${state.playerVp} VP), AI: ${aiObj} (${state.aiVp} VP). Rundę ${state.round} zaczyna: ${starterLabel}.`;
}

/**
 * OPR melee separation: if both units survive melee, the charging unit pulls back 1"
 * away from the defender so models do not stay locked in base-to-base contact.
 */
export function pullBackAfterMelee(
  charger: TabletopUnit,
  defender: TabletopUnit,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  allUnits: TabletopUnit[] = [],
): void {
  if (charger.activity === 'destroyed' || defender.activity === 'destroyed') return;
  const cCenter = getUnitCentroid(charger);
  const dCenter = getUnitCentroid(defender);
  let dx = cCenter.x - dCenter.x;
  let dy = cCenter.y - dCenter.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) {
    dx = 0;
    dy = charger.side === 'player' ? 1 : -1;
  } else {
    dx /= len;
    dy /= len;
  }
  const pullDist = 1.1;
  moveUnitOrModel(
    charger,
    null,
    dx * pullDist,
    dy * pullDist,
    terrains,
    tableW,
    tableH,
    undefined,
    allUnits,
  );
  evictUnitFromBlocking(charger, terrains, tableW, tableH, undefined, allUnits);
}

/**
 * OPR v3.6 Transport(X) slot calculation (p. 15):
 * - Regular model (Tough < 3) = 1 space
 * - Hero up to Tough(6) = 1 space
 * - Non-Hero Tough(3) = 3 spaces
 * - Non-Hero Tough(6)+ or another Transport = cannot embark (Infinity)
 */
export function getUnitTransportSlots(unit: TabletopUnit): number {
  if (unit.transportCapacity !== null) return Infinity;
  const alive = unit.models.filter((m) => m.alive);
  if (alive.length === 0) return Infinity;
  const isHeroUnit = unitHasRule(unit, /\bHero\b/i);
  let slots = 0;
  for (const m of alive) {
    const isHeroModel = m.label === 'H' || (alive.length === 1 && isHeroUnit);
    if (isHeroModel) {
      if (m.maxWounds > 6) return Infinity;
      slots += 1;
    } else if (m.maxWounds >= 6) {
      return Infinity;
    } else if (m.maxWounds >= 3) {
      slots += 3;
    } else {
      slots += 1;
    }
  }
  return slots;
}

export function getTransportUsedSlots(transport: TabletopUnit, allUnits: TabletopUnit[]): number {
  return allUnits
    .filter((u) => u.embarkedInId === transport.id && u.activity !== 'destroyed')
    .reduce((sum, u) => sum + getUnitTransportSlots(u), 0);
}

export function canUnitEmbarkIn(
  passenger: TabletopUnit,
  transport: TabletopUnit,
  allUnits: TabletopUnit[],
  requireContact = false,
): boolean {
  if (
    passenger.id === transport.id ||
    passenger.side !== transport.side ||
    passenger.activity === 'destroyed' ||
    transport.activity === 'destroyed' ||
    passenger.embarkedInId !== null ||
    transport.transportCapacity === null ||
    passenger.disembarkLimit !== undefined
  ) {
    return false;
  }
  const needed = getUnitTransportSlots(passenger);
  if (!Number.isFinite(needed)) return false;
  const used = getTransportUsedSlots(transport, allUnits);
  if (used + needed > transport.transportCapacity) return false;

  if (requireContact) {
    const pAlive = passenger.models.filter((m) => m.alive);
    const tAlive = transport.models.filter((m) => m.alive);
    let minD = Infinity;
    for (const pm of pAlive) {
      for (const tm of tAlive) {
        const d = distBaseToBase(pm, tm);
        if (d < minD) minD = d;
      }
    }
    if (minD > 2.2) return false;
  }
  return true;
}

export function embarkUnitInTransport(
  passenger: TabletopUnit,
  transport: TabletopUnit,
): void {
  passenger.embarkedInId = transport.id;
  const c = getUnitCentroid(transport);
  for (const m of passenger.models) {
    m.x = c.x;
    m.y = c.y;
    m.startX = c.x;
    m.startY = c.y;
  }
}

/**
 * Disembarks a unit from a Transport into a clear spot within 6" of the Transport.
 * Sets disembarkLimit = 6 so the player can immediately drag the unit anywhere within 6".
 */
export function disembarkUnitFromTransport(
  passenger: TabletopUnit,
  transport: TabletopUnit,
  terrains: TerrainPiece[],
  tableW: number,
  tableH: number,
  allUnits: TabletopUnit[],
  isEmergency = false,
  preferredSpot?: Vec2,
): void {
  const tCenter = getUnitCentroid(transport);
  const tRadius = transport.models.find((m) => m.alive)?.radius ?? transport.models[0]?.radius ?? 1.2;
  const alive = passenger.models.filter((m) => m.alive);
  if (alive.length === 0) {
    passenger.embarkedInId = null;
    return;
  }

  const pRadius = alive[0].radius;
  let bestSpot: Vec2;

  if (preferredSpot) {
    // Clamp clicked destination within 6" of the Transport center
    const dx = preferredSpot.x - tCenter.x;
    const dy = preferredSpot.y - tCenter.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(5.8, Math.max(tRadius + pRadius + 0.15, dist));
    const ang = dist > 1e-4 ? Math.atan2(dy, dx) : passenger.side === 'player' ? -Math.PI / 2 : Math.PI / 2;
    bestSpot = {
      x: Math.max(pRadius + 0.4, Math.min(tableW - pRadius - 0.4, tCenter.x + Math.cos(ang) * clampedDist)),
      y: Math.max(pRadius + 0.4, Math.min(tableH - pRadius - 0.4, tCenter.y + Math.sin(ang) * clampedDist)),
    };
  } else {
    // Pick a clear disembark direction (toward enemy half by default, falling back around 360 deg)
    const preferredAngle = passenger.side === 'player' ? -Math.PI / 2 : Math.PI / 2;
    const dropDist = Math.min(5.2, tRadius + Math.max(1.5, Math.sqrt(alive.length) * pRadius));
    bestSpot = {
      x: tCenter.x + Math.cos(preferredAngle) * dropDist,
      y: tCenter.y + Math.sin(preferredAngle) * dropDist,
    };

    for (let i = 0; i < 12; i++) {
      const ang = preferredAngle + (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 6);
      const cand = {
        x: Math.max(pRadius + 0.5, Math.min(tableW - pRadius - 0.5, tCenter.x + Math.cos(ang) * dropDist)),
        y: Math.max(pRadius + 0.5, Math.min(tableH - pRadius - 0.5, tCenter.y + Math.sin(ang) * dropDist)),
      };
      const resolved = resolveBlockingCollision(cand, pRadius, terrains, tableW, tableH, false);
      if (Math.hypot(resolved.x - cand.x, resolved.y - cand.y) < 0.15) {
        bestSpot = cand;
        break;
      }
    }
  }

  const offsets = computeFormationOffsets(alive.length, pRadius);
  for (let i = 0; i < alive.length; i++) {
    const m = alive[i];
    const desired = { x: bestSpot.x + offsets[i].x, y: bestSpot.y + offsets[i].y };
    const safe = resolveBlockingCollision(desired, m.radius, terrains, tableW, tableH, false);
    m.x = safe.x;
    m.y = safe.y;
    // Anchor startX/startY at Transport center so 6" disembark range is measured from Transport!
    m.startX = tCenter.x;
    m.startY = tCenter.y;
  }

  passenger.embarkedInId = null;
  if (!isEmergency) {
    passenger.disembarkLimit = 6;
    passenger.hasMoved = true;
  }
  regroupUnitFormation(passenger, terrains, tableW, tableH, 6, 1.0, allUnits);
  if (isEmergency) {
    snapshotUnitStartPositions(passenger);
  }
}

/**
 * Automatically loads fitting AI infantry/melee units into AI Transports during Deployment.
 */
export function autoLoadAiTransports(units: TabletopUnit[]): void {
  const aiTransports = units.filter(
    (u) => u.side === 'ai' && u.transportCapacity !== null && u.activity !== 'destroyed',
  );
  for (const transport of aiTransports) {
    const candidates = units
      .filter((u) => canUnitEmbarkIn(u, transport, units, false))
      .sort((a, b) => {
        const rangeA = Math.max(0, ...a.weapons.map((w) => w.range));
        const rangeB = Math.max(0, ...b.weapons.map((w) => w.range));
        return rangeA - rangeB; // prefer melee / short-range infantry inside Transport
      });
    for (const c of candidates) {
      if (canUnitEmbarkIn(c, transport, units, false)) {
        embarkUnitInTransport(c, transport);
      }
    }
  }
}
