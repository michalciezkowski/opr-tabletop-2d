import { buildAttackPlan, resolveAutoAttack } from './combat.ts';
import type { AttackResolution } from './combat.ts';
import {
  distBaseToBase,
  distPoints,
  evaluateUnitLOS,
  findPathAvoidingBlocking,
} from './geometry.ts';
import {
  getEffectiveMaxMove,
  getUnitCentroid,
  moveUnitOrModel,
  snapshotUnitStartPositions,
} from './engine.ts';
import { unitHasRule } from './parser.ts';
import type {
  AttackPlan,
  ParsedWeapon,
  TabletopState,
  TabletopUnit,
  UnitActionType,
  Vec2,
} from './types.ts';

export interface AiTurnResult {
  unitId: string;
  unitName: string;
  action: UnitActionType;
  movedPath: Vec2[];
  targetId: string | null;
  targetName: string | null;
  weaponId: string | null;
  attackPlan: AttackPlan | null;
  autoResolution: AttackResolution | null;
  needsManualRoll: boolean;
  summary: string;
}

function pickBestAiUnit(state: TabletopState): TabletopUnit | null {
  const ready = state.units.filter((u) => u.side === 'ai' && u.activity === 'ready');
  if (ready.length === 0) return null;
  const normal = ready.filter((u) => u.morale === 'normal');
  const pool = normal.length > 0 ? normal : ready;
  // Pick unit closest to an enemy or objective for dynamic action
  return pool[0];
}

function findBestRangedWeapon(unit: TabletopUnit): ParsedWeapon | null {
  const ranged = unit.weapons.filter((w) => w.range > 0);
  if (ranged.length === 0) return null;
  return ranged.sort((a, b) => b.range * b.attacks * b.count - a.range * a.attacks * a.count)[0];
}

function findBestMeleeWeapon(unit: TabletopUnit): ParsedWeapon | null {
  const melee = unit.weapons.filter((w) => w.range === 0);
  if (melee.length === 0) return null;
  return melee.sort(
    (a, b) => (b.attacks * b.count) * (1 + b.ap * 0.5) - (a.attacks * a.count) * (1 + a.ap * 0.5),
  )[0];
}

function findNearestEnemy(unit: TabletopUnit, enemies: TabletopUnit[]): {
  enemy: TabletopUnit;
  distance: number;
} | null {
  const myAlive = unit.models.filter((m) => m.alive);
  if (myAlive.length === 0 || enemies.length === 0) return null;

  let bestEnemy: TabletopUnit | null = null;
  let bestDist = Infinity;
  for (const enemy of enemies) {
    for (const m of myAlive) {
      for (const em of enemy.models) {
        if (!em.alive) continue;
        const d = distBaseToBase(m, em);
        if (d < bestDist) {
          bestDist = d;
          bestEnemy = enemy;
        }
      }
    }
  }
  return bestEnemy ? { enemy: bestEnemy, distance: bestDist } : null;
}

function moveFormationAlongPath(
  unit: TabletopUnit,
  path: Vec2[],
  state: TabletopState,
): void {
  if (path.length < 2) return;
  const start = path[0];
  const end = path[path.length - 1];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  moveUnitOrModel(unit, null, dx, dy, state.terrains, state.tableWidth, state.tableHeight);
}

/**
 * Executes one autonomous AI unit activation on the 2D tabletop:
 * - Recovers from Shaken if needed
 * - Navigates around Blocking terrain using A*
 * - Evaluates LOS & Cover, then shoots or charges
 * - In 'auto' rollMode resolves dice immediately; in 'manual' rollMode prepares AttackPlan for user dice input.
 */
