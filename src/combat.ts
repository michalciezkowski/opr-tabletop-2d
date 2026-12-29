import { distBaseToBase, evaluateUnitLOS } from './geometry.ts';
import { getEffectiveMaxMove, getUnitMaxMovedDistance } from './engine.ts';
import { unitHasRule } from './parser.ts';
import type { AttackPlan, ParsedWeapon, TabletopUnit, TerrainPiece } from './types.ts';

export interface AttackResolution {
  hits: number;
  woundsAfterSaves: number;
  woundsAfterRegen: number;
  modelsKilled: number;
  moraleTestNeeded: boolean;
  hitRolls?: number[];
  saveRolls?: number[];
  regenRolls?: number[];
  summary: string;
}

export function rollD6(count: number, rng: () => number = Math.random): number[] {
  const rolls: number[] = [];
  for (let i = 0; i < count; i++) {
    rolls.push(1 + Math.floor(rng() * 6));
  }
  return rolls;
}

function clampTarget(n: number): number {
  return Math.max(2, Math.min(6, n));
}

export function getSortedUnitWeapons(unit: TabletopUnit): ParsedWeapon[] {
  return [...unit.weapons].sort((a, b) => {
    if (b.range !== a.range) return b.range - a.range;
    const totalA = getEffectiveWeaponCount(unit, a) * a.attacks;
    const totalB = getEffectiveWeaponCount(unit, b) * b.attacks;
    if (totalB !== totalA) return totalB - totalA;
    return b.attacks - a.attacks;
  });
}

/**
 * Builds an OPR v3.6.1 attack plan between attacker & target for a chosen weapon.
 */
