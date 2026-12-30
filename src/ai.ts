import {
  buildAttackPlan,
  estimateExpectedWounds,
  getUnitFearBonus,
  isAssaultWeapon,
  resolveAutoAttack,
  resolveMeleeCounterAttack,
  resolveMoraleTest,
} from './combat.ts';
import type { AttackResolution } from './combat.ts';
import {
  circleIntersectsTerrain,
  computePathDistance,
  distBaseToBase,
  distPoints,
  evaluateUnitLOS,
  findPathAvoidingBlocking,
  terrainHasTrait,
} from './geometry.ts';
import {
  disembarkUnitFromTransport,
  evictUnitFromBlocking,
  faceUnitToward,
  getEffectiveMaxMove,
  getUnitCentroid,
  moveUnitOrModel,
  pullBackAfterMelee,
  snapshotUnitStartPositions,
} from './engine.ts';
import { unitHasRule } from './parser.ts';
import type {
  AttackPlan,
  ObjectiveMarker,
  ParsedWeapon,
  TabletopState,
  TabletopUnit,
  UnitActionType,
  UnitLosResult,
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
  counterAttack?: {
    defenderId: string;
    woundsDealt: number;
  };
  needsManualRoll: boolean;
  summary: string;
  details?: string;
}

function pickBestAiUnit(state: TabletopState, rng: () => number): TabletopUnit | null {
  const ready = state.units.filter((u) => u.side === 'ai' && u.activity === 'ready');
  if (ready.length === 0) return null;
  const normal = ready.filter((u) => u.morale === 'normal');
  const pool = normal.length > 0 ? normal : ready;
  // Prefer units whose Transport is NOT still waiting to move (so Transport drives passengers forward first!)
  const notWaitingForTransport = pool.filter((u) => {
    if (!u.embarkedInId) return true;
    const carrier = state.units.find((t) => t.id === u.embarkedInId);
    return !carrier || carrier.activity !== 'ready';
  });
  const finalPool = notWaitingForTransport.length > 0 ? notWaitingForTransport : pool;
  const idx = Math.min(finalPool.length - 1, Math.floor(rng() * finalPool.length));
  return finalPool[idx];
}

/**
 * Scores a visible enemy target for a specific weapon according to OPR tactical priorities:
 * - AP(2+) / Deadly -> heavy armor (D2+/D3+) and high Tough(X)
 * - Blast(X) -> largest model count squads
 * - Enemies contesting/holding objectives (within 3") -> tactical bonus
 * - Clear LOS preferred over Cover
 * - Closer distance breaks ties
 */
export function scoreTargetForWeapon(
  target: TabletopUnit,
  weapon: ParsedWeapon,
  los: UnitLosResult,
  objectives: ObjectiveMarker[],
  attackerRole?: TabletopUnit['role'],
): number {
  const aliveCount = target.models.filter((m) => m.alive).length;
  if (aliveCount === 0) return -Infinity;

  let score = 100 - los.minDistance * 1.2;

  // Prefer clear LOS over Cover (+1 Def)
  if (!los.coverApplies) {
    score += 18;
  }

  // Anti-armor / Anti-monster weapons (AP 2+ or Deadly) prioritize Tough & high Defense
  if (weapon.ap >= 2 || weapon.deadly > 0) {
    if (target.tough >= 3) score += 25 + target.tough * 3;
    if (target.defense <= 3) score += 22;
    else if (target.defense === 4) score += 8;
  }

  // Role-based target preference:
  // - Heavy units hunt tough/armored enemy centerpieces
  // - Flankers prefer softer/backline targets & objective holders
  if (attackerRole === 'heavy' && (target.tough >= 3 || target.defense <= 3)) {
    score += 18;
  } else if (attackerRole === 'flanker' && target.defense >= 4) {
    score += 10;
  }

  // Blast weapons prioritize multi-model squads
  if (weapon.blast > 0) {
    score += Math.min(aliveCount, weapon.blast) * 14 + aliveCount * 2;
  }

  // Tactical bonus for enemies near an objective marker (<= 3.5")
  const nearObjective = target.models.some(
    (m) =>
      m.alive &&
      objectives.some((o) => distBaseToBase(m, { x: o.x, y: o.y, radius: 0.5 }) <= 3.5),
  );
  if (nearObjective) {
    score += attackerRole === 'flanker' ? 26 : 20;
  }

  return score;
}

