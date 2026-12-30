import { circleIntersectsTerrain, distBaseToBase, evaluateUnitLOS } from './geometry.ts';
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

let scriptedD6Queue: number[] | null = null;

export function setScriptedD6Rolls(rolls: number[] | null): void {
  scriptedD6Queue = rolls && rolls.length > 0 ? [...rolls] : null;
}

export function rollD6(count: number, rng: () => number = Math.random): number[] {
  const rolls: number[] = [];
  for (let i = 0; i < count; i++) {
    if (scriptedD6Queue && scriptedD6Queue.length > 0) {
      rolls.push(scriptedD6Queue.shift()!);
    } else {
      rolls.push(1 + Math.floor(rng() * 6));
    }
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

function isUnitNearTerrain(unit: TabletopUnit, terrains: TerrainPiece[], maxDist = 1.05): boolean {
  if (terrains.length === 0) return false;
  const alive = unit.models.filter((m) => m.alive);
  if (alive.length === 0) return false;
  const nearCount = alive.filter((m) =>
    terrains.some((t) => circleIntersectsTerrain({ x: m.x, y: m.y }, m.radius + maxDist, t)),
  ).length;
  return nearCount > alive.length / 2;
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

  const targetUnmoved = !target.hasMoved && target.activity !== 'activated';
  const attackerUnmoved = !attacker.hasMoved;

  let eligibleShooters = 0;
  let coverBonus = false;
  let minDistance = Infinity;
  let effectiveRange = weapon.range;

  if (isMelee) {
    // OPR v3.6: attacker must actually engage in contact (<= 1.35" base-to-base for at least one model),
    // and then all models within 2.2" (or 3" for multi-model squads) can strike in melee.
    for (const m of aliveAttackers) {
      let best = Infinity;
      for (const t of aliveTargets) {
        const d = distBaseToBase(m, t);
        if (d < best) best = d;
      }
      if (best < minDistance) minDistance = best;
      if (best <= 2.25) eligibleShooters++;
    }
    const engaged = isCounterAttack || minDistance <= 1.35;
    if (!engaged) {
      eligibleShooters = 0;
    } else if (eligibleShooters === 0 && aliveAttackers.length > 0 && isCounterAttack) {
      eligibleShooters = Math.min(aliveAttackers.length, weapon.count);
    }
  } else {
    if (unitHasRule(attacker, /\bIncreased Shooting Range(\s+Aura)?\b/i)) {
      effectiveRange += 6;
      notes.push('Increased Shooting Range (+6")');
    }
    const targetShroudedRange =
      unitHasRule(target, /\bEnhanced (Darkborn|Shrouded)\b/i) ||
      (targetUnmoved && unitHasRule(target, /\b(Darkborn|Shrouded|Ranged Shrouding)\b/i));
    if (targetShroudedRange) {
      effectiveRange = Math.max(6, effectiveRange - 4);
      notes.push('Darkborn/Shrouding (-4" zasięgu)');
    }

    const indirect = weapon.rules.some((r) => /\bIndirect\b/i.test(r));
    const los = evaluateUnitLOS(attacker, target, terrains, effectiveRange, allUnits);
    minDistance = los.minDistance;
    if (indirect) {
      eligibleShooters = aliveAttackers.filter((m) =>
        aliveTargets.some((t) => distBaseToBase(m, t) <= effectiveRange + 0.05),
      ).length;
      notes.push('Indirect (ignoruje blokadę LOS)');
    } else {
      eligibleShooters = los.shootersWithLos;
    }
    const ignoresCover =
      weapon.rules.some((r) => /\bIgnores Cover\b/i.test(r)) ||
      unitHasRule(attacker, /\bIgnores Cover(\s+Aura)?\b/i) ||
      weapon.blast > 0;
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
  const hasEnhancedShredArmy = unitHasRule(attacker, /\bEnhanced (Warbound|Infected|Violent)\b/i);
  const hasShredArmy =
    hasEnhancedShredArmy ||
    (isClosestEnemy && unitHasRule(attacker, /\b(Warbound|Infected|Violent)\b/i));

  const reliable = weapon.rules.some((r) => /\bReliable\b/i.test(r));
  const unstoppable = weapon.rules.some((r) => /\bUnstoppable\b/i.test(r));
  const ignoresRegenExplicit = weapon.rules.some((r) => /\bIgnores Regeneration\b/i.test(r));
  const rending =
    weapon.rules.some((r) => /\bRending\b/i.test(r)) ||
    (isMelee && unitHasRule(attacker, /\bRending in Melee(\s+Aura)?\b/i));
  const fracture = weapon.rules.some((r) => /\bFracture\b/i.test(r)) || unitHasRule(attacker, /\bFracture\b/i);
  const poison =
    weapon.rules.some((r) => /\b(Poison|Bane)\b/i.test(r)) ||
    (isMelee && unitHasRule(attacker, /\bBane in Melee(\s+Aura)?\b/i)) ||
    (!isMelee && unitHasRule(attacker, /\bBane when Shooting(\s+Aura)?\b/i));
  const shred =
    weapon.rules.some((r) => /\bShred\b/i.test(r)) ||
    (isMelee && unitHasRule(attacker, /\bShred in Melee(\s+Aura)?\b/i)) ||
    hasShredArmy;
  const limited = weapon.rules.some((r) => /\bLimited\b/i.test(r));
  const isAssault = isAssaultWeapon(weapon);
  const isCharging =
    !isCounterAttack &&
    !attacker.fatigued &&
    (attacker.currentAction === 'charge' || isMelee || (isAssault && minDistance <= 3.05));
  const thrust =
    isMelee &&
    isCharging &&
    (weapon.rules.some((r) => /\bThrust\b/i.test(r)) || unitHasRule(attacker, /\bThrust(\s+in Melee Aura)?\b/i));
  const piercingCharge = isCharging && unitHasRule(attacker, /\bPiercing Charge\b/i);
  const piercingFighter = isMelee && unitHasRule(attacker, /\bPiercing Fighter(\s+Aura)?\b/i);
  const piercingShooter = !isMelee && unitHasRule(attacker, /\bPiercing Shooter(\s+Aura)?\b/i);
  const piercingMarksman =
    !isMelee && minDistance > 9 && unitHasRule(attacker, /\bPiercing Marksman(\s+Aura)?\b/i);
  const targetIsShakenOrFatigued = target.morale === 'shaken' || target.fatigued;
  const purge =
    targetIsShakenOrFatigued &&
    (weapon.rules.some((r) => /\bPurge\b/i.test(r)) || unitHasRule(attacker, /\bPurge\b/i));
  const targetOverHalf = !isUnitAtOrBelowHalf(target);
  const destructive =
    targetOverHalf &&
    (weapon.rules.some((r) => /\bDestructive\b/i.test(r)) || unitHasRule(attacker, /\bDestructive\b/i));
  const targetMostlyTough3 = target.tough >= 3;
  const slayer =
    targetMostlyTough3 &&
    ((isCharging && unitHasRule(attacker, /\b(Melee Slayer|Slayer)\b/i)) ||
      (!isMelee && attackerUnmoved && unitHasRule(attacker, /\bSlayer\b/i)));
  const hasPierce = weapon.rules.some((r) => /\bPierce\b/i.test(r)) || unitHasRule(attacker, /\bPierce\b/i);
  const pierceLongRange = hasPierce && !isMelee && effectiveRange > 0 && minDistance > effectiveRange / 2;

  const reap =
    targetIsShakenOrFatigued &&
    (weapon.rules.some((r) => /\bReap\b/i.test(r)) || unitHasRule(attacker, /\bReap\b/i));
  const fragment =
    target.defense >= 4 &&
    (weapon.rules.some((r) => /\bFragment\b/i.test(r)) || unitHasRule(attacker, /\bFragment\b/i));
  const rerollDefense4to6 = reap || fragment;

  const smash =
    !isMelee &&
    effectiveRange > 0 &&
    minDistance > effectiveRange / 2 &&
    (weapon.rules.some((r) => /\bSmash\b/i.test(r)) || unitHasRule(attacker, /\bSmash\b/i));
  const decimate =
    targetOverHalf &&
    (weapon.rules.some((r) => /\bDecimate\b/i.test(r)) || unitHasRule(attacker, /\bDecimate\b/i));
  const rerollDefense6 = smash || decimate;

  const extraAttackRollOn = unitHasRule(attacker, /\bEnhanced (Clan Warrior|Predator)(\s+Aura)?\b/i)
    ? 5
    : unitHasRule(attacker, /\b(Clan Warrior|Predator)(\s+Aura)?\b/i)
      ? 6
      : undefined;

  const extraHitOnSix =
    weapon.rules.some((r) => /\bSurge\b/i.test(r)) ||
    hasExtraHitArmy ||
    (isMelee && isCharging && unitHasRule(attacker, /\bFurious(\s+Aura)?\b/i)) ||
    (!isMelee && minDistance > 9 && unitHasRule(attacker, /\bRelentless\b/i));

  let impact = 0;
  let heavyImpact = false;
  const alreadyUsedMelee = attacker.usedWeaponIds.some((id) =>
    attacker.weapons.some((w) => w.id === id && w.range === 0),
  );
  if (isMelee && isCharging && eligibleShooters > 0 && !attacker.fatigued && !alreadyUsedMelee) {
    for (const r of attacker.rules) {
      const hm = r.match(/\bHeavy Impact\((\d+)\)/i);
      if (hm) {
        impact = Math.max(impact, parseInt(hm[1], 10));
        heavyImpact = true;
      } else {
        const m = r.match(/\bImpact\((\d+)\)/i);
        if (m) impact = Math.max(impact, parseInt(m[1], 10));
      }
    }
    if (impact > 0) {
      // OPR v3.6: Impact(X) applies per charging model in melee range
      impact = impact * eligibleShooters;
    }
    if (impact > 0 && !target.fatigued) {
      let brace = 0;
      for (const r of target.rules) {
        const bm = r.match(/\bBrace\((\d+)\)/i);
        if (bm) brace = Math.max(brace, parseInt(bm[1], 10));
      }
      for (const w of target.weapons) {
        for (const r of w.rules) {
          const bm = r.match(/\bBrace\((\d+)\)/i);
          if (bm) brace = Math.max(brace, parseInt(bm[1], 10));
        }
      }
      if (brace > 0) {
        impact = Math.max(0, impact - brace);
        notes.push(`Brace(${brace}) redukuje Impact`);
      }
    }
    if (impact > 0) {
      notes.push(
        heavyImpact
          ? `Heavy Impact(${impact}): trafienia na 2+ (AP(1))`
          : `Impact(${impact}): trafienia na 2+ (AP(0))`,
      );
    }
  }

  let hitTarget = reliable ? 2 : attacker.quality;
  if (reliable) notes.push('Reliable (trafienie na 2+)');

  if (isMelee && attacker.fatigued) {
    hitTarget = 6;
    notes.push('Fatigued (w walce wręcz tylko 6+)');
  } else {
    if (!isMelee && unitHasRule(target, /\b(Stealth(\s+Aura)?|Artillery)\b/i) && minDistance > 9 && !unstoppable) {
      hitTarget += 1;
      notes.push('Stealth/Artillery (-1 do trafienia >9")');
    }
    if (!isMelee && targetUnmoved && unitHasRule(target, /\bEntrenched\b/i) && minDistance > 12 && !unstoppable) {
      hitTarget += 1;
      notes.push('Entrenched (-1 do trafienia >12")');
    }
    if (unitHasRule(target, /\bEvasive\b/i) && !unstoppable) {
      hitTarget += 1;
      notes.push('Evasive (-1 do trafienia)');
    }
    if (isMelee && unitHasRule(target, /\bMelee Evasion\b/i) && !unstoppable) {
      hitTarget += 1;
      notes.push('Melee Evasion (-1 do trafienia wręcz)');
    }
    if (!isMelee && unitHasRule(attacker, /\b(Good Shot|Precision Shooter(\s+Aura)?)\b/i)) {
      hitTarget -= 1;
      notes.push('+1 do trafienia w strzelaniu');
    }
    if (!isMelee && unitHasRule(attacker, /\bBad Shot\b/i) && !unstoppable) {
      hitTarget += 1;
      notes.push('Bad Shot (-1 do trafienia)');
    }
    if (weapon.rules.some((r) => /\bPrecise\b/i.test(r)) || unitHasRule(attacker, /\bPrecise\b/i)) {
      hitTarget -= 1;
      notes.push('Precise (+1 do trafienia)');
    }
    if ((weapon.rules.some((r) => /\bImprecise\b/i.test(r)) || unitHasRule(attacker, /\bImprecise\b/i)) && !unstoppable) {
      hitTarget += 1;
      notes.push('Imprecise (-1 do trafienia)');
    }
    if (isMelee && unitHasRule(attacker, /\b(Good Fighter|Precision Fighter(\s+Aura)?)\b/i)) {
      hitTarget -= 1;
      notes.push('+1 do trafienia w walce wręcz');
    }
    if (isCharging && unitHasRule(attacker, /\bPrecision Charge(\s+Aura)?\b/i)) {
      hitTarget -= 1;
      notes.push('Precision Charge (+1 przy szarży)');
    }
    if (unitHasRule(attacker, /\bGrounded Precision(\s+Aura)?\b/i) && isUnitNearTerrain(attacker, terrains)) {
      hitTarget -= 1;
      notes.push('Grounded Precision (+1 przy terenie)');
    }
    if (thrust) {
      hitTarget -= 1;
      notes.push('Thrust (+1 trafienie, +1 AP)');
    }
  }
  hitTarget = clampTarget(hitTarget);

  // Defense target = base Defense + AP - positive Defense modifiers (unless Pierce ignores them!)
  const targetFortified = unitHasRule(target, /\bFortified(\s+Aura)?\b/i);
  const targetShielded = !hasPierce && unitHasRule(target, /\bShielded(\s+Aura)?\b/i);
  const targetGuarded = !hasPierce && targetUnmoved && unitHasRule(target, /\bGuarded\b/i);
  const targetGroundedDef =
    !hasPierce && unitHasRule(target, /\bGrounded Defense(\s+Aura)?\b/i) && isUnitNearTerrain(target, terrains);
  const effectiveCover = coverBonus && !hasPierce;
  const bonusAp =
    (thrust ? 1 : 0) +
    (piercingCharge ? 1 : 0) +
    (piercingFighter ? 1 : 0) +
    (piercingShooter ? 1 : 0) +
    (piercingMarksman ? 1 : 0) +
    (purge ? 2 : 0) +
    (slayer ? 2 : 0) +
    (destructive ? 1 : 0) +
    (pierceLongRange ? 1 : 0);
  const effectiveAp = Math.max(0, weapon.ap + bonusAp - (targetFortified ? 1 : 0));
  const coverMod = effectiveCover ? -1 : 0;
  const shieldMod = targetShielded ? -1 : 0;
  const guardedMod = targetGuarded ? -1 : 0;
  const groundedMod = targetGroundedDef ? -1 : 0;
  const defenseTarget = clampTarget(target.defense + effectiveAp + coverMod + shieldMod + guardedMod + groundedMod);

  // OPR v3.6: Unstoppable, Rending, Bane, and Ignores Regeneration all ignore Regeneration
  const ignoresRegen = unstoppable || rending || poison || ignoresRegenExplicit;
  const targetRegeneration =
    unitHasRule(target, /\bRegeneration(\s+Aura)?\b/i) && !ignoresRegen;
  const targetProtected =
    !targetRegeneration && unitHasRule(target, /\b(Protected|Spell Resistance(\s+Aura)?)\b/i);

  let targetParry = 0;
  if (isMelee) {
    for (const w of target.weapons) {
      for (const r of w.rules) {
        const pm = r.match(/\bParry\((\d+)\)/i);
        if (pm) targetParry = Math.max(targetParry, parseInt(pm[1], 10));
      }
    }
  }

  if (targetRegeneration) notes.push('Regeneration (5+ po obronie)');
  if (targetProtected) notes.push('Protected/Spell Res (6+ po obronie)');
  if (targetParry > 0) notes.push(`Parry(${targetParry}) (6+ ignoruje trafienia wręcz)`);
  if (piercingCharge) notes.push('Piercing Charge (+1 AP w szarży)');
  if (piercingFighter) notes.push('Piercing Fighter (+1 AP wręcz)');
  if (piercingShooter) notes.push('Piercing Shooter (+1 AP strzał)');
  if (piercingMarksman) notes.push('Piercing Marksman (+1 AP >9")');
  if (purge) notes.push('Purge (+2 AP vs Shaken/Fatigued)');
  if (slayer) notes.push('Slayer (+2 AP vs Tough(3+))');
  if (destructive) notes.push('Destructive (+1 AP vs >50% stanu)');
  if (hasPierce) notes.push(pierceLongRange ? 'Pierce (ignoruje bonusy Def, +1 AP >½ zas.)' : 'Pierce (ignoruje bonusy Def)');
  if (targetFortified && weapon.ap + bonusAp > 0) notes.push('Fortified (-1 AP)');
  if (targetShielded) notes.push('Shielded (+1 Defense)');
  if (targetGuarded) notes.push('Guarded (+1 Defense)');
  if (targetGroundedDef) notes.push('Grounded Defense (+1 Def przy terenie)');
  if (weapon.blast > 0) notes.push(`Blast(${weapon.blast})`);
  if (weapon.deadly > 0) notes.push(`Deadly(${weapon.deadly})`);
  if (rending) notes.push('Rending (6 = AP 4, ignoruje Regen)');
  if (fracture) notes.push('Fracture (6 = +2 AP)');
  if (poison) notes.push('Bane (przerzut 6 w obronie, ignoruje Regen)');
  if (rerollDefense4to6) notes.push(reap ? 'Reap (przerzut obron 4–6)' : 'Fragment (przerzut obron 4–6)');
  if (rerollDefense6) notes.push(smash ? 'Smash (przerzut obron 6 >½ zas.)' : 'Decimate (przerzut obron 6)');
  if (shred) notes.push(hasShredArmy ? 'Warbound/Infected/Violent (1 w obronie = +1 rana)' : 'Shred (1 w obronie = +1 rana)');
  if (extraAttackRollOn) notes.push(`Clan Warrior/Predator (${extraAttackRollOn}+ = +1 rzut ataku)`);
  if (extraHitOnSix) {
    notes.push(
      hasExtraHitArmy
        ? `${extraHitArmyName} (6 przy trafieniu = +1 trafienie)`
        : '6 przy trafieniu = +1 trafienie (Furious/Relentless/Surge)',
    );
  }
  if (impact > 0) notes.push(heavyImpact ? `Heavy Impact(${impact}, AP 1)` : `Impact(${impact})`);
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
    coverBonus: effectiveCover,
    blast: weapon.blast,
    deadly: weapon.deadly,
    rending,
    fracture,
    poison,
    shred,
    rerollDefense4to6,
    rerollDefense6,
    extraHitOnSix,
    extraAttackRollOn,
    impact,
    heavyImpact,
    reliable,
    unstoppable,
    limited,
    targetRegeneration,
    targetProtected,
    targetParry,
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
  const hasMoraleBonus =
    unitHasRule(unit, /\bBravery Aura\b/i) ||
    unitHasRule(unit, /\bEnhanced (Hold the Line|Valiant|Hive Bond)(\s+Aura)?\b/i) ||
    (!unit.hasMoved && unitHasRule(unit, /\b(Hold the Line|Valiant|Hive Bond)\b/i));
  const moraleTarget = clampTarget(unit.quality - (hasMoraleBonus ? 1 : 0));
  const roll = rollD6(1, rng)[0];
  let passed = roll >= moraleTarget;
  let fearlessNote = hasMoraleBonus ? ' (+1 Morale)' : '';

  if (!passed && unitHasRule(unit, /\bFearless(\s+Aura)?\b/i)) {
    const reroll = rollD6(1, rng)[0];
    if (reroll >= 4) {
      passed = true;
      fearlessNote += ` (Fearless: ${reroll} → ZDANY)`;
    } else {
      fearlessNote += ` (Fearless: ${reroll} → oblany)`;
    }
  }

  if (!passed && unitHasRule(unit, /\bNo Retreat(\s+Aura)?\b/i)) {
    const woundsToDestroy = unit.models
      .filter((m) => m.alive)
      .reduce((sum, m) => sum + Math.max(1, m.maxWounds - m.wounds), 0);
    const nrRolls = rollD6(woundsToDestroy, rng);
    const nrWounds = nrRolls.filter((r) => r <= 3).length;
    if (nrWounds > 0) applyWoundsToUnit(unit, nrWounds, 1);
    return {
      passed: true,
      routed: false,
      roll,
      summary: `🎲 Test Morale (${unit.name}, Q${moraleTarget}+): rzut [${roll}]${fearlessNote} → No Retreat! Test zdany, ale jednostka bierze ${nrWounds} ran(y) [${nrRolls.join(', ')}].`,
    };
  }

  if (passed) {
    return {
      passed: true,
      routed: false,
      roll,
      summary: `🎲 Test Morale (${unit.name}, Q${moraleTarget}+): rzut [${roll}]${fearlessNote} → ZDANY.`,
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
  const quickShot = unitHasRule(unit, /\bQuick Shot(\s+Aura)?\b/i);
  if (weapon.range > 0 && !assault) {
    if (unit.currentAction === 'rush' && !quickShot) {
      return { ok: false, reason: 'Po akcji Rush nie można strzelać' };
    }
    if (unit.currentAction === 'charge') {
      return { ok: false, reason: 'Podczas szarży (Charge) można strzelać tylko bronią z cechą Assault' };
    }
    const moved = getUnitMaxMovedDistance(unit, terrains);
    if (unitHasRule(unit, /\bCumbersome\b/i) && moved > 0.15) {
      return { ok: false, reason: 'Cumbersome — nie może strzelać po wykonaniu ruchu' };
    }
    const maxAdvance = getEffectiveMaxMove(unit, 'advance', terrains);
    if (moved > maxAdvance + 0.15 && !quickShot) {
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
  if (plan.totalAttacks <= 0 && plan.impact <= 0) {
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
  let fractureHits = 0;
  let bonusHitsFromSix = 0;

  let extraAttackCount = 0;
  for (const r of hitRolls) {
    if (r >= plan.hitTarget) {
      if (plan.rending && r === 6) rendingHits++;
      else if (plan.fracture && r === 6) fractureHits++;
      else normalHits++;
      // Ferocious / Furious / Relentless / Surge: unmodified 6 generates +1 extra normal hit
      if (plan.extraHitOnSix && r === 6) {
        normalHits++;
        bonusHitsFromSix++;
      }
    }
    if (plan.extraAttackRollOn && r >= plan.extraAttackRollOn) {
      extraAttackCount++;
    }
  }
  if (extraAttackCount > 0) {
    const bonusRolls = rollD6(extraAttackCount, rng);
    hitRolls.push(...bonusRolls);
    for (const br of bonusRolls) {
      if (br >= plan.hitTarget) {
        if (plan.rending && br === 6) rendingHits++;
        else if (plan.fracture && br === 6) fractureHits++;
        else normalHits++;
        bonusHitsFromSix++;
      }
    }
  }

  // Impact(X) / Heavy Impact(X): extra hits on 2+ when charging — resolved separately with AP(0) / AP(1) (no weapon AP/Blast/Deadly!)
  let impactHits = 0;
  let heavyImpactHits = 0;
  if (plan.impact > 0) {
    const impactRolls = rollD6(plan.impact, rng);
    const hits = impactRolls.filter((r) => r >= 2).length;
    if (plan.heavyImpact) {
      heavyImpactHits = hits;
    } else {
      impactHits = hits;
    }
  }

  const aliveTargetCount = Math.max(1, target.models.filter((m) => m.alive).length);
  const blastMult = plan.blast > 0 ? Math.min(plan.blast, aliveTargetCount) : 1;
  normalHits *= blastMult;
  rendingHits *= blastMult;
  fractureHits *= blastMult;

  // Parry(X): in melee, defender rolls up to X dice per living model — each 6+ cancels 1 normal hit
  if (plan.targetParry && plan.targetParry > 0 && normalHits + rendingHits + fractureHits > 0) {
    const parryDice = Math.min(normalHits + rendingHits + fractureHits, plan.targetParry * aliveTargetCount);
    const parried = rollD6(parryDice, rng).filter((r) => r >= 6).length;
    const cancelNormal = Math.min(normalHits, parried);
    normalHits -= cancelNormal;
  }

  const weaponHits = normalHits + rendingHits + fractureHits;
  const totalImpactHits = impactHits + heavyImpactHits;
  const totalHits = weaponHits + totalImpactHits;

  const saveRollsNormal = rollD6(normalHits, rng);
  const saveRollsRending = rollD6(rendingHits, rng);
  const saveRollsFracture = rollD6(fractureHits, rng);
  const saveRollsImpact = rollD6(impactHits, rng);
  const saveRollsHeavyImpact = rollD6(heavyImpactHits, rng);
  const rendingDefTarget = clampTarget(target.defense + 4 + (plan.coverBonus ? -1 : 0));
  const fractureDefTarget = clampTarget(plan.defenseTarget + 2);
  const impactDefTarget = clampTarget(target.defense);
  const heavyImpactDefTarget = clampTarget(target.defense + 1);

  let shredBonusWounds = 0;
  const evalSave = (raw: number, defTarget: number): number => {
    let roll = raw;
    if (plan.rerollDefense4to6 && roll >= 4 && roll >= defTarget) {
      roll = rollD6(1, rng)[0];
    } else if ((plan.poison || plan.rerollDefense6) && roll === 6) {
      roll = rollD6(1, rng)[0];
    }
    let w = roll < defTarget ? 1 : 0;
    if (plan.shred && roll === 1) {
      w += 1;
      shredBonusWounds += 1;
    }
    return w;
  };

  let weaponFailedSaves = 0;
  for (const r of saveRollsNormal) weaponFailedSaves += evalSave(r, plan.defenseTarget);
  for (const r of saveRollsRending) weaponFailedSaves += evalSave(r, rendingDefTarget);
  for (const r of saveRollsFracture) weaponFailedSaves += evalSave(r, fractureDefTarget);

  let impactFailedSaves = 0;
  for (const r of saveRollsImpact) if (r < impactDefTarget) impactFailedSaves++;
  for (const r of saveRollsHeavyImpact) if (r < heavyImpactDefTarget) impactFailedSaves++;

  const failedSaves = weaponFailedSaves + impactFailedSaves;

  let regenRolls: number[] | undefined;
  let finalWeaponWounds = weaponFailedSaves;
  let finalImpactWounds = impactFailedSaves;
  if (plan.targetRegeneration && failedSaves > 0) {
    regenRolls = rollD6(failedSaves, rng);
    const savedW = regenRolls.slice(0, weaponFailedSaves).filter((r) => r >= 5).length;
    const savedI = regenRolls.slice(weaponFailedSaves).filter((r) => r >= 5).length;
    finalWeaponWounds = Math.max(0, weaponFailedSaves - savedW);
    finalImpactWounds = Math.max(0, impactFailedSaves - savedI);
  } else if (plan.targetProtected && failedSaves > 0) {
    regenRolls = rollD6(failedSaves, rng);
    const savedW = regenRolls.slice(0, weaponFailedSaves).filter((r) => r >= 6).length;
    const savedI = regenRolls.slice(weaponFailedSaves).filter((r) => r >= 6).length;
    finalWeaponWounds = Math.max(0, weaponFailedSaves - savedW);
    finalImpactWounds = Math.max(0, impactFailedSaves - savedI);
  }
  const finalWounds = finalWeaponWounds + finalImpactWounds;

  // Apply Impact wounds (always 1 dmg each, no weapon Deadly) and weapon wounds (with weapon Deadly)
  const impRes =
    finalImpactWounds > 0
      ? applyWoundsToUnit(target, finalImpactWounds, 1)
      : { modelsKilled: 0, moraleTestNeeded: false };
  const wepRes =
    finalWeaponWounds > 0
      ? applyWoundsToUnit(target, finalWeaponWounds, plan.deadly > 0 ? plan.deadly : 1)
      : { modelsKilled: 0, moraleTestNeeded: false };
  const modelsKilled = impRes.modelsKilled + wepRes.modelsKilled;
  const moraleTestNeeded = impRes.moraleTestNeeded || wepRes.moraleTestNeeded;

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
  const shredNote = shredBonusWounds > 0 ? ` (w tym +${shredBonusWounds} ze Shred)` : '';
  const impactLabel = `${plan.heavyImpact ? 'Heavy Impact' : 'Impact'}(${plan.impact})`;
  const impactDef = plan.heavyImpact ? heavyImpactDefTarget : impactDefTarget;
  const impactNote =
    plan.impact > 0
      ? ` + ${impactLabel}: ${totalImpactHits} trafień [D${impactDef}+] → ${impactFailedSaves} ran`
      : '';
  const summary =
    plan.totalAttacks === 0 && plan.impact > 0
      ? `${plan.weaponName}: ${plan.impact} kości (2+) → ${totalImpactHits} trafień → ${impactFailedSaves} nieudanych obron [D${impactDef}+]${
          plan.targetRegeneration ? ` → po Regen: ${finalWounds} ran` : ''
        } → ${damageTail}.`
      : `${plan.weaponName}: ${plan.totalAttacks} kości (${plan.hitTarget}+) → ${weaponHits} trafień${bonusHitNote} → ${weaponFailedSaves} nieudanych obron${shredNote} [${defExplain}]${impactNote}${
          plan.targetRegeneration ? ` → po Regen: ${finalWounds} ran` : ''
        } → ${damageTail}.`;

  return {
    hits: totalHits,
    woundsAfterSaves: failedSaves,
    woundsAfterRegen: finalWounds,
    modelsKilled,
    moraleTestNeeded,
    hitRolls,
    saveRolls: [
      ...saveRollsNormal,
      ...saveRollsRending,
      ...saveRollsFracture,
      ...saveRollsImpact,
      ...saveRollsHeavyImpact,
    ],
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