export function buildAttackPlan(
  attacker: TabletopUnit,
  target: TabletopUnit,
  weapon: ParsedWeapon,
  terrains: TerrainPiece[],
  allUnits?: TabletopUnit[],
  isCounterAttack = false,
): AttackPlan {
  const isMelee = weapon.range === 0;
  const aliveAttackers = attacker.models.filter((m) => m.alive);
  const aliveTargets = target.models.filter((m) => m.alive);
  const notes: string[] = [];

  let eligibleShooters = 0;
  let coverBonus = false;
  let minDistance = Infinity;

  if (isMelee) {
    // OPR v3.6: all models within 3" of an enemy model can strike in melee
    for (const m of aliveAttackers) {
      let best = Infinity;
      for (const t of aliveTargets) {
        const d = distBaseToBase(m, t);
        if (d < best) best = d;
      }
      if (best < minDistance) minDistance = best;
      if (best <= 3.05) eligibleShooters++;
    }
    if (eligibleShooters === 0 && aliveAttackers.length > 0 && minDistance <= 3.6) {
      eligibleShooters = Math.min(aliveAttackers.length, weapon.count);
    }
  } else {
    const indirect = weapon.rules.some((r) => /\bIndirect\b/i.test(r));
    const los = evaluateUnitLOS(attacker, target, terrains, weapon.range, allUnits);
    minDistance = los.minDistance;
    if (indirect) {
      eligibleShooters = aliveAttackers.filter((m) =>
        aliveTargets.some((t) => distBaseToBase(m, t) <= weapon.range + 0.05),
      ).length;
      notes.push('Indirect (ignoruje blokadę LOS)');
    } else {
      eligibleShooters = los.shootersWithLos;
    }
    const ignoresCover =
      weapon.rules.some((r) => /\bIgnores Cover\b/i.test(r)) || weapon.blast > 0;
    coverBonus = los.coverApplies && !ignoresCover;
    if (los.coverApplies && weapon.blast > 0) {
      notes.push(`Blast(${weapon.blast}) ignoruje Cover`);
    } else if (los.coverApplies && ignoresCover) {
      notes.push('Ignores Cover');
    } else if (coverBonus) {
      notes.push('Cover (+1 Defense)');
    }
  }

  // Cap shooters to how many living models still carry this weapon (special weapons kept last)
  const remainingWeaponCopies = getEffectiveWeaponCount(attacker, weapon);
  const effectiveWeaponCarriers = Math.min(eligibleShooters, remainingWeaponCopies);
  const totalAttacks = effectiveWeaponCarriers * weapon.attacks;

  // Check if target is the closest living enemy (for Ferocious / Warbound / Infected)
  let isClosestEnemy = true;
  if (allUnits && allUnits.length > 0) {
    const enemies = allUnits.filter(
      (u) => u.side !== attacker.side && u.activity !== 'destroyed',
    );
    const aliveAtt = attacker.models.filter((m) => m.alive);
    const unitDist = (other: TabletopUnit): number => {
      let best = Infinity;
      for (const a of aliveAtt) {
        for (const b of other.models) {
          if (!b.alive) continue;
          const d = distBaseToBase(a, b);
          if (d < best) best = d;
        }
      }
      return best;
    };
    const targetDist = unitDist(target);
    isClosestEnemy = enemies.every((e) => e.id === target.id || unitDist(e) >= targetDist - 0.1);
  }

  const hasEnhancedExtraHitArmy = unitHasRule(
    attacker,
    /\bEnhanced (Ferocious|Devout|Brutal)\b/i,
  );
  const hasExtraHitArmy =
    hasEnhancedExtraHitArmy ||
    (isClosestEnemy && unitHasRule(attacker, /\b(Ferocious|Devout|Brutal)\b/i));
  const extraHitArmyName = unitHasRule(attacker, /\bDevout\b/i)
    ? hasEnhancedExtraHitArmy
      ? 'Enhanced Devout'
      : 'Devout'
    : unitHasRule(attacker, /\bBrutal\b/i)
      ? hasEnhancedExtraHitArmy
        ? 'Enhanced Brutal'
        : 'Brutal'
      : hasEnhancedExtraHitArmy
        ? 'Enhanced Ferocious'
        : 'Ferocious';
  const hasEnhancedShredArmy = unitHasRule(attacker, /\bEnhanced (Warbound|Infected)\b/i);
  const hasShredArmy =
    hasEnhancedShredArmy ||
    (isClosestEnemy && unitHasRule(attacker, /\b(Warbound|Infected)\b/i));

  const reliable = weapon.rules.some((r) => /\bReliable\b/i.test(r));
  const unstoppable = weapon.rules.some((r) => /\bUnstoppable\b/i.test(r));
  const rending = weapon.rules.some((r) => /\bRending\b/i.test(r));
  const poison = weapon.rules.some((r) => /\b(Poison|Bane)\b/i.test(r));
  const shred = weapon.rules.some((r) => /\bShred\b/i.test(r)) || hasShredArmy;
  const limited = weapon.rules.some((r) => /\bLimited\b/i.test(r));
  const isAssault = isAssaultWeapon(weapon);
  const isCharging =
    !isCounterAttack &&
    !attacker.fatigued &&
    (attacker.currentAction === 'charge' || isMelee || (isAssault && minDistance <= 3.05));
  const thrust =
    isMelee &&
    isCharging &&
    (weapon.rules.some((r) => /\bThrust\b/i.test(r)) || unitHasRule(attacker, /\bThrust\b/i));
  const piercingCharge = isCharging && unitHasRule(attacker, /\bPiercing Charge\b/i);
  const piercingMarksman =
    !isMelee && minDistance > 9 && unitHasRule(attacker, /\bPiercing Marksman\b/i);

  const extraHitOnSix =
    weapon.rules.some((r) => /\bSurge\b/i.test(r)) ||
    hasExtraHitArmy ||
    (isMelee && isCharging && unitHasRule(attacker, /\bFurious\b/i)) ||
    (!isMelee && minDistance > 9 && unitHasRule(attacker, /\bRelentless\b/i));

  let impact = 0;
  if (isMelee && isCharging) {
    for (const r of attacker.rules) {
      const m = r.match(/\bImpact\((\d+)\)/i);
      if (m) impact = Math.max(impact, parseInt(m[1], 10));
    }
  }

  let hitTarget = reliable ? 2 : attacker.quality;
  if (reliable) notes.push('Reliable (trafienie na 2+)');

  if (isMelee && attacker.fatigued) {
    hitTarget = 6;
    notes.push('Fatigued (w walce wręcz tylko 6+)');
  } else {
    if (!isMelee && unitHasRule(target, /\bStealth\b/i) && minDistance > 9 && !unstoppable) {
      hitTarget += 1;
      notes.push('Stealth (-1 do trafienia >9")');
    }
    if (unitHasRule(target, /\bEvasive\b/i) && !unstoppable) {
      hitTarget += 1;
      notes.push('Evasive (-1 do trafienia)');
    }
    if (!isMelee && unitHasRule(attacker, /\bGood Shot\b/i)) {
      hitTarget -= 1;
      notes.push('Good Shot (+1 do trafienia)');
    }
    if (!isMelee && unitHasRule(attacker, /\bBad Shot\b/i) && !unstoppable) {
      hitTarget += 1;
      notes.push('Bad Shot (-1 do trafienia)');
    }
    if (isMelee && unitHasRule(attacker, /\b(Good Fighter|Precision Fighter)\b/i)) {
      hitTarget -= 1;
      notes.push('+1 do trafienia w walce wręcz');
    }
    if (thrust) {
      hitTarget -= 1;
      notes.push('Thrust (+1 trafienie, +1 AP)');
    }
  }
  hitTarget = clampTarget(hitTarget);

  // Defense target = base Defense + AP - CoverBonus (plus Fortified / Shielded)
  const targetFortified = unitHasRule(target, /\bFortified\b/i);
  const targetShielded = unitHasRule(target, /\bShielded\b/i);
  const bonusAp = (thrust ? 1 : 0) + (piercingCharge ? 1 : 0) + (piercingMarksman ? 1 : 0);
  const effectiveAp = Math.max(0, weapon.ap + bonusAp - (targetFortified ? 1 : 0));
  const coverMod = coverBonus ? -1 : 0;
  const shieldMod = targetShielded ? -1 : 0;
  const defenseTarget = clampTarget(target.defense + effectiveAp + coverMod + shieldMod);

  // OPR v3.6: Unstoppable, Rending, and Bane all ignore Regeneration
  const targetRegeneration =
    unitHasRule(target, /\bRegeneration\b/i) && !unstoppable && !rending && !poison;
  if (targetRegeneration) notes.push('Regeneration (5+ po obronie)');
  if (piercingCharge) notes.push('Piercing Charge (+1 AP w szarży)');
  if (piercingMarksman) notes.push('Piercing Marksman (+1 AP >9")');
  if (targetFortified && weapon.ap + bonusAp > 0) notes.push('Fortified (-1 AP)');
  if (targetShielded) notes.push('Shielded (+1 Defense)');
  if (weapon.blast > 0) notes.push(`Blast(${weapon.blast})`);
  if (weapon.deadly > 0) notes.push(`Deadly(${weapon.deadly})`);
  if (rending) notes.push('Rending (6 = AP 4, ignoruje Regen)');
  if (poison) notes.push('Bane (przerzut 6 w obronie, ignoruje Regen)');
  if (shred) notes.push(hasShredArmy ? 'Warbound/Infected (1 w obronie = +1 rana)' : 'Shred (1 w obronie = +1 rana)');
  if (extraHitOnSix) {
    notes.push(
      hasExtraHitArmy
        ? `${extraHitArmyName} (6 przy trafieniu = +1 trafienie)`
        : '6 przy trafieniu = +1 trafienie (Furious/Relentless/Surge)',
    );
  }
  if (impact > 0) notes.push(`Impact(${impact})`);
  if (limited) notes.push('Limited (1× na grę)');

  return {
    attackerId: attacker.id,
    targetId: target.id,
    weaponId: weapon.id,
    weaponName: weapon.name,
    isMelee,
    totalAttacks,
    eligibleShooters: effectiveWeaponCarriers,
    hitTarget,
    defenseTarget,
    ap: effectiveAp,
    coverBonus,
    blast: weapon.blast,
    deadly: weapon.deadly,
    rending,
    poison,
    shred,
    extraHitOnSix,
    impact,
    reliable,
    unstoppable,
    limited,
    targetRegeneration,
    notes,
  };
}

