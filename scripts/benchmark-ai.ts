import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  buildAttackPlan,
  estimateExpectedWounds,
  getUnitFearBonus,
  isAssaultWeapon,
  resolveAutoAttack,
  resolveMeleeCounterAttack,
  resolveMoraleTest,
} from '../src/combat.ts';
import {
  circleIntersectsTerrain,
  distBaseToBase,
  distPoints,
  evaluateUnitLOS,
  findPathAvoidingBlocking,
  terrainHasTrait,
} from '../src/geometry.ts';
import {
  advanceToNextRound,
  autoLoadAiTransports,
  disembarkUnitFromTransport,
  evictUnitFromBlocking,
  faceUnitToward,
  getEffectiveMaxMove,
  getUnitCentroid,
  moveUnitOrModel,
  pullBackAfterMelee,
  recordFirstFinishedSide,
  snapshotUnitStartPositions,
  updateObjectiveOwnership,
} from '../src/engine.ts';
import { parseRosterToUnits, unitHasRule } from '../src/parser.ts';
import { FACTION_DEMO_PRESETS } from '../src/presets.ts';
import {
  createDefaultObjectives,
  DEPLOYMENT_LAYOUTS,
  deployUnitsInZones,
  generateThemedTerrain,
  getTableDimensions,
  TERRAIN_THEMES,
} from '../src/terrain.ts';
import { runAiActivation } from '../src/ai.ts';
import type {
  GameScale,
  ObjectiveMarker,
  ParsedWeapon,
  TabletopState,
  TabletopUnit,
  Vec2,
} from '../src/types.ts';

type PlayerTactic =
  | 'objective_rush'
  | 'focus_fire'
  | 'melee_spearhead'
  | 'activation_bait'
  | 'adaptive_hybrid';