export function pickBestRangedTarget(
  attacker: TabletopUnit,
  weapon: ParsedWeapon,
  enemies: TabletopUnit[],
  state: TabletopState,
): { enemy: TabletopUnit; los: UnitLosResult; score: number } | null {
  const candidates = enemies
    .filter((e) => e.activity !== 'destroyed')
    .map((enemy) => {
      const los = evaluateUnitLOS(attacker, enemy, state.terrains, weapon.range, state.units);
      const indirect = weapon.rules.some((r) => /\bIndirect\b/i.test(r));
      const inRange = indirect
        ? los.minDistance <= weapon.range + 0.05
        : los.shootersWithLos > 0;
      return {
        enemy,
        los,
        inRange,
        score: inRange
          ? scoreTargetForWeapon(enemy, weapon, los, state.objectives, attacker.role)
          : -Infinity,
      };
    })
    .filter((c) => c.inRange)
    .sort((a, b) => b.score - a.score);

  return candidates[0] ?? null;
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

function findFreeFormationCenter(
  desired: Vec2,
  unit: TabletopUnit,
  state: TabletopState,
): Vec2 {
  const alive = unit.models.filter((m) => m.alive);
  if (alive.length === 0) return desired;
  const radius = alive[0].radius;
  const formationRadius = Math.max(radius + 0.5, Math.sqrt(alive.length) * radius * 1.15);
  const otherUnits = state.units.filter((u) => u.id !== unit.id && u.activity !== 'destroyed');
  const blockers = state.terrains.filter((t) => terrainHasTrait(t, 'impassable'));

  const isSpotFree = (pt: Vec2): boolean => {
    if (
      pt.x < formationRadius ||
      pt.y < formationRadius ||
      pt.x > state.tableWidth - formationRadius ||
      pt.y > state.tableHeight - formationRadius
    ) {
      return false;
    }
    if (blockers.some((t) => circleIntersectsTerrain(pt, radius + 0.3, t))) {
      return false;
    }
    for (const ou of otherUnits) {
      for (const om of ou.models) {
        if (!om.alive) continue;
        if (Math.hypot(pt.x - om.x, pt.y - om.y) < formationRadius + om.radius + 0.4) {
          return false;
        }
      }
    }
    return true;
  };

  if (isSpotFree(desired)) return desired;

  for (let dist = 2.5; dist <= 12; dist += 2.0) {
    for (let a = 0; a < 12; a++) {
      const ang = (a * Math.PI * 2) / 12;
      const cand = { x: desired.x + Math.cos(ang) * dist, y: desired.y + Math.sin(ang) * dist };
      if (isSpotFree(cand)) return cand;
    }
  }
  return desired;
}

function moveFormationAlongPath(
  unit: TabletopUnit,
  path: Vec2[],
  state: TabletopState,
  isCharge = false,
): void {
  if (path.length < 2) return;
  const start = path[0];
  const rawEnd = path[path.length - 1];
  // On Charge, move directly into base-to-base contact without pushing away into a wide ring!
  const safeEnd = isCharge ? rawEnd : findFreeFormationCenter(rawEnd, unit, state);
  const dx = safeEnd.x - start.x;
  const dy = safeEnd.y - start.y;
  moveUnitOrModel(unit, null, dx, dy, state.terrains, state.tableWidth, state.tableHeight, undefined, state.units);
  evictUnitFromBlocking(unit, state.terrains, state.tableWidth, state.tableHeight, undefined, state.units);
}

/**
 * Fires ALL eligible ranged weapons of an AI unit (each choosing its optimal target).
 */
function formatAiRollDetail(weaponName: string, res: AttackResolution): string {
  const parts: string[] = [];
  if (res.hitRolls && res.hitRolls.length > 0) {
    parts.push(`Trafienia: [${res.hitRolls.join(', ')}]`);
  }
  if (res.saveRolls && res.saveRolls.length > 0) {
    parts.push(`Obrony: [${res.saveRolls.join(', ')}]`);
  }
  if (res.regenRolls && res.regenRolls.length > 0) {
    parts.push(`Regen: [${res.regenRolls.join(', ')}]`);
  }
  return parts.length > 0 ? `${weaponName} — ${parts.join(' | ')}` : '';
}

function fireAllRangedWeapons(
  unit: TabletopUnit,
  enemies: TabletopUnit[],
  state: TabletopState,
  actionLabel: string,
  path: Vec2[],
  rng: () => number,
): AiTurnResult | null {
  const usedLimited = unit.usedLimitedWeaponIds ?? [];
  const rangedWeapons = unit.weapons.filter((w) => w.range > 0 && !usedLimited.includes(w.id));
  if (rangedWeapons.length === 0) return null;

  const usablePairs: Array<{ weapon: ParsedWeapon; target: TabletopUnit; plan: AttackPlan }> = [];
  for (const weapon of rangedWeapons) {
    const best = pickBestRangedTarget(unit, weapon, enemies, state);
    if (!best) continue;
    const plan = buildAttackPlan(unit, best.enemy, weapon, state.terrains);
    if (plan.totalAttacks > 0) {
      usablePairs.push({ weapon, target: best.enemy, plan });
    }
  }

  if (usablePairs.length === 0) return null;

  // Manual dice mode: prepare first weapon & leave unit active so user enters rolls for each weapon
  if (state.rollMode === 'manual') {
    const first = usablePairs[0];
    state.targetUnitId = first.target.id;
    state.selectedWeaponId = first.weapon.id;
    return {
      unitId: unit.id,
      unitName: unit.name,
      action: actionLabel === 'Hold' ? 'hold' : 'advance',
      movedPath: path,
      targetId: first.target.id,
      targetName: first.target.name,
      weaponId: first.weapon.id,
      attackPlan: first.plan,
      autoResolution: null,
      needsManualRoll: true,
      summary: `${unit.name} (${actionLabel}) ma ${usablePairs.length} broń/bronie w zasięgu — wpisz wyniki fizycznych kości w panelu walki.`,
    };
  }

  const summaries: string[] = [];
  const rollDetails: string[] = [];
  let lastTarget = usablePairs[0].target;
  let lastWeapon = usablePairs[0].weapon;
  let lastPlan = usablePairs[0].plan;
  let lastRes: AttackResolution | null = null;

  for (const { weapon, target } of usablePairs) {
    const actualTarget =
      target.activity === 'destroyed'
        ? pickBestRangedTarget(unit, weapon, enemies, state)?.enemy ?? null
        : target;
    if (!actualTarget) continue;
    faceUnitToward(unit, actualTarget);
    const plan = buildAttackPlan(unit, actualTarget, weapon, state.terrains, state.units);
    const res = resolveAutoAttack(plan, actualTarget, rng);
    unit.usedWeaponIds.push(weapon.id);
    if (plan.limited) {
      unit.usedLimitedWeaponIds = [...(unit.usedLimitedWeaponIds ?? []), weapon.id];
    }
    unit.attackKindUsed = 'ranged';
    let moraleSuffix = '';
    if (res.moraleTestNeeded && actualTarget.activity !== 'destroyed') {
      const mRes = resolveMoraleTest(actualTarget, 'shooting', rng);
      moraleSuffix = ` ${mRes.summary}`;
    }
    summaries.push(`→ ${actualTarget.name}: ${res.summary}${moraleSuffix}`);
    const detailLine = formatAiRollDetail(weapon.name, res);
    if (detailLine) rollDetails.push(detailLine);
    lastTarget = actualTarget;
    lastWeapon = weapon;
    lastPlan = plan;
    lastRes = res;
  }

  unit.hasAttacked = true;
  unit.activity = 'activated';
  state.targetUnitId = lastTarget.id;
  state.selectedWeaponId = lastWeapon.id;

  return {
    unitId: unit.id,
    unitName: unit.name,
    action: actionLabel === 'Hold' ? 'hold' : 'advance',
    movedPath: path,
    targetId: lastTarget.id,
    targetName: lastTarget.name,
    weaponId: lastWeapon.id,
    attackPlan: lastPlan,
    autoResolution: lastRes,
    needsManualRoll: false,
    summary: `${unit.name} (${actionLabel}) strzela: ${summaries.join(' | ')}`,
    details: rollDetails.join(' ; '),
  };
}

/**
 * Executes one autonomous AI unit activation on the 2D tabletop.
 */
export function runAiActivation(
  state: TabletopState,
  rng: () => number = Math.random,
): AiTurnResult | null {
  const unit = pickBestAiUnit(state, rng);
  if (!unit) return null;

  snapshotUnitStartPositions(unit);
  unit.usedWeaponIds = [];
  unit.attackKindUsed = null;
  unit.activity = 'active';
  state.selectedUnitId = unit.id;
  state.targetUnitId = null;
  state.selectedWeaponId = unit.weapons[0]?.id ?? null;

  const enemies = state.units.filter(
    (u) => u.side === 'player' && u.activity !== 'destroyed' && !u.embarkedInId,
  );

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

  // If AI unit is embarked inside a Transport -> disembark within 6" and act normally!
  if (unit.embarkedInId) {
    const carrier = state.units.find((t) => t.id === unit.embarkedInId);
    if (carrier) {
      disembarkUnitFromTransport(
        unit,
        carrier,
        state.terrains,
        state.tableWidth,
        state.tableHeight,
        state.units,
        false,
      );
    } else {
      unit.embarkedInId = null;
    }
  }

  const centroid = getUnitCentroid(unit);
  const leadRadius = unit.models.find((m) => m.alive)?.radius ?? 0.63;
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const advanceMax = getEffectiveMaxMove(unit, 'advance', state.terrains);
  const rushMax = getEffectiveMaxMove(unit, 'rush', state.terrains);

  const usedLimited = unit.usedLimitedWeaponIds ?? [];
  const rangedWeapons = unit.weapons.filter((w) => w.range > 0 && !usedLimited.includes(w.id));
  const meleeWeapons = unit.weapons.filter((w) => w.range === 0 && !usedLimited.includes(w.id));
  const assaultWeapons = rangedWeapons.filter((w) => isAssaultWeapon(w));
  const nearest = findNearestEnemy(unit, enemies);

  // Helper: estimate total expected ranged wounds from current position
  const estimateCurrentRangedDamage = (): number => {
    let total = 0;
    for (const w of rangedWeapons) {
      const best = pickBestRangedTarget(unit, w, enemies, state);
      if (!best) continue;
      const plan = buildAttackPlan(unit, best.enemy, w, state.terrains);
      total += estimateExpectedWounds(plan, best.enemy);
    }
    return total;
  };

  // Helper: check if advancing toward nearest enemy brings additional shorter-range weapons into range
  const needsAdvanceToMaximizeShooting = (): boolean => {
    if (!nearest || rangedWeapons.length === 0) return false;
    return rangedWeapons.some(
      (w) => nearest.distance > w.range + 0.05 && nearest.distance <= w.range + advanceMax + 0.2,
    );
  };

  // Helper: estimate total expected melee (+ Assault + Impact) wounds if charging nearest enemy
  const estimateChargeDamage = (targetEnemy: TabletopUnit): number => {
    let total = 0;
    const chargeWeapons = [...meleeWeapons, ...assaultWeapons];
    const aliveCount = unit.models.filter((m) => m.alive).length;
    for (const w of chargeWeapons) {
      const approxPlan: AttackPlan = {
        ...buildAttackPlan(unit, targetEnemy, w, state.terrains),
        totalAttacks: Math.min(aliveCount, w.count) * w.attacks,
      };
      total += estimateExpectedWounds(approxPlan, targetEnemy);
    }
    // Add expected Impact(X) / Heavy Impact(X) damage when charging (2+ to hit)
    if (!unit.fatigued) {
      let imp = 0;
      let heavyImp = false;
      for (const r of unit.rules) {
        const hm = r.match(/\bHeavy Impact\((\d+)\)/i);
        if (hm) {
          imp = Math.max(imp, parseInt(hm[1], 10));
          heavyImp = true;
        } else {
          const m = r.match(/\bImpact\((\d+)\)/i);
          if (m) imp = Math.max(imp, parseInt(m[1], 10));
        }
      }
      if (imp > 0) {
        const defT = Math.max(2, Math.min(6, targetEnemy.defense + (heavyImp ? 1 : 0)));
        const failProb = (defT - 1) / 6;
        total += imp * aliveCount * (5 / 6) * failProb;
      }
    }
    return total;
  };

  // Helper: check if most living models of this unit are currently standing in Cover (or Trench)
  const isUnitInCover = (): boolean => {
    const alive = unit.models.filter((m) => m.alive);
    if (alive.length === 0) return false;
    const coverTerrains = state.terrains.filter(
      (t) => terrainHasTrait(t, 'cover') || terrainHasTrait(t, 'cover_inside'),
    );
    const inCov = alive.filter((m) =>
      coverTerrains.some((ter) => circleIntersectsTerrain({ x: m.x, y: m.y }, m.radius * 0.5, ter)),
    ).length;
    return inCov > alive.length / 2;
  };

  // Helper: find a reachable safe Cover/Trench spot within maxDist that advances toward `towardPoint`
  const findNearbyCoverPoint = (
    origin: Vec2,
    towardPoint: Vec2 | null,
    maxDist: number,
  ): { pt: Vec2; label: string } | null => {
    const safeCoverTerrains = state.terrains.filter(
      (t) =>
        (terrainHasTrait(t, 'cover') || terrainHasTrait(t, 'cover_inside')) &&
        !terrainHasTrait(t, 'impassable') &&
        !terrainHasTrait(t, 'dangerous'),
    );
    if (safeCoverTerrains.length === 0) return null;

    const baseGoalDist = towardPoint ? distPoints(origin, towardPoint) : Infinity;
    let best: { pt: Vec2; label: string; score: number } | null = null;

    for (const ter of safeCoverTerrains) {
      // Sample terrain center + point slightly pulled toward origin (helpful for long trenches)
      const dx = origin.x - ter.x;
      const dy = origin.y - ter.y;
      const d = Math.hypot(dx, dy);
      const pull = d > 1 ? Math.min(Math.max(ter.w, ter.h) * 0.25, d * 0.4) : 0;
      const rawCandidates: Vec2[] = [
        { x: ter.x, y: ter.y },
        ...(pull > 0.5 ? [{ x: ter.x + (dx / d) * pull, y: ter.y + (dy / d) * pull }] : []),
      ];
      for (const raw of rawCandidates) {
        if (!circleIntersectsTerrain(raw, leadRadius * 0.5, ter)) continue;
        const freePt = findFreeFormationCenter(raw, unit, state);
        if (!circleIntersectsTerrain(freePt, leadRadius * 0.65, ter)) continue;
        const moveDist = computePathDistance(
          origin,
          freePt,
          leadRadius,
          state.terrains,
          state.tableWidth,
          state.tableHeight,
          isFlying,
        );
        if (moveDist < 0.8 || moveDist > maxDist + 0.15) continue;
        const distToGoal = towardPoint ? distPoints(freePt, towardPoint) : 0;
        // Prefer cover that moves us closer to (or doesn't retreat far from) our strategic goal
        if (towardPoint && distToGoal > baseGoalDist + 3.0) continue;
        const score = 100 - distToGoal * 1.4 - moveDist * 0.4;
        if (!best || score > best.score) {
          best = { pt: freePt, label: `osłona: ${ter.name}`, score };
        }
      }
    }
    return best ? { pt: best.pt, label: best.label } : null;
  };

  // Helper: check if unit is already holding an AI-owned objective (within 3")
  const isHoldingObjective = (): boolean =>
    state.objectives.some(
      (o) =>
        o.owner === 'ai' &&
        unit.models.some(
          (m) => m.alive && distBaseToBase(m, { x: o.x, y: o.y, radius: 0.5 }) <= 3.05,
        ),
    );

  // Helper: check if unit is close to any objective (<= 6.5")
  const isNearAnyObjective = (): boolean =>
    state.objectives.some((o) => distPoints(centroid, o) <= 6.5);

  // Choose strategic destination based on tactical role:
  // 1) Prefer uncaptured objectives WITHOUT another AI unit already on them (anti-traffic-jam)
  // 2) Role lane preference:
  //    - flanker -> side lanes (Left / Right flanks: lane 0 or 2)
  //    - heavy   -> center lane (lane 1) to anchor the main push
  //    - fire_support / objective -> own lane first
  // 3) Sort by real A* path distance around Blocking walls (not straight-line ruler distance!)
  const openObjectives = state.objectives.filter((o) => o.owner !== 'ai');
  const otherAiUnits = state.units.filter(
    (u) => u.side === 'ai' && u.id !== unit.id && u.activity !== 'destroyed',
  );
  const isObjOccupiedByOtherAi = (o: ObjectiveMarker): boolean =>
    otherAiUnits.some((ou) =>
      ou.models.some(
        (m) => m.alive && distBaseToBase(m, { x: o.x, y: o.y, radius: 0.5 }) <= 4.0,
      ),
    );

  const getLane = (pt: Vec2): number => {
    const isHoriz = state.deploymentLayout === 'left_right';
    const coord = isHoriz ? pt.y : pt.x;
    const span = isHoriz ? state.tableHeight : state.tableWidth;
    if (coord < span / 3) return 0;
    if (coord > (span * 2) / 3) return 2;
    return 1;
  };

  const myLane = getLane(centroid);
  const unoccupiedOpenObjectives = openObjectives.filter((o) => !isObjOccupiedByOtherAi(o));
  const basePool =
    unoccupiedOpenObjectives.length > 0 ? unoccupiedOpenObjectives : openObjectives;

  let rolePreferredObjectives: ObjectiveMarker[] = [];
  if (unit.role === 'flanker') {
    rolePreferredObjectives = basePool.filter((o) => getLane(o) === 0 || getLane(o) === 2);
  } else if (unit.role === 'heavy') {
    rolePreferredObjectives = basePool.filter((o) => getLane(o) === 1);
  } else {
    rolePreferredObjectives = basePool.filter((o) => getLane(o) === myLane);
  }
  const candidateObjectives =
    rolePreferredObjectives.length > 0 ? rolePreferredObjectives : basePool;

  let goalPoint: Vec2 | null = null;
  let goalLabel = '';

  if (candidateObjectives.length > 0) {
    const sortedObj = [...candidateObjectives].sort(
      (a, b) =>
        computePathDistance(
          centroid,
          a,
          leadRadius,
          state.terrains,
          state.tableWidth,
          state.tableHeight,
          isFlying,
        ) -
        computePathDistance(
          centroid,
          b,
          leadRadius,
          state.terrains,
          state.tableWidth,
          state.tableHeight,
          isFlying,
        ),
    );
    goalPoint = findFreeFormationCenter({ x: sortedObj[0].x, y: sortedObj[0].y }, unit, state);
    goalLabel = `znacznik #${sortedObj[0].id}`;
  } else if (nearest) {
    goalPoint = findFreeFormationCenter(getUnitCentroid(nearest.enemy), unit, state);
    goalLabel = nearest.enemy.name;
  }

  // 1) CHARGE decision:
  //    Verify REAL A* path distance around Blocking walls (never charge through a wall out of reach!)
  const enemyCenterForCharge = nearest ? getUnitCentroid(nearest.enemy) : null;
  const enemyLeadRadius = nearest?.enemy.models.find((m) => m.alive)?.radius ?? 0.63;
  const realChargeDist =
    nearest && enemyCenterForCharge
      ? Math.max(
          0,
          computePathDistance(
            centroid,
            enemyCenterForCharge,
            leadRadius,
            state.terrains,
            state.tableWidth,
            state.tableHeight,
            isFlying,
          ) -
            leadRadius -
            enemyLeadRadius,
        )
      : Infinity;

  // 0) FINAL ROUND (Round 4 / maxRounds) — Co-Op AI objective priority:
  //    Hold any objective already controlled, or push hard (Advance+Shoot or Rush) onto an uncaptured objective!
  const isFinalRound = state.round >= state.maxRounds;
  if (isFinalRound) {
    if (isHoldingObjective()) {
      if (rangedWeapons.length > 0 && enemies.length > 0) {
        const holdRes = fireAllRangedWeapons(unit, enemies, state, 'Hold (utrzymanie znacznika R4)', [centroid], rng);
        if (holdRes) {
          unit.currentAction = 'hold';
          return holdRes;
        }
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
        summary: `${unit.name} utrzymuje znacznik w finałowej rundzie (Hold).`,
      };
    }

    if (openObjectives.length > 0 && goalPoint) {
      const distToGoal = distPoints(centroid, goalPoint);
      if (distToGoal <= rushMax + 2.8) {
        // Can reach within 3" of an uncaptured objective this round!
        if (distToGoal <= advanceMax + 2.8) {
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
          if (rangedWeapons.length > 0 && enemies.length > 0) {
            const advRes = fireAllRangedWeapons(
              unit,
              enemies,
              state,
              `Advance (R4 → ${goalLabel})`,
              advPath,
              rng,
            );
            if (advRes) {
              unit.currentAction = 'advance';
              return advRes;
            }
          }
          unit.currentAction = 'advance';
          unit.activity = 'activated';
          return {
            unitId: unit.id,
            unitName: unit.name,
            action: 'advance',
            movedPath: advPath,
            targetId: null,
            targetName: null,
            weaponId: null,
            attackPlan: null,
            autoResolution: null,
            needsManualRoll: false,
            summary: `${unit.name} wchodzi na ${goalLabel} w finałowej rundzie (Advance).`,
          };
        }

        // Needs Rush to reach the objective in Round 4
        const rushPath = findPathAvoidingBlocking(
          centroid,
          goalPoint,
          rushMax,
          leadRadius,
          state.terrains,
          state.tableWidth,
          state.tableHeight,
          isFlying,
        );
        moveFormationAlongPath(unit, rushPath, state);
        unit.currentAction = 'rush';
        unit.activity = 'activated';
        return {
          unitId: unit.id,
          unitName: unit.name,
          action: 'rush',
          movedPath: rushPath,
          targetId: null,
          targetName: null,
          weaponId: null,
          attackPlan: null,
          autoResolution: null,
          needsManualRoll: false,
          summary: `${unit.name} biegnie (Rush ${rushMax}") po ${goalLabel} w finałowej rundzie!`,
        };
      }
    }
  }

  if (meleeWeapons.length > 0 && nearest && realChargeDist <= rushMax + 0.25) {
    const chargeDmg = estimateChargeDamage(nearest.enemy);
    const rangedDmg = estimateCurrentRangedDamage();
    const shouldCharge =
      assaultWeapons.length > 0 || rangedWeapons.length === 0 || chargeDmg >= rangedDmg;

    if (shouldCharge) {
      const enemyCenter = getUnitCentroid(nearest.enemy);
      const angle = Math.atan2(enemyCenter.y - centroid.y, enemyCenter.x - centroid.x);
      const stopDist = Math.max(0.2, distPoints(centroid, enemyCenter) - (leadRadius + enemyLeadRadius + 0.08));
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
      // Verify the path actually reaches melee contact (e.g. a huge vehicle might not fit around a tight Space Hulk corner!)
      const finalPt = path[path.length - 1] ?? centroid;
      const reachedBaseGap = Math.max(
        0,
        distPoints(finalPt, enemyCenter) - (leadRadius + enemyLeadRadius),
      );
      if (reachedBaseGap <= 0.95) {
        moveFormationAlongPath(unit, path, state, true);
        faceUnitToward(unit, nearest.enemy);
        let postMoveGap = Infinity;
        for (const am of unit.models) {
          if (!am.alive) continue;
          for (const em of nearest.enemy.models) {
            if (!em.alive) continue;
            const d = distBaseToBase(am, em);
            if (d < postMoveGap) postMoveGap = d;
          }
        }
        if (postMoveGap > 1.25) {
          // Physically couldn't fit into melee contact after collision resolution -> treat as Rush move without illegal melee attack!
          unit.currentAction = 'rush';
          unit.activity = 'activated';
          return {
            unitId: unit.id,
            unitName: unit.name,
            action: 'rush',
            movedPath: path,
            targetId: null,
            targetName: null,
            weaponId: null,
            attackPlan: null,
            autoResolution: null,
            needsManualRoll: false,
            summary: `${unit.name} podjeżdża (Rush) w stronę ${nearest.enemy.name}, ale nie mieści się w kontakcie wręcz.`,
          };
        }
        unit.currentAction = 'charge';

      // On Charge: use ALL Assault ranged weapons AND all melee weapons!
      const chargeWeapons = [...assaultWeapons, ...meleeWeapons];
      state.targetUnitId = nearest.enemy.id;
      state.selectedWeaponId = chargeWeapons[0].id;

      if (state.rollMode === 'manual') {
        const firstPlan = buildAttackPlan(unit, nearest.enemy, chargeWeapons[0], state.terrains);
        return {
          unitId: unit.id,
          unitName: unit.name,
          action: 'charge',
          movedPath: path,
          targetId: nearest.enemy.id,
          targetName: nearest.enemy.name,
          weaponId: chargeWeapons[0].id,
          attackPlan: firstPlan,
          autoResolution: null,
          needsManualRoll: true,
          summary: `${unit.name} szarżuje (Charge${assaultWeapons.length > 0 ? ' + Assault' : ''}) na ${nearest.enemy.name} — wpisz wynik rzutu kośćmi w panelu walki.`,
        };
      }

      const chargeSummaries: string[] = [];
      const rollDetails: string[] = [];
      let lastPlan: AttackPlan | null = null;
      let lastRes: AttackResolution | null = null;
      let attackerWoundsDealt = 0;

      for (const cw of chargeWeapons) {
        if (nearest.enemy.activity === 'destroyed') break;
        const plan = buildAttackPlan(unit, nearest.enemy, cw, state.terrains, state.units);
        if (plan.totalAttacks === 0 && plan.impact === 0) continue;
        const res = resolveAutoAttack(plan, nearest.enemy, rng);
        attackerWoundsDealt += res.woundsAfterRegen * Math.max(1, plan.deadly || 1);
        unit.usedWeaponIds.push(cw.id);
        if (plan.limited) {
          unit.usedLimitedWeaponIds = [...(unit.usedLimitedWeaponIds ?? []), cw.id];
        }
        unit.attackKindUsed = 'melee';
        chargeSummaries.push(res.summary);
        const detailLine = formatAiRollDetail(cw.name, res);
        if (detailLine) rollDetails.push(detailLine);
        lastPlan = plan;
        lastRes = res;
      }

      // Charging in melee causes Fatigued until end of round
      unit.fatigued = true;
      unit.hasAttacked = true;
      unit.activity = 'activated';

      // Defender strikes back in melee if alive and has melee weapons!
      const counter = resolveMeleeCounterAttack(nearest.enemy, unit, state.terrains, rng);
      const defenderWoundsDealt = counter?.woundsDealt ?? 0;
      const counterText = counter
        ? ` | ⚔️ Kontratak ${nearest.enemy.name}: ${counter.summaries.join(' ; ')}`
        : '';
      if (counter && counter.details.length > 0) {
        rollDetails.push(`Kontratak: ${counter.details.join(' ; ')}`);
      }

      // Automatic Melee Morale Test for the loser (who took more wounds, including Fear(X))
      let moraleText = '';
      const attackerScore = attackerWoundsDealt + getUnitFearBonus(unit);
      const defenderScore = defenderWoundsDealt + getUnitFearBonus(nearest.enemy);
      if (attackerScore > defenderScore && nearest.enemy.activity !== 'destroyed') {
        const mRes = resolveMoraleTest(nearest.enemy, 'melee', rng);
        moraleText = ` | ${mRes.summary}`;
      } else if (defenderScore > attackerScore && unit.activity !== 'destroyed') {
        const mRes = resolveMoraleTest(unit, 'melee', rng);
        moraleText = ` | ${mRes.summary}`;
      }

      // OPR v3.6 rule:
      // - If enemy was destroyed/routed in melee, winner Consolidates up to 3" toward next objective/enemy!
      // - If both survive melee, charger pulls back 1".
      let consolidateText = '';
      if (nearest.enemy.activity === 'destroyed' && unit.activity !== 'destroyed') {
        const curPos = getUnitCentroid(unit);
        const remainingEnemies = state.units.filter(
          (u) => u.side === 'player' && u.activity !== 'destroyed' && !u.embarkedInId,
        );
        const nextObj = openObjectives
          .slice()
          .sort((a, b) => distPoints(curPos, a) - distPoints(curPos, b))[0];
        const nextEnemy = remainingEnemies
          .map((e) => ({ e, c: getUnitCentroid(e) }))
          .sort((a, b) => distPoints(curPos, a.c) - distPoints(curPos, b.c))[0];
        const consTarget = nextObj
          ? { pt: { x: nextObj.x, y: nextObj.y }, label: `znacznik #${nextObj.id}` }
          : nextEnemy
            ? { pt: nextEnemy.c, label: nextEnemy.e.name }
            : null;
        if (consTarget) {
          const consPath = findPathAvoidingBlocking(
            curPos,
            consTarget.pt,
            3,
            leadRadius,
            state.terrains,
            state.tableWidth,
            state.tableHeight,
            isFlying,
          );
          if (consPath.length >= 2) {
            moveFormationAlongPath(unit, consPath, state);
            consolidateText = ` | 🏃 Konsolidacja (3") → ${consTarget.label}`;
          }
        }
      } else {
        pullBackAfterMelee(unit, nearest.enemy, state.terrains, state.tableWidth, state.tableHeight, state.units);
      }

      return {
        unitId: unit.id,
        unitName: unit.name,
        action: 'charge',
        movedPath: path,
        targetId: nearest.enemy.id,
        targetName: nearest.enemy.name,
        weaponId: chargeWeapons[0].id,
        attackPlan: lastPlan,
        autoResolution: lastRes,
        counterAttack: counter
          ? {
              defenderId: nearest.enemy.id,
              woundsDealt: defenderWoundsDealt,
            }
          : undefined,
        needsManualRoll: false,
        summary: `${unit.name} szarżuje (Charge${assaultWeapons.length > 0 ? ' + Assault' : ''}) na ${nearest.enemy.name}: ${chargeSummaries.join(' | ')}${counterText}${moraleText}${consolidateText}`,
        details: rollDetails.join(' ; '),
      };
      }
    }
  }

  // 2) HOLD & SHOOT (Fire Support only):
  //    Hold only when already in Cover AND near/holding an objective (or no open objectives remain)
  //    AND advancing wouldn't unlock shorter-range weapons.
  //    Otherwise in Rounds 1-3, Fire Support still advances up to 6" (seeking Cover!) to keep pressure & firing!
  const shouldHoldPosition =
    unit.role === 'fire_support' &&
    isUnitInCover() &&
    (isHoldingObjective() || isNearAnyObjective() || openObjectives.length === 0);

  if (
    rangedWeapons.length > 0 &&
    shouldHoldPosition &&
    enemies.length > 0 &&
    !needsAdvanceToMaximizeShooting()
  ) {
    const holdRes = fireAllRangedWeapons(unit, enemies, state, 'Hold (osłona)', [centroid], rng);
    if (holdRes) {
      unit.currentAction = 'hold';
      return holdRes;
    }
  }

  // 3) Role-aware Advance (up to 6"/advanceMax):
  //    - fire_support & flanker actively step into nearby Cover/Trench along the way (in R1-R3)
  //    - units with mixed weapon ranges advance toward enemy to bring shorter-range weapons into range
  const wantsCoverMove =
    !isFinalRound &&
    !isUnitInCover() &&
    (unit.role === 'fire_support' || unit.role === 'flanker');
  const coverSpot = wantsCoverMove
    ? findNearbyCoverPoint(centroid, goalPoint ?? (nearest ? getUnitCentroid(nearest.enemy) : null), Math.min(6, advanceMax))
    : null;

  const advanceCap = unit.role === 'fire_support' && !isFinalRound ? Math.min(6, advanceMax) : advanceMax;
  const advanceGoal =
    needsAdvanceToMaximizeShooting() && nearest
      ? { pt: getUnitCentroid(nearest.enemy), label: `${nearest.enemy.name} (zasięg broni)` }
      : coverSpot
        ? { pt: coverSpot.pt, label: coverSpot.label }
        : goalPoint
          ? { pt: goalPoint, label: goalLabel }
          : null;

  if (advanceGoal) {
    const advPath = findPathAvoidingBlocking(
      centroid,
      advanceGoal.pt,
      advanceCap,
      leadRadius,
      state.terrains,
      state.tableWidth,
      state.tableHeight,
      isFlying,
    );
    moveFormationAlongPath(unit, advPath, state);

    if (rangedWeapons.length > 0 && enemies.length > 0) {
      const advRes = fireAllRangedWeapons(
        unit,
        enemies,
        state,
        `Advance → ${advanceGoal.label}`,
        advPath,
        rng,
      );
      if (advRes) {
        unit.currentAction = 'advance';
        return advRes;
      }
    }

    // Fire Support in Rounds 1-3 that stepped into Cover keeps its 6" tactical move rather than rushing out of cover,
    // unless it didn't find Cover and has no target at all.
    if (unit.role === 'fire_support' && !isFinalRound && coverSpot) {
      unit.currentAction = 'advance';
      unit.activity = 'activated';
      return {
        unitId: unit.id,
        unitName: unit.name,
        action: 'advance',
        movedPath: advPath,
        targetId: null,
        targetName: null,
        weaponId: null,
        attackPlan: null,
        autoResolution: null,
        needsManualRoll: false,
        summary: `${unit.name} zajmuje pozycję w osłonie (${coverSpot.label}, Advance).`,
      };
    }

    // No target in range after Advance -> upgrade to Rush
    const extraMove = Math.max(0, rushMax - advanceMax);
    const currentCenter = getUnitCentroid(unit);
    let fullPath = advPath;
    if (extraMove > 0.2 && distPoints(currentCenter, advanceGoal.pt) > 1.5) {
      const rushPart = findPathAvoidingBlocking(
        currentCenter,
        advanceGoal.pt,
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
      summary: `${unit.name} wykonuje Rush (${rushMax}") w stronę: ${advanceGoal.label}.`,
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