/**
 * Applies wounds to a unit (handling Tough(X) models) and returns how many models died
 * and whether a Morale Test is triggered.
 */
export function applyWoundsToUnit(
  unit: TabletopUnit,
  wounds: number,
  deadlyMultiplier = 1,
): { modelsKilled: number; moraleTestNeeded: boolean } {
  const beforeAlive = unit.models.filter((m) => m.alive).length;
  let remainingWounds = wounds;
  let modelsKilled = 0;

  while (remainingWounds > 0) {
    const victim = unit.models.find((m) => m.alive);
    if (!victim) break;
    const damage = Math.max(1, deadlyMultiplier);
    victim.wounds += damage;
    remainingWounds -= 1;
    if (victim.wounds >= victim.maxWounds) {
      victim.alive = false;
      modelsKilled++;
    }
  }

  const afterAlive = unit.models.filter((m) => m.alive).length;
  if (afterAlive === 0) {
    unit.activity = 'destroyed';
  }

  // OPR v3.6.1: after shooting, any time a unit takes at least 1 wound/casualty AND is at <= 50% strength -> Morale Test
  const atOrBelowHalf = afterAlive > 0 && isUnitAtOrBelowHalf(unit);
  const tookCasualtyOrWound = modelsKilled > 0 || (unit.models.length === 1 && wounds > 0);

  return {
    modelsKilled,
    moraleTestNeeded: atOrBelowHalf && tookCasualtyOrWound,
  };
}

