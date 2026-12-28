import {
  distBaseToBase,
  distPoints,
  movementCrossesTerrainKind,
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

export function getUnitCentroid(unit: TabletopUnit): Vec2 {
  const alive = unit.models.filter((m) => m.alive);
  if (alive.length === 0) return { x: 0, y: 0 };
  const sum = alive.reduce((acc, m) => ({ x: acc.x + m.x, y: acc.y + m.y }), { x: 0, y: 0 });
  return { x: sum.x / alive.length, y: sum.y / alive.length };
}

export function snapshotUnitStartPositions(unit: TabletopUnit): void {
  for (const m of unit.models) {
    m.startX = m.x;
    m.startY = m.y;
  }
}

export function getModelMovedDistance(model: ModelToken): number {
  return distPoints({ x: model.startX, y: model.startY }, { x: model.x, y: model.y });
}

export function getUnitMaxMovedDistance(unit: TabletopUnit): number {
  let maxD = 0;
  for (const m of unit.models) {
    if (!m.alive) continue;
    const d = getModelMovedDistance(m);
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

function pushOutOfOtherModels(
  pos: Vec2,
  self: ModelToken,
  allUnits: TabletopUnit[],
): Vec2 {
  let x = pos.x;
  let y = pos.y;
  for (let iter = 0; iter < 3; iter++) {
    for (const u of allUnits) {
      if (u.activity === 'destroyed') continue;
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
        }
      }
    }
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

  // Separate overlapping bases so models never stack on top of each other
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius + 0.08;
        if (dist < minDist) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const ny = dist > 1e-4 ? dy / dist : 0;
          const push = (minDist - dist) * 0.5;
          const nextA = resolveBlockingCollision(
            clampToStartRadius({ x: a.x - nx * push, y: a.y - ny * push }, a, maxMoveRadius),
            a.radius,
            terrains,
            tableW,
            tableH,
            isFlying,
          );
          const nextB = resolveBlockingCollision(
            clampToStartRadius({ x: b.x + nx * push, y: b.y + ny * push }, b, maxMoveRadius),
            b.radius,
            terrains,
            tableW,
            tableH,
            isFlying,
          );
          if (
            maxMoveRadius === undefined ||
            Math.hypot(nextA.x - a.startX, nextA.y - a.startY) <= maxMoveRadius + 0.08
          ) {
            a.x = nextA.x;
            a.y = nextA.y;
          }
          if (
            maxMoveRadius === undefined ||
            Math.hypot(nextB.x - b.startX, nextB.y - b.startY) <= maxMoveRadius + 0.08
          ) {
            b.x = nextB.x;
            b.y = nextB.y;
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
): { enteredDifficult: boolean; enteredDangerous: boolean } {
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const isStrider = unitHasRule(unit, /\bStrider\b/i);
  let enteredDifficult = false;
  let enteredDangerous = false;

  const targets = modelId
    ? unit.models.filter((m) => m.alive && m.id === modelId)
    : unit.models.filter((m) => m.alive);

  const otherUnits = allUnits.filter((u) => u.id !== unit.id);

  for (const m of targets) {
    const prev = { x: m.x, y: m.y };
    const clamped = clampToStartRadius({ x: m.x + dx, y: m.y + dy }, m, maxMoveRadius);
    const noOverlap =
      otherUnits.length > 0 ? pushOutOfOtherModels(clamped, m, otherUnits) : clamped;
    const next = resolveBlockingCollision(
      noOverlap,
      m.radius,
      terrains,
      tableW,
      tableH,
      isFlying,
    );
    // Hard guarantee: obstacle/base push cannot push a model outside its allowed movement radius
    const finalPos =
      maxMoveRadius !== undefined &&
      Math.hypot(next.x - m.startX, next.y - m.startY) > maxMoveRadius + 0.08
        ? prev
        : next;

    if (
      !isFlying &&
      !isStrider &&
      movementCrossesTerrainKind(prev, finalPos, m.radius, terrains, 'difficult')
    ) {
      enteredDifficult = true;
    }
    if (!isFlying && movementCrossesTerrainKind(prev, finalPos, m.radius, terrains, 'dangerous')) {
      enteredDangerous = true;
    }
    m.x = finalPos.x;
    m.y = finalPos.y;
  }

  // In group/sticky mode, gently pull models back together into formation after passing obstacles
  if (modelId === null && targets.length > 1) {
    regroupUnitFormation(unit, terrains, tableW, tableH, maxMoveRadius, 0.35, allUnits);
  }

  unit.hasMoved = true;
  return { enteredDifficult, enteredDangerous };
}

/**
 * Evaluates objective marker ownership at end of round (3" radius, OPR rules:
 * sticky control once seized, contested becomes neutral).
 */
export function updateObjectiveOwnership(
  objectives: ObjectiveMarker[],
  units: TabletopUnit[],
): void {
  for (const obj of objectives) {
    let playerNear = false;
    let aiNear = false;
    for (const u of units) {
      if (u.activity === 'destroyed' || u.morale === 'shaken') continue;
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
    } else if (playerNear) {
      obj.owner = 'player';
    } else if (aiNear) {
      obj.owner = 'ai';
    }
  }
}

export function getEffectiveMaxMove(
  unit: TabletopUnit,
  action: 'advance' | 'rush' | 'charge',
  terrains: TerrainPiece[],
): number {
  const base = getUnitMaxMove(unit, action);
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const isStrider = unitHasRule(unit, /\bStrider\b/i);
  if (isFlying || isStrider) return base;

  const inDifficult = unit.models.some(
    (m) =>
      m.alive &&
      movementCrossesTerrainKind({ x: m.x, y: m.y }, { x: m.x, y: m.y }, m.radius, terrains, 'difficult'),
  );
  return inDifficult ? Math.min(base, 6) : base;
}

export function canEndRound(state: TabletopState): boolean {
  const living = state.units.filter((u) => u.activity !== 'destroyed');
  if (living.length === 0) return false;
  return living.every((u) => u.activity === 'activated');
}

export function advanceToNextRound(state: TabletopState): string {
  updateObjectiveOwnership(state.objectives, state.units);
  const playerObj = state.objectives.filter((o) => o.owner === 'player').length;
  const aiObj = state.objectives.filter((o) => o.owner === 'ai').length;

  for (const u of state.units) {
    if (u.activity === 'destroyed') continue;
    u.activity = 'ready';
    u.fatigued = false;
    u.currentAction = null;
    u.hasMoved = false;
    u.hasAttacked = false;
    u.usedWeaponIds = [];
    u.attackKindUsed = null;
    snapshotUnitStartPositions(u);
  }

  state.round += 1;
  state.turnSide = 'player';
  state.selectedUnitId = null;
  state.selectedModelId = null;
  state.targetUnitId = null;
  state.selectedWeaponId = null;

  return `Koniec Rundy ${state.round - 1}. Znaczniki — Gracz: ${playerObj}, AI: ${aiObj}. Rozpoczyna się Runda ${state.round}.`;
}