const TACTICS: PlayerTactic[] = [
  'objective_rush',
  'focus_fire',
  'melee_spearhead',
  'activation_bait',
  'adaptive_hybrid',
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getAliveModels(u: TabletopUnit) {
  return u.models.filter((m) => m.alive);
}

function getRemainingHp(u: TabletopUnit): number {
  return u.models.reduce((s, m) => s + (m.alive ? Math.max(1, m.maxWounds - m.wounds) : 0), 0);
}

function getMaxHp(u: TabletopUnit): number {
  return u.models.reduce((s, m) => s + m.maxWounds, 0);
}

function isUnitOnObjective(u: TabletopUnit, obj: ObjectiveMarker): boolean {
  if (u.activity === 'destroyed' || u.embarkedInId) return false;
  return u.models.some((m) => m.alive && distPoints(m, obj) <= 3 + m.radius);
}

function isUnitInCover(u: TabletopUnit, state: TabletopState): boolean {
  return u.models.some(
    (m) =>
      m.alive &&
      state.terrains.some(
        (t) =>
          (terrainHasTrait(t, 'cover') || terrainHasTrait(t, 'cover_inside')) &&
          circleIntersectsTerrain(m, m.radius, t),
      ),
  );
}

function unitCrossedDangerous(u: TabletopUnit, state: TabletopState): boolean {
  if (unitHasRule(u, /\bFlying\b|\bStrider\b/i)) return false;
  return u.models.some(
    (m) =>
      m.alive &&
      state.terrains.some(
        (t) => terrainHasTrait(t, 'dangerous') && circleIntersectsTerrain(m, m.radius, t),
      ),
  );
}

function getUnitBestWeaponRange(u: TabletopUnit): number {
  return u.weapons.reduce((m, w) => Math.max(m, w.range), 0);
}

function getUnitBestMeleePower(u: TabletopUnit): number {
  return u.weapons
    .filter((w) => w.range === 0)
    .reduce((sum, w) => sum + w.attacks * (1 + w.ap * 0.45 + w.deadly * 0.5), 0);
}

function moveUnitAlongPath(
  state: TabletopState,
  unit: TabletopUnit,
  goal: Vec2,
  maxDist: number,
): boolean {
  const start = getUnitCentroid(unit);
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const avgRadius = unit.models[0]?.radius ?? 0.6;
  const path = findPathAvoidingBlocking(
    start,
    goal,
    maxDist,
    avgRadius,
    state.terrains,
    state.tableWidth,
    state.tableHeight,
    isFlying,
  );
  let remaining = maxDist;
  let moved = false;
  let cursor = start;
  for (let i = 1; i < path.length && remaining > 0.15; i++) {
    const seg = path[i];
    const d = distPoints(cursor, seg);
    if (d < 0.05) continue;
    const step = Math.min(remaining, d);
    const ratio = step / d;
    const dx = (seg.x - cursor.x) * ratio;
    const dy = (seg.y - cursor.y) * ratio;
    moveUnitOrModel(unit, null, dx, dy, state.terrains, state.tableWidth, state.tableHeight, maxDist, state.units);
    cursor = getUnitCentroid(unit);
    remaining -= step;
    moved = true;
  }
  evictUnitFromBlocking(unit, state.terrains, state.tableWidth, state.tableHeight, maxDist, state.units);
  return moved;
}

function pickPlayerUnit(
  state: TabletopState,
  tactic: PlayerTactic,
  rng: () => number,
): TabletopUnit | null {
  const ready = state.units.filter((u) => u.side === 'player' && u.activity === 'ready');
  if (ready.length === 0) return null;

  // Prefer units not waiting inside a ready transport
  const pool = ready.filter((u) => {
    if (!u.embarkedInId) return true;
    const tr = state.units.find((x) => x.id === u.embarkedInId);
    return !tr || tr.activity !== 'ready';
  });
  const candidates = pool.length > 0 ? pool : ready;

  const enemies = state.units.filter(
    (u) => u.side === 'ai' && u.activity !== 'destroyed' && !u.embarkedInId,
  );
  const aiReadyCount = enemies.filter((u) => u.activity === 'ready').length;

  const scored = candidates.map((u) => {
    let score = (rng() - 0.5) * 4;
    if (u.morale === 'shaken') score -= 25;
    if (u.transportCapacity > 0) score += 22;

    const bestRange = getUnitBestWeaponRange(u);
    const meleePow = getUnitBestMeleePower(u);
    const maxAdv = getEffectiveMaxMove(u, 'advance', state.terrains);

    if (tactic === 'activation_bait') {
      // Stalling: while AI still has ready units, activate cheap/backline/support units first;
      // hold elites, fast objective-grabbers, and melee hammers for last!
      if (aiReadyCount > 0) {
        score -= (u.points || 100) * 0.25;
        if (bestRange >= 24) score += 18;
        if (meleePow >= 6) score -= 25;
        if (state.round >= 3 && maxAdv >= 8) score -= 20;
      } else {
        score += (u.points || 100) * 0.25;
      }
    } else if (tactic === 'focus_fire') {
      // Activate heavy shooters first to delete threats before they act
      score += bestRange * 1.1 + (u.points || 100) * 0.1;
    } else if (tactic === 'melee_spearhead') {
      // Activate fast / melee units first, especially if an enemy is Fatigued/Shaken or in charge range
      score += meleePow * 3 + maxAdv * 2;
      const inCharge = enemies.some(
        (e) =>
          distBaseToBase(u, e) <= getEffectiveMaxMove(u, 'charge', state.terrains) + 0.5,
      );
      if (inCharge) score += 35;
    } else if (tactic === 'objective_rush') {
      // Fast units and units closest to unowned objectives go first
      const unowned = state.objectives.filter((o) => o.owner !== 'player');
      const minObjDist = unowned.reduce(
        (best, o) => Math.min(best, distPoints(getUnitCentroid(u), o)),
        99,
      );
      score += maxAdv * 2.5 - minObjDist * 1.5;
    } else if (tactic === 'adaptive_hybrid') {
      // Tournament hybrid: stall high-value closers in R3-R4 while AI has activations,
      // but immediately punish exposed/wounded ready AI units!
      const canFinishReadyEnemy = enemies.some((e) => {
        if (e.activity !== 'ready') return false;
        const d = distBaseToBase(u, e);
        return d <= bestRange + maxAdv && getRemainingHp(e) <= 3;
      });
      if (canFinishReadyEnemy) score += 45;
      if (state.round >= 3 && aiReadyCount > 0) {
        score -= (u.points || 100) * 0.18;
      } else if (state.round <= 2) {
        score += bestRange * 0.7;
      }
    }
    return { u, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].u;
}

function chooseBestPlayerTarget(
  state: TabletopState,
  unit: TabletopUnit,
  weapon: ParsedWeapon,
  tactic: PlayerTactic,
): { target: TabletopUnit; expected: number; los: ReturnType<typeof evaluateUnitLOS> } | null {
  const enemies = state.units.filter(
    (u) => u.side === 'ai' && u.activity !== 'destroyed' && !u.embarkedInId,
  );
  let best: {
    target: TabletopUnit;
    expected: number;
    score: number;
    los: ReturnType<typeof evaluateUnitLOS>;
  } | null = null;

  for (const e of enemies) {
    const los = evaluateUnitLOS(unit, e, state.terrains);
    if (los.status === 'blocked' && !weapon.indirect) continue;
    if (weapon.range > 0 && los.minDistance > weapon.range + 0.05) continue;
    const plan = buildAttackPlan(unit, e, weapon, state.terrains);
    const expected = estimateExpectedWounds(plan, e);
    if (expected <= 0.01) continue;

    const remHp = getRemainingHp(e);
    const killProb = Math.min(1.5, expected / Math.max(1, remHp));
    const onObj = state.objectives.some((o) => isUnitOnObjective(e, o));
    const isWounded = remHp < getMaxHp(e);
    const isReady = e.activity === 'ready';

    let score = expected * 18 + killProb * 30;
    if (tactic === 'focus_fire' || tactic === 'adaptive_hybrid') {
      if (isWounded) score += 28; // Finish off wounded units!
      if (killProb >= 0.85) score += 35; // Delete an enemy activation!
      if (isReady) score += 16; // Kill before it activates
    }
    if (onObj) {
      score += state.round >= 3 ? 42 : 20;
    }
    if (e.morale === 'shaken' && weapon.range === 0) {
      score += 24; // Free melee vs Shaken (no counter-attack!)
    }
    if (e.fatigued && weapon.range === 0) {
      score += 18; // Melee vs Fatigued (counter hits on 6+)
    }
    if (weapon.ap >= 2 || weapon.deadly > 0) {
      if (e.defense <= 3 || e.tough >= 3) score += 16;
    }
    if (weapon.blast > 0) {
      score += getAliveModels(e).length * 6;
    }

    if (!best || score > best.score) {
      best = { target: e, expected, score, los };
    }
  }
  return best;
}

function executePlayerMelee(
  state: TabletopState,
  attacker: TabletopUnit,
  defender: TabletopUnit,
  rng: () => number,
): void {
  faceUnitToward(attacker, defender);
  const meleeWeapons = attacker.weapons.filter((w) => w.range === 0);
  const isCharging = attacker.currentAction === 'charge';

  let attackerWoundsDealt = 0;
  for (let wi = 0; wi < meleeWeapons.length; wi++) {
    const w = meleeWeapons[wi];
    if (defender.activity === 'destroyed') break;
    const plan = buildAttackPlan(attacker, defender, w, state.terrains, {
      isCharge: isCharging && wi === 0,
    });
    const res = resolveAutoAttack(plan, defender, rng);
    attackerWoundsDealt += res.woundsAfterRegen;
  }

  let defenderWoundsDealt = 0;
  if (defender.activity !== 'destroyed' && defender.morale !== 'shaken') {
    const counter = resolveMeleeCounterAttack(defender, attacker, state.terrains, rng);
    if (counter) defenderWoundsDealt = counter.woundsDealt;
  }

  if (attacker.activity !== 'destroyed' && defender.activity !== 'destroyed') {
    const aScore = attackerWoundsDealt + getUnitFearBonus(attacker);
    const dScore = defenderWoundsDealt + getUnitFearBonus(defender);
    if (aScore > dScore) {
      resolveMoraleTest(defender, true, rng);
    } else if (dScore > aScore) {
      resolveMoraleTest(attacker, true, rng);
    }
    if (attacker.activity !== 'destroyed' && defender.activity !== 'destroyed') {
      pullBackAfterMelee(attacker, defender, state.terrains, state.tableWidth, state.tableHeight, state.units);
    }
  }
  // OPR Consolidation (3") if defender was wiped out -> step onto nearest unowned objective!
  if (attacker.activity !== 'destroyed' && defender.activity === 'destroyed') {
    const unowned = state.objectives
      .filter((o) => o.owner !== 'player')
      .sort((a, b) => distPoints(getUnitCentroid(attacker), a) - distPoints(getUnitCentroid(attacker), b));
    if (unowned[0] && distPoints(getUnitCentroid(attacker), unowned[0]) <= 6) {
      moveUnitAlongPath(state, attacker, unowned[0], 3);
    }
  }
}

function executePlayerShooting(
  state: TabletopState,
  attacker: TabletopUnit,
  tactic: PlayerTactic,
  rng: () => number,
  assaultOnly = false,
): boolean {
  let shotAny = false;
  for (const w of attacker.weapons) {
    if (w.range <= 0) continue;
    if (assaultOnly && !isAssaultWeapon(w)) continue;
    const pick = chooseBestPlayerTarget(state, attacker, w, tactic);
    if (!pick) continue;
    faceUnitToward(attacker, pick.target);
    const plan = buildAttackPlan(attacker, pick.target, w, state.terrains);
    const res = resolveAutoAttack(plan, pick.target, rng);
    if (res.moraleTestNeeded && pick.target.activity !== 'destroyed') {
      resolveMoraleTest(pick.target, false, rng);
    }
    shotAny = true;
  }
  return shotAny;
}

function runPlayerTacticalActivation(
  state: TabletopState,
  tactic: PlayerTactic,
  rng: () => number,
): boolean {
  const unit = pickPlayerUnit(state, tactic, rng);
  if (!unit) return false;

  snapshotUnitStartPositions(unit);

  // Shaken -> rally (Hold)
  if (unit.morale === 'shaken') {
    unit.morale = 'normal';
    unit.currentAction = 'hold';
    unit.activity = 'activated';
    recordFirstFinishedSide(state);
    return true;
  }

  // Disembark if embarked and near objective or enemy
  if (unit.embarkedInId) {
    const carrier = state.units.find((x) => x.id === unit.embarkedInId);
    if (carrier && carrier.activity !== 'destroyed') {
      disembarkUnitFromTransport(unit, carrier, state.terrains, state.tableWidth, state.tableHeight, state.units);
    }
  }

  const maxAdv = getEffectiveMaxMove(unit, 'advance', state.terrains);
  const maxRush = getEffectiveMaxMove(unit, 'rush', state.terrains);
  const maxCharge = getEffectiveMaxMove(unit, 'charge', state.terrains);
  const bestRange = getUnitBestWeaponRange(unit);
  const meleePow = getUnitBestMeleePower(unit);
  const enemies = state.units.filter(
    (u) => u.side === 'ai' && u.activity !== 'destroyed' && !u.embarkedInId,
  );
  const c = getUnitCentroid(unit);

  // Check if unit is currently the sole player holder of an objective in R3/R4
  const holdingObj = state.objectives.find((o) => {
    if (!isUnitOnObjective(unit, o)) return false;
    const otherAllies = state.units.some(
      (a) =>
        a.id !== unit.id &&
        a.side === 'player' &&
        a.activity !== 'destroyed' &&
        !a.embarkedInId &&
        isUnitOnObjective(a, o),
    );
    return !otherAllies;
  });

  // 1. Evaluate Charge (especially for melee_spearhead, adaptive_hybrid, or finishing weak/objective enemies)
  let bestChargeTarget: { target: TabletopUnit; score: number } | null = null;
  if (meleePow >= 2 || tactic === 'melee_spearhead') {
    for (const e of enemies) {
      const d = distBaseToBase(unit, e);
      if (d > maxCharge + 0.25) continue;
      // Don't leave sole objective in R4 unless charging someone ON an objective
      const enemyOnObj = state.objectives.some((o) => isUnitOnObjective(e, o));
      if (holdingObj && state.round === state.maxRounds && !enemyOnObj) continue;

      const meleeWeapons = unit.weapons.filter((w) => w.range === 0);
      let expWounds = 0;
      for (const w of meleeWeapons) {
        expWounds += estimateExpectedWounds(
          buildAttackPlan(unit, e, w, state.terrains, { isCharge: true }),
          e,
        );
      }
      const remHp = getRemainingHp(e);
      let score = expWounds * 22 + (expWounds >= remHp ? 35 : 0);
      if (e.morale === 'shaken') score += 30;
      if (e.fatigued) score += 20;
      if (enemyOnObj) score += state.round >= 3 ? 45 : 22;
      if (tactic === 'melee_spearhead') score += 25;
      if (tactic === 'focus_fire' && bestRange >= 18) score -= 35;

      // Penalize charging a healthy full-strength melee monster
      const enemyMelee = getUnitBestMeleePower(e);
      if (e.morale !== 'shaken' && !e.fatigued && enemyMelee > meleePow * 1.4 && expWounds < remHp) {
        score -= 30;
      }

      if (score > 25 && (!bestChargeTarget || score > bestChargeTarget.score)) {
        bestChargeTarget = { target: e, score };
      }
    }
  }

  if (bestChargeTarget) {
    unit.currentAction = 'charge';
    const tc = getUnitCentroid(bestChargeTarget.target);
    moveUnitAlongPath(state, unit, tc, maxCharge);
    // Assault weapons before melee
    executePlayerShooting(state, unit, tactic, rng, true);
    if (bestChargeTarget.target.activity !== 'destroyed') {
      executePlayerMelee(state, unit, bestChargeTarget.target, rng);
    }
    unit.activity = 'activated';
    recordFirstFinishedSide(state);
    return true;
  }

  // 2. Choose best objective to take / contest
  const unownedObjs = state.objectives
    .filter((o) => o.owner !== 'player')
    .map((o) => {
      const d = distPoints(c, o);
      const aiHolders = enemies.filter((e) => isUnitOnObjective(e, o)).length;
      const alliesNear = state.units.filter(
        (a) =>
          a.id !== unit.id &&
          a.side === 'player' &&
          a.activity !== 'destroyed' &&
          !a.embarkedInId &&
          distPoints(getUnitCentroid(a), o) <= 6,
      ).length;
      let val = 100 - d * 2.2 - alliesNear * 28;
      if (o.owner === 'ai') val += state.round >= 3 ? 35 : 15;
      if (aiHolders === 0) val += 22; // Free grab!
      return { o, d, val };
    })
    .sort((a, b) => b.val - a.val);

  const topObj = unownedObjs[0];

  // 3. In Round 4 (or Objective Rush), if we can Rush onto an unowned objective and can't reach it with Advance -> RUSH!
  const urgentObjRush =
    topObj &&
    !holdingObj &&
    topObj.d > maxAdv + 2.5 &&
    topObj.d <= maxRush + 2.8 &&
    (state.round === state.maxRounds ||
      tactic === 'objective_rush' ||
      (tactic === 'adaptive_hybrid' && state.round >= 3) ||
      bestRange === 0);

  if (urgentObjRush && topObj) {
    unit.currentAction = 'rush';
    moveUnitAlongPath(state, unit, topObj.o, maxRush);
    unit.activity = 'activated';
    recordFirstFinishedSide(state);
    return true;
  }

  // 4. If holding an objective solely in R3-R4 and can shoot from here -> HOLD & SHOOT
  if (holdingObj && bestRange > 0) {
    const canShootNow = unit.weapons.some(
      (w) => w.range > 0 && chooseBestPlayerTarget(state, unit, w, tactic) !== null,
    );
    if (canShootNow || state.round === state.maxRounds) {
      unit.currentAction = 'hold';
      executePlayerShooting(state, unit, tactic, rng, false);
      unit.activity = 'activated';
      recordFirstFinishedSide(state);
      return true;
    }
  }

  // 5. Advance toward best objective (or toward cover / firing position for focus_fire) and shoot!
  let moveGoal: Vec2 | null = null;
  if (tactic === 'focus_fire' && bestRange >= 18 && state.round <= 3) {
    // Prefer nearby cover within Advance range if we have targets
    const coverPieces = state.terrains
      .filter((t) => terrainHasTrait(t, 'cover') || terrainHasTrait(t, 'cover_inside'))
      .filter((t) => !terrainHasTrait(t, 'dangerous'))
      .sort((a, b) => distPoints(c, a) - distPoints(c, b));
    const nearCover = coverPieces[0];
    if (nearCover && distPoints(c, nearCover) <= maxAdv + 1 && !isUnitInCover(unit, state)) {
      moveGoal = { x: nearCover.x, y: nearCover.y };
    } else if (topObj && state.round >= 3) {
      moveGoal = topObj.o;
    } else if (enemies.length > 0) {
      const closestEnemy = [...enemies].sort((a, b) => distBaseToBase(unit, a) - distBaseToBase(unit, b))[0];
      if (distBaseToBase(unit, closestEnemy) > bestRange - 2) {
        moveGoal = getUnitCentroid(closestEnemy);
      }
    }
  } else if (topObj && !holdingObj) {
    moveGoal = topObj.o;
  } else if (enemies.length > 0) {
    const closestEnemy = [...enemies].sort((a, b) => distBaseToBase(unit, a) - distBaseToBase(unit, b))[0];
    moveGoal = getUnitCentroid(closestEnemy);
  }

  if (moveGoal && !holdingObj) {
    // If pure melee or completely out of shooting range even after Advance, Rush forward
    const closestEnemyDist = enemies.reduce((m, e) => Math.min(m, distBaseToBase(unit, e)), 999);
    const canShootAfterAdvance = bestRange > 0 && closestEnemyDist - maxAdv <= bestRange;
    if (!canShootAfterAdvance && distPoints(c, moveGoal) > maxAdv + 1) {
      unit.currentAction = 'rush';
      moveUnitAlongPath(state, unit, moveGoal, maxRush);
      unit.activity = 'activated';
      recordFirstFinishedSide(state);
      return true;
    }
    unit.currentAction = 'advance';
    moveUnitAlongPath(state, unit, moveGoal, maxAdv);
    executePlayerShooting(state, unit, tactic, rng, false);
    unit.activity = 'activated';
    recordFirstFinishedSide(state);
    return true;
  }

  // Fallback: Hold & Shoot
  unit.currentAction = 'hold';
  executePlayerShooting(state, unit, tactic, rng, false);
  unit.activity = 'activated';
  recordFirstFinishedSide(state);
  return true;
}

interface Telemetry {
  games: number;
  aiWins: number;
  playerWins: number;
  draws: number;
  totalAiVp: number;
  totalPlayerVp: number;
  totalAiObjEnd: number;
  totalPlayerObjEnd: number;
  totalAiKillsPct: number;
  totalPlayerKillsPct: number;
  aiActions: Record<string, number>;
  aiLeftOwnObjective: number;
  aiMissedR4ObjectiveContest: number;
  aiRushedWithTargetInRange: number;
  aiEnteredDangerous: number;
  aiWastedFocusFire: number;
  aiShotFromOpenWhenCoverNearby: number;
  aiChargedFullHealthWhenWeakAvailable: number;
  aiVpByRound: [number, number, number, number];
  playerVpByRound: [number, number, number, number];
}

function emptyTelemetry(): Telemetry {
  return {
    games: 0,
    aiWins: 0,
    playerWins: 0,
    draws: 0,
    totalAiVp: 0,
    totalPlayerVp: 0,
    totalAiObjEnd: 0,
    totalPlayerObjEnd: 0,
    totalAiKillsPct: 0,
    totalPlayerKillsPct: 0,
    aiActions: { hold: 0, advance: 0, rush: 0, charge: 0 },
    aiLeftOwnObjective: 0,
    aiMissedR4ObjectiveContest: 0,
    aiRushedWithTargetInRange: 0,
    aiEnteredDangerous: 0,
    aiWastedFocusFire: 0,
    aiShotFromOpenWhenCoverNearby: 0,
    aiChargedFullHealthWhenWeakAvailable: 0,
    aiVpByRound: [0, 0, 0, 0],
    playerVpByRound: [0, 0, 0, 0],
  };
}

function mergeTelemetry(dst: Telemetry, src: Telemetry) {
  dst.games += src.games;
  dst.aiWins += src.aiWins;
  dst.playerWins += src.playerWins;
  dst.draws += src.draws;
  dst.totalAiVp += src.totalAiVp;
  dst.totalPlayerVp += src.totalPlayerVp;
  dst.totalAiObjEnd += src.totalAiObjEnd;
  dst.totalPlayerObjEnd += src.totalPlayerObjEnd;
  dst.totalAiKillsPct += src.totalAiKillsPct;
  dst.totalPlayerKillsPct += src.totalPlayerKillsPct;
  for (const k of Object.keys(src.aiActions)) {
    dst.aiActions[k] = (dst.aiActions[k] ?? 0) + src.aiActions[k];
  }
  dst.aiLeftOwnObjective += src.aiLeftOwnObjective;
  dst.aiMissedR4ObjectiveContest += src.aiMissedR4ObjectiveContest;
  dst.aiRushedWithTargetInRange += src.aiRushedWithTargetInRange;
  dst.aiEnteredDangerous += src.aiEnteredDangerous;
  dst.aiWastedFocusFire += src.aiWastedFocusFire;
  dst.aiShotFromOpenWhenCoverNearby += src.aiShotFromOpenWhenCoverNearby;
  dst.aiChargedFullHealthWhenWeakAvailable += src.aiChargedFullHealthWhenWeakAvailable;
  for (let i = 0; i < 4; i++) {
    dst.aiVpByRound[i] += src.aiVpByRound[i];
    dst.playerVpByRound[i] += src.playerVpByRound[i];
  }
}

function runSingleGame(
  scale: GameScale,
  tactic: PlayerTactic,
  gameIndex: number,
  seed: number,
): {
  winner: 'player' | 'ai' | 'draw';
  playerFaction: string;
  aiFaction: string;
  theme: string;
  telemetry: Telemetry;
} {
  const rng = mulberry32(seed);
  const pool = FACTION_DEMO_PRESETS;
  const pIdx = gameIndex % pool.length;
  const aIdx = (pIdx + 1 + Math.floor(rng() * (pool.length - 1))) % pool.length;
  const pPreset = pool[pIdx];
  const aPreset = pool[aIdx];

  const theme = TERRAIN_THEMES[gameIndex % TERRAIN_THEMES.length].id;
  const layout = DEPLOYMENT_LAYOUTS[gameIndex % DEPLOYMENT_LAYOUTS.length].id;
  const { width: tableW, height: tableH } = getTableDimensions(scale);

  const terrains = generateThemedTerrain(scale, theme, rng, layout, 'standard');
  const objectives = createDefaultObjectives(scale, terrains);
  const pUnits = parseRosterToUnits(
    scale === 'skirmish' ? pPreset.skirmish : pPreset.full,
    'player',
    scale,
    tableW,
    tableH,
  );
  const aUnits = parseRosterToUnits(
    scale === 'skirmish' ? aPreset.skirmish : aPreset.full,
    'ai',
    scale,
    tableW,
    tableH,
  );

  const units = [...pUnits, ...aUnits];
  deployUnitsInZones(units, layout, terrains, tableW, tableH, rng);
  autoLoadAiTransports(units);

  const state: TabletopState = {
    phase: 'play',
    scale,
    terrainTheme: theme,
    terrainDensity: 'standard',
    deploymentLayout: layout,
    tableWidth: tableW,
    tableHeight: tableH,
    round: 1,
    maxRounds: 4,
    turnSide: rng() < 0.5 ? 'player' : 'ai',
    firstFinishedSide: null,
    playerVp: 0,
    aiVp: 0,
    gameOver: false,
    rollMode: 'auto',
    dragMode: 'unit',
    playerRosterRaw: '',
    aiRosterRaw: '',
    terrains,
    objectives,
    units,
    selectedUnitId: null,
    selectedModelId: null,
    targetUnitId: null,
    selectedWeaponId: null,
    selectedTerrainId: null,
    showRanges: false,
    showLos: false,
    measureMode: false,
    log: [],
  };

  const tel = emptyTelemetry();
  tel.games = 1;

  for (let round = 1; round <= 4; round++) {
    let safety = 0;
    while (safety++ < 80) {
      const pReady = state.units.some((u) => u.side === 'player' && u.activity === 'ready');
      const aReady = state.units.some((u) => u.side === 'ai' && u.activity === 'ready');
      if (!pReady && !aReady) break;

      const sideToAct =
        state.turnSide === 'player' ? (pReady ? 'player' : 'ai') : aReady ? 'ai' : 'player';

      if (sideToAct === 'player') {
        runPlayerTacticalActivation(state, tactic, rng);
        state.turnSide = aReady ? 'ai' : 'player';
      } else {
        // Snapshot pre-activation AI state for mistake detection
        const preSnapshot = new Map<
          string,
          { onSoleObj: boolean; distToUnownedObj: number; maxRush: number; bestRange: number; nearCover: boolean }
        >();
        const pEnemies = state.units.filter(
          (u) => u.side === 'player' && u.activity !== 'destroyed' && !u.embarkedInId,
        );
        for (const u of state.units) {
          if (u.side !== 'ai' || u.activity !== 'ready') continue;
          const uc = getUnitCentroid(u);
          const onSoleObj = state.objectives.some(
            (o) =>
              o.owner === 'ai' &&
              isUnitOnObjective(u, o) &&
              !state.units.some(
                (other) =>
                  other.id !== u.id &&
                  other.side === 'ai' &&
                  other.activity !== 'destroyed' &&
                  !other.embarkedInId &&
                  isUnitOnObjective(other, o),
              ),
          );
          const unowned = state.objectives.filter((o) => o.owner !== 'ai');
          const distToUnownedObj = unowned.reduce(
            (best, o) => Math.min(best, distPoints(uc, o)),
            999,
          );
          const maxAdv = getEffectiveMaxMove(u, 'advance', state.terrains);
          const nearCover =
            !isUnitInCover(u, state) &&
            state.terrains.some(
              (t) =>
                (terrainHasTrait(t, 'cover') || terrainHasTrait(t, 'cover_inside')) &&
                !terrainHasTrait(t, 'dangerous') &&
                distPoints(uc, t) <= maxAdv,
            );
          preSnapshot.set(u.id, {
            onSoleObj,
            distToUnownedObj,
            maxRush: getEffectiveMaxMove(u, 'rush', state.terrains),
            bestRange: getUnitBestWeaponRange(u),
            nearCover,
          });
        }

        const preEnemyHp = new Map<string, { rem: number; max: number }>();
        for (const e of pEnemies) {
          preEnemyHp.set(e.id, { rem: getRemainingHp(e), max: getMaxHp(e) });
        }
        const res = runAiActivation(state, rng);
        if (res) {
          tel.aiActions[res.action] = (tel.aiActions[res.action] ?? 0) + 1;
          const acted = state.units.find((x) => x.id === res.unitId);
          const pre = preSnapshot.get(res.unitId);
          if (acted && pre) {
            // 1. Left own sole objective!
            if (
              pre.onSoleObj &&
              acted.activity !== 'destroyed' &&
              !state.objectives.some((o) => o.owner === 'ai' && isUnitOnObjective(acted, o))
            ) {
              tel.aiLeftOwnObjective++;
            }
            // 2. Missed R4 objective contest despite being within Rush range
            if (
              state.round === 4 &&
              !pre.onSoleObj &&
              pre.distToUnownedObj <= pre.maxRush + 2.5 &&
              acted.activity !== 'destroyed' &&
              !state.objectives.some((o) => isUnitOnObjective(acted, o))
            ) {
              tel.aiMissedR4ObjectiveContest++;
            }
            // 3. Rushed even though a shooting target was in range
            if (res.action === 'rush' && pre.bestRange > 0) {
              const hadTargetInRange = pEnemies.some((e) => {
                const los = evaluateUnitLOS(acted, e, state.terrains);
                return los.status !== 'blocked' && los.minDistance <= pre.bestRange;
              });
              if (hadTargetInRange) tel.aiRushedWithTargetInRange++;
            }
            // 4. Entered Dangerous Terrain
            if (acted.activity !== 'destroyed' && unitCrossedDangerous(acted, state)) {
              tel.aiEnteredDangerous++;
            }
            // 5. Shot at full-HP enemy when a wounded (≤50% HP) enemy was also in range/LOS
            if (
              (res.action === 'hold' || res.action === 'advance') &&
              res.targetId &&
              res.attackPlan
            ) {
              const chosenPre = preEnemyHp.get(res.targetId);
              if (chosenPre && chosenPre.rem === chosenPre.max) {
                const usedRange =
                  acted.weapons.find((w) => w.id === res.attackPlan!.weaponId)?.range ??
                  pre.bestRange;
                const woundedInRange = pEnemies.some((e) => {
                  const ep = preEnemyHp.get(e.id);
                  return (
                    e.id !== res.targetId &&
                    ep !== undefined &&
                    ep.rem < ep.max &&
                    ep.rem <= Math.ceil(ep.max * 0.65) &&
                    distBaseToBase(acted, e) <= usedRange &&
                    evaluateUnitLOS(acted, e, state.terrains).status !== 'blocked'
                  );
                });
                if (woundedInRange) tel.aiWastedFocusFire++;
              }
              // 6. Shot from open when safe Cover was within Advance range
              if (pre.nearCover && !isUnitInCover(acted, state)) {
                tel.aiShotFromOpenWhenCoverNearby++;
              }
            }
          }
        }
        state.turnSide = pReady ? 'player' : 'ai';
      }
    }

    // End of round scoring
    updateObjectiveOwnership(state.objectives, state.units);
    const pObjNow = state.objectives.filter((o) => o.owner === 'player').length;
    const aObjNow = state.objectives.filter((o) => o.owner === 'ai').length;
    tel.playerVpByRound[round - 1] += pObjNow;
    tel.aiVpByRound[round - 1] += aObjNow;
    advanceToNextRound(state);
  }

  const pObjEnd = state.objectives.filter((o) => o.owner === 'player').length;
  const aObjEnd = state.objectives.filter((o) => o.owner === 'ai').length;
  const pDestroyed = pUnits.filter((u) => u.activity === 'destroyed').length;
  const aDestroyed = aUnits.filter((u) => u.activity === 'destroyed').length;

  tel.totalPlayerVp = state.playerVp;
  tel.totalAiVp = state.aiVp;
  tel.totalPlayerObjEnd = pObjEnd;
  tel.totalAiObjEnd = aObjEnd;
  tel.totalAiKillsPct = pUnits.length ? (pDestroyed / pUnits.length) * 100 : 0;
  tel.totalPlayerKillsPct = aUnits.length ? (aDestroyed / aUnits.length) * 100 : 0;

  let winner: 'player' | 'ai' | 'draw' = 'draw';
  if (pObjEnd > aObjEnd || (pObjEnd === aObjEnd && state.playerVp > state.aiVp)) {
    winner = 'player';
    tel.playerWins = 1;
  } else if (aObjEnd > pObjEnd || (aObjEnd === pObjEnd && state.aiVp > state.playerVp)) {
    winner = 'ai';
    tel.aiWins = 1;
  } else {
    tel.draws = 1;
  }

  return {
    winner,
    playerFaction: pPreset.name,
    aiFaction: aPreset.name,
    theme,
    telemetry: tel,
  };
}

// Run 50 Skirmish + 50 Full Scale = 100 games
const startMs = Date.now();
const byScale: Record<GameScale, Telemetry> = {
  skirmish: emptyTelemetry(),
  full: emptyTelemetry(),
};
const byTactic: Record<PlayerTactic, Telemetry> = {
  objective_rush: emptyTelemetry(),
  focus_fire: emptyTelemetry(),
  melee_spearhead: emptyTelemetry(),
  activation_bait: emptyTelemetry(),
  adaptive_hybrid: emptyTelemetry(),
};
const byAiFaction: Record<string, Telemetry> = {};
const byTheme: Record<string, Telemetry> = {};

let globalIdx = 0;
for (const scale of ['skirmish', 'full'] as GameScale[]) {
  for (let i = 0; i < 50; i++) {
    const tactic = TACTICS[i % TACTICS.length]; // 10 games per tactic per scale
    const seed = 20260001 + globalIdx * 7919;
    const result = runSingleGame(scale, tactic, globalIdx, seed);
    mergeTelemetry(byScale[scale], result.telemetry);
    mergeTelemetry(byTactic[tactic], result.telemetry);
    if (!byAiFaction[result.aiFaction]) byAiFaction[result.aiFaction] = emptyTelemetry();
    mergeTelemetry(byAiFaction[result.aiFaction], result.telemetry);
    if (!byTheme[result.theme]) byTheme[result.theme] = emptyTelemetry();
    mergeTelemetry(byTheme[result.theme], result.telemetry);
    globalIdx++;
  }
}

const total = emptyTelemetry();
mergeTelemetry(total, byScale.skirmish);
mergeTelemetry(total, byScale.full);

const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(2);

function fmtSummary(label: string, t: Telemetry): string {
  const g = Math.max(1, t.games);
  return `${label.padEnd(22)} | G:${String(t.games).padStart(3)} | Player:${String(t.playerWins).padStart(2)} (${((t.playerWins / g) * 100).toFixed(0).padStart(3)}%) | AI:${String(t.aiWins).padStart(2)} (${((t.aiWins / g) * 100).toFixed(0).padStart(3)}%) | Draw:${String(t.draws).padStart(2)} | ObjEnd P:${(t.totalPlayerObjEnd / g).toFixed(2)} vs AI:${(t.totalAiObjEnd / g).toFixed(2)} | VP P:${(t.totalPlayerVp / g).toFixed(1)} vs AI:${(t.totalAiVp / g).toFixed(1)} | Kills% P:${(t.totalPlayerKillsPct / g).toFixed(0)}% vs AI:${(t.totalAiKillsPct / g).toFixed(0)}%`;
}

console.log(`=== OPR AI BENCHMARK: 100 GAMES (${elapsedSec}s) ===\n`);
console.log(fmtSummary('TOTAL (100 games)', total));
console.log(fmtSummary('SKIRMISH (50 GFF)', byScale.skirmish));
console.log(fmtSummary('FULL SCALE (50 GF)', byScale.full));

console.log('\n--- BY PLAYER TACTIC (20 games each: 10 GFF + 10 GF) ---');
for (const tac of TACTICS) {
  console.log(fmtSummary(tac, byTactic[tac]));
}

console.log('\n--- BY AI FACTION ---');
for (const [fac, t] of Object.entries(byAiFaction).sort((a, b) => b[1].aiWins / b[1].games - a[1].aiWins / a[1].games)) {
  console.log(fmtSummary(fac, t));
}

console.log('\n--- BY TERRAIN THEME ---');
for (const [th, t] of Object.entries(byTheme)) {
  console.log(fmtSummary(th, t));
}

console.log('\n--- AI BEHAVIOR & MISTAKE TELEMETRY (100 games) ---');
const totalAiActs = Object.values(total.aiActions).reduce((s, v) => s + v, 0);
console.log('AI Actions:', total.aiActions, `(total=${totalAiActs})`);
console.log('Avg Objectives held per round (R1->R4):');
console.log('  Player:', total.playerVpByRound.map((v) => (v / total.games).toFixed(2)).join(' -> '));
console.log('  AI:    ', total.aiVpByRound.map((v) => (v / total.games).toFixed(2)).join(' -> '));
console.log('AI Tactical Mistakes (total / per game):');
console.log(`  Left own sole objective:               ${total.aiLeftOwnObjective} (${(total.aiLeftOwnObjective / total.games).toFixed(2)}/game)`);
console.log(`  Missed R4 objective contest (in Rush): ${total.aiMissedR4ObjectiveContest} (${(total.aiMissedR4ObjectiveContest / total.games).toFixed(2)}/game)`);
console.log(`  Rushed while enemy in shooting range:  ${total.aiRushedWithTargetInRange} (${(total.aiRushedWithTargetInRange / total.games).toFixed(2)}/game)`);
console.log(`  Walked into Dangerous Terrain:         ${total.aiEnteredDangerous} (${(total.aiEnteredDangerous / total.games).toFixed(2)}/game)`);
console.log(`  Shot full-HP when wounded in range:    ${total.aiWastedFocusFire} (${(total.aiWastedFocusFire / total.games).toFixed(2)}/game)`);
console.log(`  Shot from open when Cover nearby:      ${total.aiShotFromOpenWhenCoverNearby} (${(total.aiShotFromOpenWhenCoverNearby / total.games).toFixed(2)}/game)`);

const outPath = 'C:/Users/michal.ciezkowski/.gemini/antigravity/brain/9ec365fa-43a0-45b6-bbdc-fde27aefacf2/scratch/ai-benchmark-report.json';
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify({ total, byScale, byTactic, byAiFaction, byTheme }, null, 2), 'utf8');
console.log(`\nSaved JSON telemetry to ${outPath}`);