/**
 * Heals 1 wound on a damaged living model (or revives 1 dead model with maxWounds-1 wounds).
 */
export function healUnitOneWound(unit: TabletopUnit): boolean {
  const damagedAlive = unit.models.find((m) => m.alive && m.wounds > 0);
  if (damagedAlive) {
    damagedAlive.wounds = Math.max(0, damagedAlive.wounds - 1);
    return true;
  }
  const dead = [...unit.models].reverse().find((m) => !m.alive);
  if (dead) {
    dead.alive = true;
    dead.wounds = Math.max(0, dead.maxWounds - 1);
    if (unit.activity === 'destroyed') {
      unit.activity = 'ready';
    }
    return true;
  }
  return false;
}

export function isAssaultWeapon(weapon: ParsedWeapon): boolean {
  return weapon.rules.some((r) => /\bAssault\b/i.test(r));
}

/**
 * Computes how many copies of a given weapon remain alive in a unit after casualties:
 * - Weapons carried by all models (count >= totalModels) scale directly to aliveCount.
 * - Sub-unit weapons (count < totalModels, e.g. 8x Carbine + 2x Flamer in a 10-model unit)
 *   lose casualties from the largest multiplier first, keeping special weapons (smallest count) last!
 */
export function getEffectiveWeaponCount(unit: TabletopUnit, weapon: ParsedWeapon): number {
  const totalModels = unit.models.length;
  const aliveCount = unit.models.filter((m) => m.alive).length;
  if (aliveCount <= 0) return 0;
  if (totalModels <= 1) return weapon.count;

  if (weapon.count >= totalModels) {
    return Math.min(weapon.count, aliveCount);
  }

  const isRanged = weapon.range > 0;
  const sameCategorySubWeapons = unit.weapons
    .filter((w) => (w.range > 0) === isRanged && w.count < totalModels)
    .sort((a, b) => b.count - a.count);

  const totalSubCount = sameCategorySubWeapons.reduce((sum, w) => sum + w.count, 0);
  let surplusToRemove = Math.max(0, totalSubCount - aliveCount);

  for (const w of sameCategorySubWeapons) {
    const removed = Math.min(w.count, surplusToRemove);
    surplusToRemove -= removed;
    if (w.id === weapon.id) {
      return Math.max(0, w.count - removed);
    }
  }

  return Math.min(weapon.count, aliveCount);
}