export function runAiActivation(
  state: TabletopState,
  rng: () => number = Math.random,
): AiTurnResult | null {
  const unit = pickBestAiUnit(state);
  if (!unit) return null;

  snapshotUnitStartPositions(unit);
  unit.activity = 'active';
  state.selectedUnitId = unit.id;

  const enemies = state.units.filter((u) => u.side === 'player' && u.activity !== 'destroyed');

  // Shaken unit spends activation to rally (Hold)
  if (unit.morale === 'shaken') {
    unit.currentAction = 'hold';
    unit.morale = 'normal';
    unit.activity = 'activated';
    return {
      unitId: unit.id,
      unitName: unit.name,
      action: 'hold',
      movedPath: [getUnitCentroid(unit)],
      targetId: null,
      targetName: null,
      weaponId: null,
      attackPlan: null,
      autoResolution: null,
      needsManualRoll: false,
      summary: `${unit.name} (Shaken) wykonuje Hold i wraca do stanu Normal.`,
    };
  }

  const centroid = getUnitCentroid(unit);
  const leadRadius = unit.models.find((m) => m.alive)?.radius ?? 0.63;
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const advanceMax = getEffectiveMaxMove(unit, 'advance', state.terrains);
  const rushMax = getEffectiveMaxMove(unit, 'rush', state.terrains);

  const rangedWeapon = findBestRangedWeapon(unit);
  const meleeWeapon = findBestMeleeWeapon(unit);
  const nearest = findNearestEnemy(unit, enemies);

  // Choose strategic destination: nearest non-AI objective, or nearest enemy
  const openObjectives = state.objectives.filter((o) => o.owner !== 'ai');
  let goalPoint: Vec2 | null = null;
  let goalLabel = '';

  if (openObjectives.length > 0 && unit.role !== 'fire_support') {
    const sortedObj = [...openObjectives].sort(
      (a, b) => distPoints(centroid, a) - distPoints(centroid, b),
    );
    goalPoint = { x: sortedObj[0].x, y: sortedObj[0].y };
    goalLabel = `znacznik #${sortedObj[0].id}`;
  } else if (nearest) {
    goalPoint = getUnitCentroid(nearest.enemy);
    goalLabel = nearest.enemy.name;
  }

  // 1) Check if AI should CHARGE an enemy in range
  const wantsMelee =
    meleeWeapon &&
    (!rangedWeapon || unit.role === 'flanker' || unit.role === 'heavy' || (nearest && nearest.distance <= 8));

  if (wantsMelee && nearest && nearest.distance <= rushMax + 0.5) {
    const enemyCenter = getUnitCentroid(nearest.enemy);
    const angle = Math.atan2(enemyCenter.y - centroid.y, enemyCenter.x - centroid.x);
    const stopDist = Math.max(0.2, distPoints(centroid, enemyCenter) - (leadRadius * 2 + 0.3));
    const chargeDest: Vec2 = {
      x: centroid.x + Math.cos(angle) * Math.min(rushMax, stopDist),
      y: centroid.y + Math.sin(angle) * Math.min(rushMax, stopDist),
    };
    const path = findPathAvoidingBlocking(
      centroid,
      chargeDest,
      rushMax,
      leadRadius,
      state.terrains,
      state.tableWidth,
      state.tableHeight,
      isFlying,
    );
    moveFormationAlongPath(unit, path, state);
    unit.currentAction = 'charge';
    unit.fatigued = true;

    const plan = buildAttackPlan(unit, nearest.enemy, meleeWeapon, state.terrains);
    state.targetUnitId = nearest.enemy.id;
    state.selectedWeaponId = meleeWeapon.id;

    if (state.rollMode === 'manual') {
      return {
        unitId: unit.id,
        unitName: unit.name,
        action: 'charge',
        movedPath: path,
        targetId: nearest.enemy.id,
        targetName: nearest.enemy.name,
        weaponId: meleeWeapon.id,
        attackPlan: plan,
        autoResolution: null,
        needsManualRoll: true,
        summary: `${unit.name} szarżuje (Charge) na ${nearest.enemy.name} — wpisz wynik rzutu kośćmi w panelu walki.`,
      };
    }

    const res = resolveAutoAttack(plan, nearest.enemy, rng);
    unit.hasAttacked = true;
    unit.activity = 'activated';
    return {
      unitId: unit.id,
      unitName: unit.name,
      action: 'charge',
      movedPath: path,
      targetId: nearest.enemy.id,
      targetName: nearest.enemy.name,
      weaponId: meleeWeapon.id,
      attackPlan: plan,
      autoResolution: res,
      needsManualRoll: false,
      summary: `${unit.name} szarżuje (Charge) na ${nearest.enemy.name}. ${res.summary}`,
    };
  }

  // 2) Fire Support with existing LOS & range -> HOLD & SHOOT
  if (rangedWeapon && unit.role === 'fire_support' && enemies.length > 0) {
    const visibleTarget = enemies
      .map((e) => ({ enemy: e, los: evaluateUnitLOS(unit, e, state.terrains, rangedWeapon.range) }))
      .filter((x) => x.los.shootersWithLos > 0)
      .sort((a, b) => a.los.minDistance - b.los.minDistance)[0];

    if (visibleTarget) {
      unit.currentAction = 'hold';
      const plan = buildAttackPlan(unit, visibleTarget.enemy, rangedWeapon, state.terrains);
      state.targetUnitId = visibleTarget.enemy.id;
      state.selectedWeaponId = rangedWeapon.id;

      if (state.rollMode === 'manual') {
        return {
          unitId: unit.id,
          unitName: unit.name,
          action: 'hold',
          movedPath: [centroid],
          targetId: visibleTarget.enemy.id,
          targetName: visibleTarget.enemy.name,
          weaponId: rangedWeapon.id,
          attackPlan: plan,
          autoResolution: null,
          needsManualRoll: true,
          summary: `${unit.name} (Hold) strzela z ${rangedWeapon.name} do ${visibleTarget.enemy.name} — wpisz wynik rzutu kośćmi.`,
        };
      }

      const res = resolveAutoAttack(plan, visibleTarget.enemy, rng);
      unit.hasAttacked = true;
      unit.activity = 'activated';
      return {
        unitId: unit.id,
        unitName: unit.name,
        action: 'hold',
        movedPath: [centroid],
        targetId: visibleTarget.enemy.id,
        targetName: visibleTarget.enemy.name,
        weaponId: rangedWeapon.id,
        attackPlan: plan,
        autoResolution: res,
        needsManualRoll: false,
        summary: `${unit.name} (Hold) ostrzeliwuje ${visibleTarget.enemy.name}. ${res.summary}`,
      };
    }
  }

  // 3) Advance toward goal and check if we can shoot; otherwise Rush toward goal
  if (goalPoint) {
    const advPath = findPathAvoidingBlocking(
      centroid,
      goalPoint,
      advanceMax,
      leadRadius,
      state.terrains,
      state.tableWidth,
      state.tableHeight,
      isFlying,
    );
    moveFormationAlongPath(unit, advPath, state);

    if (rangedWeapon && enemies.length > 0) {
      const visibleAfterMove = enemies
        .map((e) => ({ enemy: e, los: evaluateUnitLOS(unit, e, state.terrains, rangedWeapon.range) }))
        .filter((x) => x.los.shootersWithLos > 0)
        .sort((a, b) => a.los.minDistance - b.los.minDistance)[0];

      if (visibleAfterMove) {
        unit.currentAction = 'advance';
        const plan = buildAttackPlan(unit, visibleAfterMove.enemy, rangedWeapon, state.terrains);
        state.targetUnitId = visibleAfterMove.enemy.id;
        state.selectedWeaponId = rangedWeapon.id;

        if (state.rollMode === 'manual') {
          return {
            unitId: unit.id,
            unitName: unit.name,
            action: 'advance',
            movedPath: advPath,
            targetId: visibleAfterMove.enemy.id,
            targetName: visibleAfterMove.enemy.name,
            weaponId: rangedWeapon.id,
            attackPlan: plan,
            autoResolution: null,
            needsManualRoll: true,
            summary: `${unit.name} (Advance → ${goalLabel}) strzela do ${visibleAfterMove.enemy.name} — wpisz wynik rzutu kośćmi.`,
          };
        }

        const res = resolveAutoAttack(plan, visibleAfterMove.enemy, rng);
        unit.hasAttacked = true;
        unit.activity = 'activated';
        return {
          unitId: unit.id,
          unitName: unit.name,
          action: 'advance',
          movedPath: advPath,
          targetId: visibleAfterMove.enemy.id,
          targetName: visibleAfterMove.enemy.name,
          weaponId: rangedWeapon.id,
          attackPlan: plan,
          autoResolution: res,
          needsManualRoll: false,
          summary: `${unit.name} (Advance → ${goalLabel}) ostrzeliwuje ${visibleAfterMove.enemy.name}. ${res.summary}`,
        };
      }
    }

    // No target in range after Advance -> upgrade to Rush for extra distance
    const extraMove = Math.max(0, rushMax - advanceMax);
    const currentCenter = getUnitCentroid(unit);
    let fullPath = advPath;
    if (extraMove > 0.2 && distPoints(currentCenter, goalPoint) > 1.5) {
      const rushPart = findPathAvoidingBlocking(
        currentCenter,
        goalPoint,
        extraMove,
        leadRadius,
        state.terrains,
        state.tableWidth,
        state.tableHeight,
        isFlying,
      );
      moveFormationAlongPath(unit, rushPart, state);
      fullPath = [...advPath, ...rushPart.slice(1)];
    }
    unit.currentAction = 'rush';
    unit.activity = 'activated';
    return {
      unitId: unit.id,
      unitName: unit.name,
      action: 'rush',
      movedPath: fullPath,
      targetId: null,
      targetName: null,
      weaponId: null,
      attackPlan: null,
      autoResolution: null,
      needsManualRoll: false,
      summary: `${unit.name} wykonuje Rush (${rushMax}") w stronę: ${goalLabel}.`,
    };
  }

  unit.currentAction = 'hold';
  unit.activity = 'activated';
  return {
    unitId: unit.id,
    unitName: unit.name,
    action: 'hold',
    movedPath: [centroid],
    targetId: null,
    targetName: null,
    weaponId: null,
    attackPlan: null,
    autoResolution: null,
    needsManualRoll: false,
    summary: `${unit.name} utrzymuje pozycję (Hold).`,
  };
}
