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
 * Moves either a whole unit formation (sticky/glued) or a single model,
 * resolving collisions with 'blocking' terrain and table boundaries.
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
): { enteredDifficult: boolean; enteredDangerous: boolean } {
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const isStrider = unitHasRule(unit, /\bStrider\b/i);
  let enteredDifficult = false;
  let enteredDangerous = false;

  const targets = modelId
    ? unit.models.filter((m) => m.alive && m.id === modelId)
    : unit.models.filter((m) => m.alive);

  for (const m of targets) {
    const prev = { x: m.x, y: m.y };
    let desiredX = m.x + dx;
    let desiredY = m.y + dy;

    if (maxMoveRadius !== undefined && maxMoveRadius >= 0) {
      const fromStartX = desiredX - m.startX;
      const fromStartY = desiredY - m.startY;
      const distFromStart = Math.hypot(fromStartX, fromStartY);
      if (distFromStart > maxMoveRadius && distFromStart > 1e-6) {
        const scale = maxMoveRadius / distFromStart;
        desiredX = m.startX + fromStartX * scale;
        desiredY = m.startY + fromStartY * scale;
      }
    }

    const next = resolveBlockingCollision(
      { x: desiredX, y: desiredY },
      m.radius,
      terrains,
      tableW,
      tableH,
      isFlying,
    );
    if (!isFlying && !isStrider && movementCrossesTerrainKind(prev, next, m.radius, terrains, 'difficult')) {
      enteredDifficult = true;
    }
    if (!isFlying && movementCrossesTerrainKind(prev, next, m.radius, terrains, 'dangerous')) {
      enteredDangerous = true;
    }
    m.x = next.x;
    m.y = next.y;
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