export function isUnitAtOrBelowHalf(unit: TabletopUnit): boolean {
  const alive = unit.models.filter((m) => m.alive);
  if (alive.length === 0) return true;
  if (unit.models.length > 1) {
    return alive.length <= Math.floor(unit.models.length / 2);
  }
  const m = alive[0];
  return m.maxWounds > 1 && m.wounds >= Math.ceil(m.maxWounds / 2);
}

export function getUnitFearBonus(unit: TabletopUnit): number {
  let maxFear = 0;
  for (const r of unit.rules) {
    const m = r.match(/\bFear\((\d+)\)/i);
    if (m) maxFear = Math.max(maxFear, parseInt(m[1], 10));
  }
  return maxFear;
}

/**
 * Resolves an automatic OPR v3.6.1 Morale Test:
 * - Roll 1D6 >= Quality (Fearless re-rolls failed test on 4+).
 * - On fail after shooting: becomes Shaken.
 * - On fail after melee: if <= 50% strength -> Routed (destroyed), else Shaken.
 */
export function resolveMoraleTest(
  unit: TabletopUnit,
  cause: 'shooting' | 'melee',
  rng: () => number = Math.random,
): { passed: boolean; routed: boolean; roll: number; summary: string } {
  if (unit.activity === 'destroyed') {
    return { passed: true, routed: false, roll: 6, summary: '' };
  }
  const roll = rollD6(1, rng)[0];
  let passed = roll >= unit.quality;
  let fearlessNote = '';

  if (!passed && unitHasRule(unit, /\bFearless\b/i)) {
    const reroll = rollD6(1, rng)[0];
    if (reroll >= 4) {
      passed = true;
      fearlessNote = ` (Fearless: ${reroll} → ZDANY)`;
    } else {
      fearlessNote = ` (Fearless: ${reroll} → oblany)`;
    }
  }

  if (passed) {
    return {
      passed: true,
      routed: false,
      roll,
      summary: `🎲 Test Morale (${unit.name}, Q${unit.quality}+): rzut [${roll}]${fearlessNote} → ZDANY.`,
    };
  }

  const belowHalf = isUnitAtOrBelowHalf(unit);
  if (cause === 'melee' && belowHalf) {
    for (const m of unit.models) m.alive = false;
    unit.morale = 'routed';
    unit.activity = 'destroyed';
    return {
      passed: false,
      routed: true,
      roll,
      summary: `🎲 Test Morale po walce wręcz (${unit.name}, Q${unit.quality}+, ≤50% stanu): rzut [${roll}]${fearlessNote} → ROUTED (jednostka uciekła ze stołu!).`,
    };
  }

  unit.morale = 'shaken';
  return {
    passed: false,
    routed: false,
    roll,
    summary: `🎲 Test Morale (${unit.name}, Q${unit.quality}+): rzut [${roll}]${fearlessNote} → OBLANY (SHAKEN).`,
  };
}

export function estimateExpectedWounds(plan: AttackPlan, target: TabletopUnit): number {
  if (plan.totalAttacks <= 0) return 0;
  const aliveTargets = Math.max(1, target.models.filter((m) => m.alive).length);
  const pHit = (7 - plan.hitTarget) / 6;
  const pFailSave = (plan.defenseTarget - 1) / 6;
  const blastMult = plan.blast > 0 ? Math.min(plan.blast, aliveTargets) : 1;
  const deadlyMult = plan.deadly > 0 ? Math.min(plan.deadly, target.tough) : 1;
  const regenMult = plan.targetRegeneration ? 4 / 6 : 1;
  return plan.totalAttacks * pHit * blastMult * pFailSave * regenMult * deadlyMult;
}

export function canUnitUseWeapon(
  unit: TabletopUnit,
  weapon: ParsedWeapon,
  terrains: TerrainPiece[] = [],
): {
  ok: boolean;
  reason?: string;
} {
  if (unit.activity === 'destroyed') return { ok: false, reason: 'Jednostka zniszczona' };
  if (unit.activity === 'activated') return { ok: false, reason: 'Aktywacja już zakończona' };
  if (unit.morale === 'shaken') {
    return {
      ok: false,
      reason: 'Jednostka jest SHAKEN — w tej aktywacji może tylko odpocząć i zdjąć status',
    };
  }
  if (getEffectiveWeaponCount(unit, weapon) <= 0) {
    return { ok: false, reason: 'Brak żywych modeli z tą bronią' };
  }
  const assault = isAssaultWeapon(weapon);
  if (weapon.range > 0 && !assault) {
    if (unit.currentAction === 'rush') {
      return { ok: false, reason: 'Po akcji Rush nie można strzelać' };
    }
    if (unit.currentAction === 'charge') {
      return { ok: false, reason: 'Podczas szarży (Charge) można strzelać tylko bronią z cechą Assault' };
    }
    const moved = getUnitMaxMovedDistance(unit, terrains);
    const maxAdvance = getEffectiveMaxMove(unit, 'advance', terrains);
    if (moved > maxAdvance + 0.15) {
      return {
        ok: false,
        reason: `Ruch ${moved.toFixed(1)}" przekracza Advance (${maxAdvance}") — to Rush, nie można strzelać`,
      };
    }
  }
  const usedLimited = unit.usedLimitedWeaponIds ?? [];
  if (usedLimited.includes(weapon.id)) {
    return { ok: false, reason: 'Broń Limited została już zużyta w tej grze' };
  }
  const used = unit.usedWeaponIds ?? [];
  if (used.includes(weapon.id)) return { ok: false, reason: 'Ta broń była już użyta w tej aktywacji' };
  const kind: 'ranged' | 'melee' = weapon.range > 0 ? 'ranged' : 'melee';
  // Assault weapons may be fired alongside melee during a Charge
  if (unit.attackKindUsed && unit.attackKindUsed !== kind && !assault) {
    return {
      ok: false,
      reason:
        kind === 'melee'
          ? 'Jednostka już strzelała w tej aktywacji'
          : 'Jednostka już walczyła wręcz w tej aktywacji',
    };
  }
  return { ok: true };
}

/**
 * Auto-resolves an attack plan with simulated D6 rolls.
 */
export function resolveAutoAttack(
  plan: AttackPlan,
  target: TabletopUnit,
  rng: () => number = Math.random,
): AttackResolution {
  if (plan.totalAttacks <= 0) {
    return {
      hits: 0,
      woundsAfterSaves: 0,
      woundsAfterRegen: 0,
      modelsKilled: 0,
      moraleTestNeeded: false,
      summary: 'Brak modeli w zasięgu lub brak linii widzenia (0 ataków).',
    };
  }

  const hitRolls = rollD6(plan.totalAttacks, rng);
  let normalHits = 0;
  let rendingHits = 0;
  let bonusHitsFromSix = 0;

  for (const r of hitRolls) {
    if (r >= plan.hitTarget) {
      if (plan.rending && r === 6) rendingHits++;
      else normalHits++;
      // Ferocious / Furious / Relentless / Surge: unmodified 6 generates +1 extra normal hit
      if (plan.extraHitOnSix && r === 6) {
        normalHits++;
        bonusHitsFromSix++;
      }
    }
  }

  // Impact(X): extra automatic hits on 2+ when charging (not Fatigued)
  let impactHits = 0;
  if (plan.impact > 0) {
    const impactRolls = rollD6(plan.impact, rng);
    impactHits = impactRolls.filter((r) => r >= 2).length;
    normalHits += impactHits;
  }

  const aliveTargetCount = Math.max(1, target.models.filter((m) => m.alive).length);
  const blastMult = plan.blast > 0 ? Math.min(plan.blast, aliveTargetCount) : 1;
  normalHits *= blastMult;
  rendingHits *= blastMult;
  const totalHits = normalHits + rendingHits;

  const saveRollsNormal = rollD6(normalHits, rng);
  const saveRollsRending = rollD6(rendingHits, rng);
  const rendingDefTarget = clampTarget(target.defense + 4 + (plan.coverBonus ? -1 : 0));

  let failedSaves = 0;
  for (const r of saveRollsNormal) {
    let roll = r;
    if (plan.poison && roll === 6) {
      roll = rollD6(1, rng)[0];
    }
    if (roll < plan.defenseTarget) failedSaves++;
    // Shred: unmodified 1 to block deals +1 extra wound
    if (plan.shred && roll === 1) failedSaves++;
  }
  for (const r of saveRollsRending) {
    let roll = r;
    if (plan.poison && roll === 6) {
      roll = rollD6(1, rng)[0];
    }
    if (roll < rendingDefTarget) failedSaves++;
    if (plan.shred && roll === 1) failedSaves++;
  }

  let regenRolls: number[] | undefined;
  let finalWounds = failedSaves;
  if (plan.targetRegeneration && failedSaves > 0) {
    regenRolls = rollD6(failedSaves, rng);
    const saved = regenRolls.filter((r) => r >= 5).length;
    finalWounds = Math.max(0, failedSaves - saved);
  }

  const { modelsKilled, moraleTestNeeded } = applyWoundsToUnit(
    target,
    finalWounds,
    plan.deadly > 0 ? plan.deadly : 1,
  );

  const defMods: string[] = [];
  if (plan.ap > 0) defMods.push(`+${plan.ap} AP`);
  if (plan.coverBonus) defMods.push('-1 Cover');
  const defExplain =
    defMods.length > 0
      ? `D${target.defense}+ (${defMods.join(', ')}) → ${plan.defenseTarget}+`
      : `D${plan.defenseTarget}+`;

  const aliveAfter = target.models.filter((m) => m.alive);
  const firstDamaged = aliveAfter.find((m) => m.wounds > 0);
  const damageTail =
    modelsKilled > 0
      ? `zdjęto ${modelsKilled} model(i) (zostało ${aliveAfter.length}/${target.models.length})`
      : firstDamaged
        ? `zadano ${finalWounds} ranę/y (zostało ${firstDamaged.maxWounds - firstDamaged.wounds}/${firstDamaged.maxWounds} HP)`
        : 'brak obrażeń';

  const bonusHitNote = bonusHitsFromSix > 0 ? ` (w tym +${bonusHitsFromSix} z 6+)` : '';
  const summary = `${plan.weaponName}: ${plan.totalAttacks} kości (${plan.hitTarget}+) → ${totalHits} trafień${bonusHitNote} → ${failedSaves} nieudanych obron [${defExplain}]${
    plan.targetRegeneration ? ` → po Regen: ${finalWounds} ran` : ''
  } → ${damageTail}.`;

  return {
    hits: totalHits,
    woundsAfterSaves: failedSaves,
    woundsAfterRegen: finalWounds,
    modelsKilled,
    moraleTestNeeded,
    hitRolls,
    saveRolls: [...saveRollsNormal, ...saveRollsRending],
    regenRolls,
    summary,
  };
}

/**
 * OPR v3.6 Dangerous Terrain Test (p. 12):
 * Roll as many dice as total remaining wounds needed to destroy the unit; each 1 deals 1 wound.
 */
export function resolveDangerousTerrainTest(
  unit: TabletopUnit,
  reason = 'Dangerous Terrain',
  rng: () => number = Math.random,
): { wounds: number; modelsKilled: number; rolls: number[]; summary: string } | null {
  if (unit.activity === 'destroyed' || unitHasRule(unit, /\bFlying\b/i)) return null;
  const diceCount = unit.models
    .filter((m) => m.alive)
    .reduce((sum, m) => sum + Math.max(1, m.maxWounds - m.wounds), 0);
  if (diceCount <= 0) return null;

  const rolls = rollD6(diceCount, rng);
  const ones = rolls.filter((r) => r === 1).length;
  let modelsKilled = 0;
  if (ones > 0) {
    const res = applyWoundsToUnit(unit, ones, 1);
    modelsKilled = res.modelsKilled;
  }
  unit.dangerousTestedThisActivation = true;

  return {
    wounds: ones,
    modelsKilled,
    rolls,
    summary: `☢️ Test ${reason} (${unit.name}, ${diceCount} kości): [${rolls.join(', ')}] → ${
      ones > 0 ? `${ones} ran(y), zdjęto ${modelsKilled} model(i)` : 'bez strat'
    }.`,
  };
}

/**
 * Executes a melee counter-attack (Strike Back) from defender against the charger,
 * applying Fatigued to the defender afterwards (so subsequent melee attacks this round hit only on 6+).
 */
export function resolveMeleeCounterAttack(
  defender: TabletopUnit,
  attacker: TabletopUnit,
  terrains: TerrainPiece[],
  rng: () => number = Math.random,
): { summaries: string[]; details: string[]; woundsDealt: number } | null {
  if (defender.activity === 'destroyed' || attacker.activity === 'destroyed') return null;
  const meleeWeapons = defender.weapons.filter((w) => w.range === 0);
  if (meleeWeapons.length === 0) return null;

  const summaries: string[] = [];
  const details: string[] = [];
  let woundsDealt = 0;

  for (const mw of meleeWeapons) {
    if (attacker.activity === 'destroyed') break;
    const plan = buildAttackPlan(defender, attacker, mw, terrains, undefined, true);
    if (plan.totalAttacks === 0) continue;
    const res = resolveAutoAttack(plan, attacker, rng);
    woundsDealt += res.woundsAfterRegen * Math.max(1, plan.deadly || 1);
    summaries.push(res.summary);
    if (res.hitRolls) {
      const savePart = res.saveRolls && res.saveRolls.length ? ` | Obrony: [${res.saveRolls.join(', ')}]` : '';
      details.push(`${mw.name}: [${res.hitRolls.join(', ')}]${savePart}`);
    }
  }

  if (summaries.length === 0) return null;
  defender.fatigued = true;
  return { summaries, details, woundsDealt };
}

/**
 * Resolves an attack using manually entered physical dice results.
 */
export function resolveManualAttack(
  plan: AttackPlan,
  target: TabletopUnit,
  manualHits: number,
  manualFailedSaves: number,
  manualRegenIgnored = 0,
): AttackResolution {
  const hits = Math.max(0, manualHits);
  const failedSaves = Math.max(0, Math.min(hits * Math.max(1, plan.blast || 1), manualFailedSaves));
  const finalWounds = Math.max(0, failedSaves - Math.max(0, manualRegenIgnored));
  const { modelsKilled, moraleTestNeeded } = applyWoundsToUnit(
    target,
    finalWounds,
    plan.deadly > 0 ? plan.deadly : 1,
  );

  const summary = `${plan.weaponName} [Ręczne kości]: ${hits} trafień → ${failedSaves} ran${
    manualRegenIgnored > 0 ? ` (-${manualRegenIgnored} Regen)` : ''
  } → zdjęto ${modelsKilled} model(i).`;

  return {
    hits,
    woundsAfterSaves: failedSaves,
    woundsAfterRegen: finalWounds,
    modelsKilled,
    moraleTestNeeded,
    summary,
  };
}
