import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runAiActivation, scoreTargetForWeapon } from '../src/ai.ts';
import {
  buildAttackPlan,
  canUnitUseWeapon,
  getEffectiveWeaponCount,
  healUnitOneWound,
  resolveAutoAttack,
  resolveDangerousTerrainTest,
  resolveManualAttack,
  resolveMeleeCounterAttack,
  resolveMoraleTest,
} from '../src/combat.ts';
import {
  advanceToNextRound,
  autoLoadAiTransports,
  canUnitEmbarkIn,
  disembarkUnitFromTransport,
  embarkUnitInTransport,
  evictUnitFromBlocking,
  getTransportUsedSlots,
  getUnitTransportSlots,
  moveUnitOrModel,
  pullBackAfterMelee,
  updateObjectiveOwnership,
} from '../src/engine.ts';
import {
  checkUnitCoherency,
  circleIntersectsTerrain,
  computePathDistance,
  distBaseToBase,
  evaluateModelLOS,
  evaluateUnitLOS,
  findPathAvoidingBlocking,
} from '../src/geometry.ts';
import { detectScaleFromRoster, parseRosterToUnits, parseWeaponsLine } from '../src/parser.ts';
import { DEMO_FULL_PLAYER, DEMO_SKIRMISH_AI, DEMO_SKIRMISH_PLAYER } from '../src/presets.ts';
import {
  TERRAIN_THEMES,
  createDefaultObjectives,
  deployUnitsInZones,
  generateBalancedTerrain,
  generateThemedTerrain,
  sampleDeploymentPoint,
} from '../src/terrain.ts';
import type { TabletopState, TerrainPiece } from '../src/types.ts';

describe('geometry 2D & LOS', () => {
  it('oblicza odleglosc base-to-base miedzy podstawkami', () => {
    const a = { x: 10, y: 10, radius: 1 };
    const b = { x: 15, y: 10, radius: 1 };
    assert.equal(distBaseToBase(a, b), 3);
  });

  it('wykrywa LOS: clear, cover i blocked dla roznych terenow', () => {
    const shooter = { id: 's', x: 5, y: 20, radius: 0.6 };
    const target = { id: 't', x: 25, y: 20, radius: 0.6 };

    assert.equal(evaluateModelLOS(shooter, target, []).status, 'clear');

    const coverWall: TerrainPiece = {
      id: 'c1',
      name: 'Barykada',
      kind: 'cover',
      x: 15,
      y: 20,
      w: 2,
      h: 6,
      angle: 0,
    };
    assert.equal(evaluateModelLOS(shooter, target, [coverWall]).status, 'cover');

    const blockingWall: TerrainPiece = {
      id: 'b1',
      name: 'Bunkier',
      kind: 'blocking',
      x: 15,
      y: 20,
      w: 4,
      h: 8,
      angle: 15,
    };
    assert.equal(evaluateModelLOS(shooter, target, [blockingWall]).status, 'blocked');
  });

  it('omija sciane Blocking przy pomocy A*', () => {
    const wall: TerrainPiece = {
      id: 'w1',
      name: 'Mur',
      kind: 'blocking',
      x: 20,
      y: 20,
      w: 3,
      h: 12,
      angle: 0,
    };
    const path = findPathAvoidingBlocking(
      { x: 14, y: 20 },
      { x: 26, y: 20 },
      25,
      0.65,
      [wall],
      48,
      48,
    );
    assert.ok(path.length >= 3, 'Sciezka powinna obejsc sciane przez punkty posrednie');
    const last = path[path.length - 1];
    assert.ok(last.x > 20, 'Koniec sciezki powinien znalezc sie za sciana');

    // Distance around a Blocking wall is longer than straight-line for infantry, but equal for Flying!
    const walkingDist = computePathDistance({ x: 14, y: 20 }, { x: 26, y: 20 }, 0.65, [wall], 48, 48, false);
    const flyingDist = computePathDistance({ x: 14, y: 20 }, { x: 26, y: 20 }, 0.65, [wall], 48, 48, true);
    assert.equal(flyingDist, 12);
    assert.ok(walkingDist > 13, `Obejście ściany powinno być dłuższe niż 12" w linii prostej (wyszło ${walkingDist.toFixed(1)}")`);

    // Space Hulk hull bulkhead ('Kadłub') blocks even Flying units (no flying through sealed ship walls!)
    const hull: TerrainPiece = {
      id: 'h1',
      name: 'Kadłub',
      kind: 'blocking',
      shape: 'rect',
      traits: ['impassable', 'sight_blocking'],
      x: 20,
      y: 20,
      w: 3,
      h: 12,
      angle: 0,
    };
    const flyingHullDist = computePathDistance({ x: 14, y: 20 }, { x: 26, y: 20 }, 0.65, [hull], 48, 48, true);
    assert.ok(flyingHullDist > 13, `Flying nie może przelatywać przez Kadłub Space Hulk (wyszło ${flyingHullDist.toFixed(1)}")`);
    const flyingHullPath = findPathAvoidingBlocking({ x: 14, y: 20 }, { x: 26, y: 20 }, 25, 0.65, [hull], 48, 48, true);
    assert.ok(flyingHullPath.length >= 3, 'Flying w Space Hulk musi obejść Kadłub korytarzem');
  });
});

describe('parser ArmyForge & coherency', () => {
  it('wykrywa skale skirmish/full oraz parsuje bronie z zasiegiem, AP, Blast i Deadly', () => {
    assert.equal(detectScaleFromRoster(DEMO_SKIRMISH_PLAYER), 'skirmish');
    assert.equal(detectScaleFromRoster(DEMO_FULL_PLAYER), 'full');

    const weapons = parseWeaponsLine(
      '8x Battle Rifle (24", A1), 2x Rocket Launcher (24", A1, AP(2), Deadly(3))',
      'u1',
    );
    assert.equal(weapons.length, 2);
    assert.equal(weapons[0].count, 8);
    assert.equal(weapons[0].range, 24);
    assert.equal(weapons[1].ap, 2);
    assert.equal(weapons[1].deadly, 3);

    // Joined to: Hero + Squad merged into a single unit with Hero model (Tough 3) at the end
    const joinedRoster = `++ Human Inquisition (v3.6.1) [GF 315pts] [1 Unit] ++
Inquisitor [1] Q3+ D3+ | 105pts | Hero, Tough(3), Inquisitorial Agent
Hand Weapon (A1), Burst Battle Rifle (24", A3)
| Joined to:
Breacher Guard [10] Q5+ D5+ | 210pts | 10x Inquisitorial Agent
7x Battle Rifle (24", A1), 9x Strike (A1), 2x Heavy Machinegun (30", A3, AP(1)), Sgt. Pistol (12", A1, Assault), Sgt. Hand Weapon (A1)`;
    const parsed = parseRosterToUnits(joinedRoster, 'player', 'full', 72, 48);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].name, 'Inquisitor + Breacher Guard');
    assert.equal(parsed[0].models.length, 11);
    assert.equal(parsed[0].points, 315);
    assert.equal(parsed[0].models[10].label, 'H');
    assert.equal(parsed[0].models[10].maxWounds, 3);
  });

  it('tworzy spojna formacje modeli i przesuwa caly oddzial razem lub 1 model osobno', () => {
    const units = parseRosterToUnits(DEMO_FULL_PLAYER, 'player', 'full', 72, 48);
    const sisters = units.find((u) => u.name === 'Warrior Sisters')!;
    assert.equal(sisters.models.length, 5);
    assert.equal(checkUnitCoherency(sisters).coherent, true);

    const beforeX = sisters.models.map((m) => m.x);
    moveUnitOrModel(sisters, null, 3, -2, [], 72, 48);
    for (let i = 0; i < sisters.models.length; i++) {
      assert.ok(Math.abs(sisters.models[i].x - (beforeX[i] + 3)) < 0.05);
    }

    // Dragging a single model onto a teammate inside the same unit must NOT overlap bases
    const m0 = sisters.models[0];
    const m1 = sisters.models[1];
    moveUnitOrModel(sisters, m0.id, m1.x - m0.x, m1.y - m0.y, [], 72, 48, 12, [sisters]);
    const intraDist = Math.hypot(m0.x - m1.x, m0.y - m1.y);
    assert.ok(
      intraDist >= m0.radius + m1.radius - 0.02,
      `Teammate bases must not overlap (dist=${intraDist})`,
    );

    // Move a single model far away -> breaks coherency
    moveUnitOrModel(sisters, sisters.models[0].id, 0, -6, [], 72, 48);
    assert.equal(checkUnitCoherency(sisters).coherent, false);

    // Dragging the whole unit again automatically re-glues models back into coherent formation
    for (let step = 0; step < 6; step++) {
      moveUnitOrModel(sisters, null, 0, -0.5, [], 72, 48);
    }
    assert.equal(checkUnitCoherency(sisters).coherent, true);
  });
});

describe('combat engine & AI', () => {
  it('uwzglednia Cover (+1 Def), AP oraz obsluguje rzuty Auto i Reczne (Manual)', () => {
    const playerUnits = parseRosterToUnits(DEMO_SKIRMISH_PLAYER, 'player', 'skirmish', 48, 48);
    const aiUnits = parseRosterToUnits(DEMO_SKIRMISH_AI, 'ai', 'skirmish', 48, 48);
    const shooter = playerUnits.find((u) => u.name === 'Warrior Sister')!; // 1x 24" Battle Rifle (A2), Devout
    const target = aiUnits.find((u) => u.name === 'Jump Pack Orc')!; // 1x D5+ Tough(3)
    for (const m of shooter.models) {
      m.x = 10;
      m.y = 24;
    }
    for (const m of target.models) {
      m.x = 24;
      m.y = 24;
    }

    const coverTerrain: TerrainPiece = {
      id: 'cov',
      name: 'Murek',
      kind: 'cover',
      x: 17,
      y: 24,
      w: 2,
      h: 6,
      angle: 0,
    };

    const plan = buildAttackPlan(shooter, target, shooter.weapons[0], [coverTerrain]);
    assert.equal(plan.coverBonus, true);
    assert.equal(plan.defenseTarget, 4); // D5+ improved by Cover to 4+

    // Deterministic auto roll: rolls 6 for first hit (+1 extra hit from Devout = 2 hits) and 1 for remaining/saves
    let call = 0;
    const riggedRng = () => (call++ === 0 ? 0.99 : 0.01);
    const autoRes = resolveAutoAttack(plan, target, riggedRng);
    assert.equal(autoRes.hits, 2);
    assert.equal(target.models[0].wounds, 2);
    assert.equal(autoRes.modelsKilled, 0); // Jump Pack Orc has Tough(3) in GFF v3.6.1

    // Manual roll on Orc Leader (Tough 9)
    const boss = aiUnits[0];
    const bossPlan = buildAttackPlan(shooter, boss, shooter.weapons[0], []);
    const manRes = resolveManualAttack(bossPlan, boss, 2, 2, 0);
    assert.equal(boss.models[0].wounds, 2);
    assert.equal(manRes.modelsKilled, 0);
  });

  it('przejmuje znaczniki w promieniu 3" i pozwala AI wykonac autonomiczna aktywacje', () => {
    const terrains = generateBalancedTerrain('skirmish', () => 0.5);
    const objectives = createDefaultObjectives('skirmish');
    const playerUnits = parseRosterToUnits(DEMO_SKIRMISH_PLAYER, 'player', 'skirmish', 48, 48);
    const aiUnits = parseRosterToUnits(DEMO_SKIRMISH_AI, 'ai', 'skirmish', 48, 48);

    // Place a player unit right on objective #1 -> seized by player
    playerUnits[0].models[0].x = objectives[0].x;
    playerUnits[0].models[0].y = objectives[0].y;
    updateObjectiveOwnership(objectives, [...playerUnits, ...aiUnits]);
    assert.equal(objectives[0].owner, 'player');

    // Sticky control: player leaves objective #1 -> remains player's!
    playerUnits[0].models[0].x = 40;
    playerUnits[0].models[0].y = 40;
    updateObjectiveOwnership(objectives, [...playerUnits, ...aiUnits]);
    assert.equal(objectives[0].owner, 'player');

    // Contested: both player and AI within 3" -> becomes neutral!
    playerUnits[0].models[0].x = objectives[0].x - 1;
    playerUnits[0].models[0].y = objectives[0].y;
    aiUnits[0].models[0].x = objectives[0].x + 1;
    aiUnits[0].models[0].y = objectives[0].y;
    updateObjectiveOwnership(objectives, [...playerUnits, ...aiUnits]);
    assert.equal(objectives[0].owner, 'neutral');

    // Move AI back out for the AI activation test
    aiUnits[0].models[0].x = 10;
    aiUnits[0].models[0].y = 6;

    const state: TabletopState = {
      phase: 'play',
      scale: 'skirmish',
      tableWidth: 48,
      tableHeight: 48,
      round: 1,
      maxRounds: 4,
      turnSide: 'ai',
      rollMode: 'auto',
      dragMode: 'unit',
      playerRosterRaw: DEMO_SKIRMISH_PLAYER,
      aiRosterRaw: DEMO_SKIRMISH_AI,
      terrains,
      objectives,
      units: [...playerUnits, ...aiUnits],
      selectedUnitId: playerUnits[0].id,
      selectedModelId: null,
      targetUnitId: aiUnits[1].id, // stale player target (an AI unit) before AI activates!
      selectedWeaponId: null,
      selectedTerrainId: null,
      showRanges: true,
      showLos: true,
      measureMode: false,
      log: [],
    };

    const aiRes = runAiActivation(state, () => 0.5);
    assert.ok(aiRes);
    assert.ok(aiRes.movedPath.length >= 1);
    const movedUnit = state.units.find((u) => u.id === aiRes.unitId);
    assert.equal(movedUnit?.activity, 'activated');
    if (state.targetUnitId) {
      const tgt = state.units.find((u) => u.id === state.targetUnitId);
      assert.equal(tgt?.side, 'player', 'AI nigdy nie moze miec jako celu innego modelu AI');
    }
  });

  it('pozwala uzyc wielu broni tego samego typu w aktywacji, ale blokuje powtorke, mieszanie typow i activated', () => {
    const units = parseRosterToUnits(DEMO_FULL_PLAYER, 'player', 'full', 72, 48);
    const tank = units.find((u) => u.name === 'Battle Tank')!; // Battle Cannon + Hull Heavy Flamer + Sponson Heavy Flamers + Overrun
    const [rifle, flamer, , strike] = tank.weapons;

    assert.equal(canUnitUseWeapon(tank, rifle).ok, true);
    tank.usedWeaponIds.push(rifle.id);
    tank.attackKindUsed = 'ranged';

    assert.equal(canUnitUseWeapon(tank, rifle).ok, false); // already used
    assert.equal(canUnitUseWeapon(tank, flamer).ok, true); // second ranged weapon allowed
    assert.equal(canUnitUseWeapon(tank, strike).ok, false); // melee blocked after shooting

    tank.activity = 'activated';
    assert.equal(canUnitUseWeapon(tank, flamer).ok, false); // hard lock after activation

    // Rush (> 8" Fast Advance) blocks shooting, but allows melee (Charge)
    tank.activity = 'active';
    tank.usedWeaponIds = [];
    tank.attackKindUsed = null;
    moveUnitOrModel(tank, null, 0, -11, [], 72, 48, 16);
    assert.equal(canUnitUseWeapon(tank, rifle, []).ok, false);
    assert.equal(canUnitUseWeapon(tank, strike, []).ok, true);

    // Hard movement cap: trying to drag 30" further still clamps at 12" from start
    moveUnitOrModel(tank, null, 0, -30, [], 72, 48, 12);
    const maxMoved = Math.max(
      ...tank.models.map((m) => Math.hypot(m.x - m.startX, m.y - m.startY)),
    );
    assert.ok(maxMoved <= 12.05, `Expected <= 12", got ${maxMoved}`);
  });

  it('priorytet celow AI: AP/Deadly celuje w Tough/ciężki pancerz, a Blast w liczny oddzial', () => {
    const units = parseRosterToUnits(DEMO_FULL_PLAYER, 'player', 'full', 72, 48);
    const sisters5 = units.find((u) => u.name === 'Warrior Sisters')!; // 5 models, D4+, Tough 1
    const walker = units.find((u) => u.name === 'Battle Tank')!; // 1 model, D2+, Tough 12
    const clearLos = {
      status: 'clear' as const,
      minDistance: 18,
      shootersWithLos: 1,
      totalAliveShooters: 1,
      coverApplies: false,
      rays: [],
    };

    const rocket = parseWeaponsLine('1x Rocket Launcher (24", A1, AP(2), Deadly(3))', 'x')[0];
    assert.ok(
      scoreTargetForWeapon(walker, rocket, clearLos, []) >
        scoreTargetForWeapon(sisters5, rocket, clearLos, []),
    );

    const flamer = parseWeaponsLine('1x Heavy Flamer (12", A1, Blast(3))', 'x')[0];
    assert.ok(
      scoreTargetForWeapon(sisters5, flamer, clearLos, []) >
        scoreTargetForWeapon(walker, flamer, clearLos, []),
    );

    // Manual heal test
    walker.models[0].wounds = 4;
    assert.equal(healUnitOneWound(walker), true);
    assert.equal(walker.models[0].wounds, 3);
  });

  it('AI podchodzi (Advance) by wejsc w zasieg krotszej broni 12" mimo ze ma bron 30", a z Assault szarzuje i uzywa obu broni', () => {
    const mixedAi = parseRosterToUnits(
      `Mixed Squad [2] Q4+ D4+ | 100pts | Relentless\n1x Sniper (30", A1), 1x Flamer (12", A3), 2x Strike (A1)`,
      'ai',
      'skirmish',
      48,
      48,
    )[0];
    const targetPlayer = parseRosterToUnits(
      `Target [1] Q4+ D4+ | 50pts | Tough(6)\nRifle (24", A1)`,
      'player',
      'skirmish',
      48,
      48,
    )[0];
    // Place 13" apart (base-to-base ~13"): Sniper 30" is in range, Flamer 12" needs Advance!
    mixedAi.models[0].x = 20;
    mixedAi.models[0].y = 10;
    mixedAi.models[1].x = 21.5;
    mixedAi.models[1].y = 10;
    targetPlayer.models[0].x = 20;
    targetPlayer.models[0].y = 24.5;

    const st1: TabletopState = {
      phase: 'play',
      scale: 'skirmish',
      tableWidth: 48,
      tableHeight: 48,
      round: 1,
      maxRounds: 4,
      turnSide: 'ai',
      rollMode: 'auto',
      dragMode: 'unit',
      playerRosterRaw: '',
      aiRosterRaw: '',
      terrains: [],
      objectives: [],
      units: [mixedAi, targetPlayer],
      selectedUnitId: null,
      selectedModelId: null,
      targetUnitId: null,
      selectedWeaponId: null,
      selectedTerrainId: null,
      showRanges: true,
      showLos: true,
      measureMode: false,
      log: [],
    };

    const res1 = runAiActivation(st1, () => 0.9);
    assert.equal(res1?.action, 'advance', 'AI powinno podejsc, aby odpalic tez krotsza bron 12"');
    assert.equal(mixedAi.usedWeaponIds.length, 2, 'Obie bronie strzeleckie (30" i 12") powinny wystrzelic');

    // Assault + Melee unit within charge range -> always Charge and use BOTH weapons
    const assaultAi = parseRosterToUnits(
      `Assault Orc [1] Q4+ D4+ | 60pts |\nAssault Pistol (12", A2, Assault), Choppa (A2)`,
      'ai',
      'skirmish',
      48,
      48,
    )[0];
    assaultAi.models[0].x = 20;
    assaultAi.models[0].y = 16;
    targetPlayer.models[0].wounds = 0;
    targetPlayer.models[0].alive = true;
    targetPlayer.activity = 'ready';

    const st2: TabletopState = { ...st1, units: [assaultAi, targetPlayer] };
    const res2 = runAiActivation(st2, () => 0.9);
    assert.equal(res2?.action, 'charge', 'Jednostka z bronia Assault w zasiegu szarzy powinna szarzowac');
    assert.equal(assaultAi.usedWeaponIds.length, 2, 'Powinna zaatakowac bronia Assault i bronia wrecz');
    assert.equal(assaultAi.fatigued, true, 'Szarza powinna nalozyc Fatigued na atakujacego');
  });

  it('modele z roznych oddzialow nie nachodza na siebie, a kontratak wrecz naklada Fatigued (6+)', () => {
    const u1 = parseRosterToUnits(
      `Charger [1] Q4+ D4+ | 60pts | Tough(6)\nSword (A2), Pistol (12", A1), Assault Gun (12", A1, Assault)`,
      'player',
      'skirmish',
      48,
      48,
    )[0];
    const u2 = parseRosterToUnits(
      `Defender [1] Q4+ D4+ | 60pts | Tough(6)\nAxe (A2)`,
      'ai',
      'skirmish',
      48,
      48,
    )[0];
    u1.models[0].x = 20;
    u1.models[0].y = 20;
    u1.models[0].startX = 20;
    u1.models[0].startY = 20;
    u2.models[0].x = 23;
    u2.models[0].y = 20;

    // Trying to drag u1 right onto u2's center stops at base-to-base contact (no overlap!)
    moveUnitOrModel(u1, null, 3, 0, [], 48, 48, 12, [u1, u2]);
    const centerDist = Math.hypot(u1.models[0].x - u2.models[0].x, u1.models[0].y - u2.models[0].y);
    assert.ok(
      centerDist >= u1.models[0].radius + u2.models[0].radius - 0.01,
      `Bases must not overlap (dist=${centerDist})`,
    );

    // During Charge, normal ranged Pistol is blocked, but Assault Gun is allowed — and firing Assault first does NOT block Sword!
    u1.currentAction = 'charge';
    assert.equal(canUnitUseWeapon(u1, u1.weapons[1], []).ok, false); // Pistol
    assert.equal(canUnitUseWeapon(u1, u1.weapons[2], []).ok, true); // Assault Gun
    u1.usedWeaponIds.push(u1.weapons[2].id); // fired Assault Gun (does NOT set attackKindUsed='ranged')
    assert.equal(canUnitUseWeapon(u1, u1.weapons[0], []).ok, true); // Sword still allowed!

    // Counter-attack strikes back and marks defender as Fatigued -> next melee hits only on 6+
    const counter = resolveMeleeCounterAttack(u2, u1, [], () => 0.9);
    assert.ok(counter && counter.summaries.length === 1);
    assert.equal(u2.fatigued, true);
    const fatiguedPlan = buildAttackPlan(u2, u1, u2.weapons[0], []);
    assert.equal(fatiguedPlan.hitTarget, 6);

    // OPR 1" melee separation: charger pulls back 1" from defender if both survive
    const distBeforePull = distBaseToBase(u1.models[0], u2.models[0]);
    pullBackAfterMelee(u1, u2, [], 48, 48, [u1, u2]);
    const distAfterPull = distBaseToBase(u1.models[0], u2.models[0]);
    assert.ok(distAfterPull >= distBeforePull + 0.9, `Expected >= 1" pullback, got ${distAfterPull - distBeforePull}`);

    // Flying model can pass over Blocking terrain during drag, but cannot end its move on it
    const flyer = parseRosterToUnits(
      `Flyer [1] Q4+ D4+ | 60pts | Flying, Fast\nSword (A2)`,
      'player',
      'skirmish',
      48,
      48,
    )[0];
    const building: TerrainPiece = {
      id: 'bldg',
      name: 'Budynek',
      kind: 'blocking',
      x: 24,
      y: 24,
      w: 6,
      h: 4,
      angle: 0,
    };
    flyer.models[0].x = 24;
    flyer.models[0].y = 18;
    flyer.models[0].startX = 24;
    flyer.models[0].startY = 18;
    moveUnitOrModel(flyer, null, 0, 6, [building], 48, 48, 16, [flyer]);
    // Mid-drag it is over the building; when move ends, evictUnitFromBlocking pushes it off!
    evictUnitFromBlocking(flyer, [building], 48, 48, 16, [flyer]);
    assert.equal(
      circleIntersectsTerrain({ x: flyer.models[0].x, y: flyer.models[0].y }, flyer.models[0].radius, building),
      false,
      'Flying model must not end its move on Blocking terrain',
    );
  });

  it('utrata broni wraz ze strata modeli (najpierw najwiekszy mnoznik, bron specjalna na koncu) + Shaken + Morale', () => {
    const squad = parseRosterToUnits(
      `Warrior Sisters [10] Q4+ D4+ | 240pts |\n8x Battle Rifle (24", A1), 2x Heavy Flamer (12", A1, Blast(3)), 10x Strike (A1)`,
      'player',
      'full',
      72,
      48,
    )[0];
    const [rifle, flamer, strike] = squad.weapons;

    // 10 alive -> 8 rifles, 2 flamers, 10 strikes
    assert.equal(getEffectiveWeaponCount(squad, rifle), 8);
    assert.equal(getEffectiveWeaponCount(squad, flamer), 2);
    assert.equal(getEffectiveWeaponCount(squad, strike), 10);

    // Lose 6 models (4 alive) -> lose 6 rifles & 6 strikes, keep both flamers!
    for (let i = 0; i < 6; i++) squad.models[i].alive = false;
    assert.equal(getEffectiveWeaponCount(squad, rifle), 2);
    assert.equal(getEffectiveWeaponCount(squad, flamer), 2);
    assert.equal(getEffectiveWeaponCount(squad, strike), 4);

    // Lose 3 more models (1 alive) -> 0 rifles, 1 flamer, 1 strike!
    for (let i = 6; i < 9; i++) squad.models[i].alive = false;
    assert.equal(getEffectiveWeaponCount(squad, rifle), 0);
    assert.equal(getEffectiveWeaponCount(squad, flamer), 1);
    assert.equal(getEffectiveWeaponCount(squad, strike), 1);

    // Failed shooting morale test -> Shaken (blocks weapon usage)
    const shootMorale = resolveMoraleTest(squad, 'shooting', () => 0.01);
    assert.equal(shootMorale.passed, false);
    assert.equal(squad.morale, 'shaken');
    assert.equal(canUnitUseWeapon(squad, flamer, []).ok, false);

    // Failed melee morale test at <= 50% strength -> Routed (destroyed)
    squad.morale = 'normal';
    const meleeMorale = resolveMoraleTest(squad, 'melee', () => 0.01);
    assert.equal(meleeMorale.routed, true);
    assert.equal(squad.activity, 'destroyed');
  });

  it('AI rozklada oddzialy na rozne wolne znaczniki (anty-korek) i zachowuje kohezje bez nakladania', () => {
    const ai1 = parseRosterToUnits(`Squad A [5] Q4+ D4+ | 100pts |\n5x Pistol (12", A1), 5x Strike (A1)`, 'ai', 'skirmish', 48, 48)[0];
    const ai2 = parseRosterToUnits(`Squad B [5] Q4+ D4+ | 100pts |\n5x Pistol (12", A1), 5x Strike (A1)`, 'ai', 'skirmish', 48, 48)[0];
    ai2.id = 'ai-u2';
    for (const m of ai2.models) m.id = `ai2-${m.id}`;

    const obj1 = { id: 1, x: 24, y: 14, owner: 'neutral' as const };
    const obj2 = { id: 2, x: 34, y: 14, owner: 'neutral' as const };
    // Place ai1 already on obj1; ai2 starts nearby -> ai2 should go to obj2 instead of piling onto obj1!
    for (let i = 0; i < ai1.models.length; i++) {
      ai1.models[i].x = obj1.x + (i - 2) * 1.4;
      ai1.models[i].y = obj1.y;
    }
    ai1.activity = 'activated';
    for (let i = 0; i < ai2.models.length; i++) {
      ai2.models[i].x = 24 + (i - 2) * 1.4;
      ai2.models[i].y = 6;
      ai2.models[i].startX = ai2.models[i].x;
      ai2.models[i].startY = ai2.models[i].y;
    }

    const st: TabletopState = {
      phase: 'play',
      scale: 'skirmish',
      tableWidth: 48,
      tableHeight: 48,
      round: 1,
      maxRounds: 4,
      turnSide: 'ai',
      rollMode: 'auto',
      dragMode: 'unit',
      playerRosterRaw: '',
      aiRosterRaw: '',
      terrains: [],
      objectives: [obj1, obj2],
      units: [ai1, ai2],
      selectedUnitId: null,
      selectedModelId: null,
      targetUnitId: null,
      selectedWeaponId: null,
      selectedTerrainId: null,
      showRanges: true,
      showLos: true,
      measureMode: false,
      log: [],
    };

    const res = runAiActivation(st, () => 0.1);
    assert.ok(res?.summary.includes('znacznik #2'), `Expected AI to pick unoccupied objective #2, got: ${res?.summary}`);
    assert.equal(checkUnitCoherency(ai2).coherent, true);
  });

  it('wielocechowe tereny OPR v3.6: Okop (cover_inside), Gesty Las (dense+circle), Blast ignoruje Cover, Dangerous Test i 6 stolow', () => {
    const shooter = { id: 's', x: 5, y: 20, radius: 0.6 };
    const behindTrench = { id: 't1', x: 25, y: 20, radius: 0.6 };
    const insideTrench = { id: 't2', x: 15, y: 20, radius: 0.6 };

    const trench: TerrainPiece = {
      id: 'tr1',
      name: 'Okop',
      kind: 'cover',
      shape: 'rect',
      traits: ['cover_inside'],
      x: 15,
      y: 20,
      w: 4,
      h: 8,
      angle: 0,
    };
    // Standing BEHIND trench does NOT get cover; standing INSIDE trench DOES get cover!
    assert.equal(evaluateModelLOS(shooter, behindTrench, [trench]).status, 'clear');
    assert.equal(evaluateModelLOS(shooter, insideTrench, [trench]).status, 'cover');

    // Dense circular forest: shooting THROUGH blocks LOS, shooting INTO gives Cover!
    const forest: TerrainPiece = {
      id: 'for1',
      name: 'Gęsta Dżungla',
      kind: 'difficult',
      shape: 'circle',
      traits: ['difficult', 'cover', 'dense'],
      x: 15,
      y: 20,
      w: 6,
      h: 6,
      angle: 0,
    };
    assert.equal(evaluateModelLOS(shooter, behindTrench, [forest]).status, 'blocked');
    assert.equal(evaluateModelLOS(shooter, insideTrench, [forest]).status, 'cover');
    // Shooting OUT of Cover (standing inside or hugging edge) must NOT grant Cover to target outside!
    const shooterInForest = { id: 'sf', x: 15, y: 20, radius: 0.6 };
    const openTarget = { id: 'ot', x: 26, y: 20, radius: 0.6 };
    assert.equal(evaluateModelLOS(shooterInForest, openTarget, [forest]).status, 'clear');

    // Asymmetric corner peeking behind Sight Blocker (<50% base visible = Cover!):
    // VE peeks around right edge of wall (x=20.0, right edge of wall at x=20.1); DA stands in open at (20.4, 5)
    const cornerWall: TerrainPiece = {
      id: 'cw',
      name: 'Ściana',
      kind: 'blocking',
      shape: 'rect',
      traits: ['impassable', 'sight_blocking'],
      x: 16,
      y: 18,
      w: 8.2, // right edge at x = 20.1
      h: 2,
      angle: 0,
    };
    const vePeeking = { id: 've', x: 20.0, y: 20, radius: 0.78 };
    const daOpen = { id: 'da', x: 20.5, y: 5, radius: 0.78 };
    assert.equal(evaluateModelLOS(vePeeking, daOpen, [cornerWall]).status, 'clear', 'VE widzi calego DA -> CLEAR');
    assert.equal(evaluateModelLOS(daOpen, vePeeking, [cornerWall]).status, 'cover', 'DA widzi <50% VE za rogiem -> COVER');

    // Multi-model squad majority behind Sight Blocker (5 of 7 models hidden behind wall, 2 peeking) -> Cover (+1 Def)!
    const onis = parseRosterToUnits(`ONIs [3] Q3+ D3+ | 200pts | Tough(3)\n3x Dual Gun-Fists (24", A3)`, 'ai', 'full', 72, 48)[0];
    const sisters = parseRosterToUnits(`Assault Sisters [7] Q4+ D4+ | 180pts |\n7x Pistol (12", A1)`, 'player', 'full', 72, 48)[0];
    onis.models[0].x = 24; onis.models[0].y = 10;
    onis.models[1].x = 25.5; onis.models[1].y = 10;
    onis.models[2].x = 27; onis.models[2].y = 10;
    const bastionWall: TerrainPiece = {
      id: 'bw',
      name: 'Ściana Ruin',
      kind: 'blocking',
      shape: 'rect',
      traits: ['impassable', 'sight_blocking'],
      x: 20,
      y: 26,
      w: 8, // right edge at x = 24
      h: 2,
      angle: 0,
    };
    // 5 models behind bastionWall (x = 18..22.5), 2 models peeking right of wall (x = 25.5)
    sisters.models[0].x = 18; sisters.models[0].y = 32;
    sisters.models[1].x = 19.5; sisters.models[1].y = 32;
    sisters.models[2].x = 21; sisters.models[2].y = 32;
    sisters.models[3].x = 19; sisters.models[3].y = 33.5;
    sisters.models[4].x = 21; sisters.models[4].y = 33.5;
    sisters.models[5].x = 25.5; sisters.models[5].y = 31.5;
    sisters.models[6].x = 25.5; sisters.models[6].y = 33;
    const squadLos = evaluateUnitLOS(onis, sisters, [bastionWall], 24);
    assert.equal(squadLos.status, 'cover', 'Wiekszosc oddzialu (5/7) za sciana powinna dac Cover');
    assert.equal(squadLos.coverApplies, true);
    const squadPlan = buildAttackPlan(onis, sisters, onis.weapons[0], [bastionWall]);
    assert.equal(squadPlan.coverBonus, true);
    assert.equal(squadPlan.defenseTarget, 3, 'D4+ z Coverem powinno dac 3+');

    // Blast(3) ignores Cover
    const flamerUnit = parseRosterToUnits(`Support [1] Q4+ D4+ | 60pts |\nFlamer (18", A1, Blast(3))`, 'player', 'skirmish', 48, 48)[0];
    const targetInForest = parseRosterToUnits(`Orc [1] Q4+ D5+ | 40pts | Tough(3)\nAxe (A1)`, 'ai', 'skirmish', 48, 48)[0];
    flamerUnit.models[0].x = 5;
    flamerUnit.models[0].y = 20;
    targetInForest.models[0].x = 15;
    targetInForest.models[0].y = 20;
    const blastPlan = buildAttackPlan(flamerUnit, targetInForest, flamerUnit.weapons[0], [forest]);
    assert.equal(blastPlan.coverBonus, false, 'Blast(X) must ignore Cover');

    // Dangerous Terrain test: rolls 1 die per remaining HP (3 dice for Tough 3), each 1 = 1 wound
    const dangerRes = resolveDangerousTerrainTest(targetInForest, 'Dangerous', () => 0.01);
    assert.ok(dangerRes && dangerRes.rolls.length === 3 && dangerRes.wounds === 3);
    assert.equal(targetInForest.activity, 'destroyed');

    // All 6 thematic tables & deployment layouts generate cleanly
    for (const th of TERRAIN_THEMES) {
      const pieces = generateThemedTerrain('full', th.id, () => 0.5);
      assert.ok(pieces.length >= 8, `Theme ${th.id} should have >= 8 pieces`);
    }
    const demoUnits = parseRosterToUnits(DEMO_SKIRMISH_PLAYER, 'player', 'skirmish', 48, 48);
    deployUnitsInZones(demoUnits, 'diagonal', [], 48, 48, () => 0.5);
    assert.ok(demoUnits.every((u) => u.models[0].x > 0 && u.models[0].y > 0));

    // Ferocious: unmodified 6 to hit against closest target deals +1 extra hit!
    const orcFerocious = parseRosterToUnits(`Orc [1] Q4+ D5+ | 40pts | Ferocious\nCarbine (18", A2)`, 'ai', 'skirmish', 48, 48)[0];
    const closeEnemy = parseRosterToUnits(`Close [1] Q4+ D4+ | 40pts | Tough(6)\nRifle (24", A1)`, 'player', 'skirmish', 48, 48)[0];
    const farEnemy = parseRosterToUnits(`Far [1] Q4+ D4+ | 40pts | Tough(6)\nRifle (24", A1)`, 'player', 'skirmish', 48, 48)[0];
    farEnemy.id = 'player-u2';
    orcFerocious.models[0].x = 10; orcFerocious.models[0].y = 10;
    closeEnemy.models[0].x = 16; closeEnemy.models[0].y = 10;
    farEnemy.models[0].x = 24; farEnemy.models[0].y = 10;

    const closePlan = buildAttackPlan(orcFerocious, closeEnemy, orcFerocious.weapons[0], [], [orcFerocious, closeEnemy, farEnemy]);
    const farPlan = buildAttackPlan(orcFerocious, farEnemy, orcFerocious.weapons[0], [], [orcFerocious, closeEnemy, farEnemy]);
    assert.equal(closePlan.extraHitOnSix, true, 'Ferocious powinno zadzialac przeciw najblizszemu celowi');
    assert.equal(farPlan.extraHitOnSix, false, 'Ferocious nie powinno zadzialac przeciw dalszemu celowi');
    const ferRes = resolveAutoAttack(closePlan, closeEnemy, () => 0.99); // rolls two 6s -> 2 + 2 = 4 hits!
    assert.equal(ferRes.hits, 4);

    // Piercing Charge (+1 AP when charging with melee or Assault) + Devout (+1 extra hit on 6 vs closest target)
    const bikers = parseRosterToUnits(
      `Biker Fanatics [6] Q5+ D5+ | 300pts | 6x Fast, 6x Fearless, Tough(3), 6x Devout, 6x Piercing Charge\n6x Assault Bike-Rifle (12", A2, Assault), 6x Chain-Sword (A1)`,
      'player',
      'full',
      72,
      48,
    )[0];
    const guard = parseRosterToUnits(
      `Royal Guard [5] Q4+ D4+ | 150pts | Regeneration\n5x Halberd (A1)`,
      'ai',
      'full',
      72,
      48,
    )[0];
    for (let i = 0; i < bikers.models.length; i++) {
      bikers.models[i].x = 20 + (i % 3) * 1.4;
      bikers.models[i].y = 20 + Math.floor(i / 3) * 1.4;
    }
    for (let i = 0; i < guard.models.length; i++) {
      guard.models[i].x = 20 + i * 1.2;
      guard.models[i].y = 23.2; // within 3" melee contact!
    }
    const assaultPlan = buildAttackPlan(bikers, guard, bikers.weapons[0], [], [bikers, guard]);
    assert.equal(assaultPlan.ap, 1, 'Piercing Charge powinno dac +1 AP na broni Assault w szarzy');
    assert.equal(assaultPlan.defenseTarget, 5, 'D4+ z AP(1) powinno dac 5+');
    assert.equal(assaultPlan.extraHitOnSix, true, 'Devout powinno dawac dodatkowe trafienie na 6');

    const swordPlan = buildAttackPlan(bikers, guard, bikers.weapons[1], [], [bikers, guard]);
    assert.equal(swordPlan.ap, 1, 'Piercing Charge powinno dac +1 AP na broni melee w szarzy');
    assert.equal(swordPlan.defenseTarget, 5);

    // Counter-attack by a Piercing Charge unit does NOT count as charging!
    const counterPlan = buildAttackPlan(bikers, guard, bikers.weapons[1], [], [bikers, guard], true);
    assert.equal(counterPlan.ap, 0, 'Kontratak nie jest szarza -> brak Piercing Charge');

    // Models from other living units block LOS (and fallen models do NOT block LOS)
    const shooterU = parseRosterToUnits(`Shooter [1] Q4+ D4+ | 50pts |\nRifle (24", A1)`, 'player', 'skirmish', 48, 48)[0];
    const targetU = parseRosterToUnits(`Target [1] Q4+ D4+ | 50pts |\nRifle (24", A1)`, 'ai', 'skirmish', 48, 48)[0];
    const blockerU = parseRosterToUnits(`Blocker [1] Q4+ D4+ | 50pts | Tough(6)\nAxe (A1)`, 'player', 'skirmish', 48, 48)[0];
    blockerU.id = 'player-blocker';
    shooterU.models[0].x = 10; shooterU.models[0].y = 20;
    targetU.models[0].x = 26; targetU.models[0].y = 20;
    blockerU.models[0].x = 18; blockerU.models[0].y = 20;
    blockerU.models[0].radius = 1.1; // large base right in the middle of the LOS ray
    assert.equal(
      evaluateUnitLOS(shooterU, targetU, [], 24, [shooterU, targetU, blockerU]).status,
      'blocked',
      'Zywy model innego oddzialu na linii strzalu powinien blokowac LOS',
    );
    // Destroyed unit (wreck/fallen) must NOT block LOS
    blockerU.models[0].alive = false;
    blockerU.activity = 'destroyed';
    assert.equal(
      evaluateUnitLOS(shooterU, targetU, [], 24, [shooterU, targetU, blockerU]).status,
      'clear',
      'Zniszczony model nie powinien blokowac LOS',
    );

    // Game ends cleanly after Round 4 (no Round 5, no double VP scoring)
    const endState: TabletopState = {
      phase: 'play',
      scale: 'skirmish',
      terrainTheme: 'balanced',
      deploymentLayout: 'top_bottom',
      tableWidth: 48,
      tableHeight: 48,
      round: 4,
      maxRounds: 4,
      turnSide: 'player',
      firstFinishedSide: null,
      playerVp: 3,
      aiVp: 1,
      rollMode: 'auto',
      dragMode: 'unit',
      playerRosterRaw: '',
      aiRosterRaw: '',
      terrains: [],
      objectives: [{ id: 1, x: 10, y: 20, owner: 'neutral' }],
      units: [shooterU, targetU],
      selectedUnitId: null,
      selectedModelId: null,
      targetUnitId: null,
      selectedWeaponId: null,
      selectedTerrainId: null,
      showRanges: true,
      showLos: true,
      measureMode: false,
      log: [],
    };
    const endMsg = advanceToNextRound(endState);
    assert.equal(endState.gameOver, true);
    assert.equal(endState.round, 4, 'Po 4. rundzie nie przechodzimy do Rundy 5');
    assert.equal(endState.playerVp, 4);
    assert.ok(endMsg.includes('Zwycięstwo Gracza'));
    // Calling advanceToNextRound again does NOT score extra VP
    advanceToNextRound(endState);
    assert.equal(endState.playerVp, 4);

    // Round 4 AI priority: pushes onto uncaptured objective in Round 4
    const r4Ai = parseRosterToUnits(`Orc Boy [1] Q5+ D5+ | 40pts |\nPistol (12", A1), Axe (A1)`, 'ai', 'skirmish', 48, 48)[0];
    const r4Player = parseRosterToUnits(`Sister [1] Q4+ D4+ | 40pts |\nRifle (24", A1)`, 'player', 'skirmish', 48, 48)[0];
    r4Ai.models[0].x = 20; r4Ai.models[0].y = 14;
    r4Player.models[0].x = 40; r4Player.models[0].y = 40;
    const r4State: TabletopState = {
      ...endState,
      round: 4,
      maxRounds: 4,
      gameOver: false,
      turnSide: 'ai',
      objectives: [{ id: 1, x: 20, y: 24, owner: 'neutral' }],
      units: [r4Ai, r4Player],
    };
    const r4Res = runAiActivation(r4State, () => 0.5);
    assert.ok(r4Res?.summary.includes('znacznik #1'), `R4 AI powinno isc po znacznik #1, otrzymano: ${r4Res?.summary}`);

    // Deployment zones >= 24" gap on 48x48 for corners (two top vs two bottom) & diagonal
    const aiCornerPts = [0, 1, 2, 3].map((i) => sampleDeploymentPoint('ai', 'corners', 48, 48, i, 4, () => 0.99));
    const plCornerPts = [0, 1, 2, 3].map((i) => sampleDeploymentPoint('player', 'corners', 48, 48, i, 4, () => 0.01));
    assert.ok(aiCornerPts.every((p) => p.y <= 12), 'AI narozniki musza miescic sie w gornych 12"');
    assert.ok(plCornerPts.every((p) => p.y >= 36), 'Gracz narozniki musza miescic sie w dolnych 12" (przerwa >= 24")');
  });

  it('Transport(X) OPR v3.6: pojemnosc (Tough 3 = 3 miejsca, Hero = 1), wsiadanie, synchronizacja ruchu, wysiadanie w 6" i auto-zaladunek AI', () => {
    const roster = `++ Sisters [GF 500pts] ++
APC [1] Q4+ D2+ | 180pts | Fast, Tough(6), Transport(11)
Storm Rifle (24", A3)

Canoness [1] Q4+ D4+ | 75pts | Hero, Tough(3)
Energy Sword (A3)
| Joined to:
Warrior Sisters [10] Q4+ D4+ | 240pts | Devout
10x Battle Rifle (24", A1)

Elites [3] Q3+ D3+ | 150pts | Tough(3)
3x Sword (A2)`;

    const units = parseRosterToUnits(roster, 'ai', 'full', 72, 48);
    const apc = units[0];
    const joinedSquad = units[1]; // 10 regular + 1 Hero Tough(3) = 11 slots!
    const elites = units[2]; // 3 non-Hero Tough(3) = 9 slots!

    assert.equal(apc.transportCapacity, 11);
    assert.equal(getUnitTransportSlots(joinedSquad), 11);
    assert.equal(getUnitTransportSlots(elites), 9);

    assert.equal(canUnitEmbarkIn(joinedSquad, apc, units, false), true);
    embarkUnitInTransport(joinedSquad, apc);
    assert.equal(getTransportUsedSlots(apc, units), 11);
    assert.equal(canUnitEmbarkIn(elites, apc, units, false), false, 'Brak wolnych miejsc w APC');

    // Moving APC syncs embarked passengers
    apc.models[0].x = 20;
    apc.models[0].y = 10;
    apc.models[0].startX = 20;
    apc.models[0].startY = 10;
    moveUnitOrModel(apc, null, 0, 8, [], 72, 48, 16, units);
    assert.ok(Math.abs(joinedSquad.models[0].y - 18) < 0.2);

    // Disembark sets disembarkLimit = 6 and places squad within 6" of APC
    disembarkUnitFromTransport(joinedSquad, apc, [], 72, 48, units, false);
    assert.equal(joinedSquad.embarkedInId, null);
    assert.equal(joinedSquad.disembarkLimit, 6);
    assert.ok(
      joinedSquad.models.every((m) => Math.hypot(m.x - apc.models[0].x, m.y - apc.models[0].y) <= 6.5),
    );

    // Emergency evacuation from a DESTROYED transport wreck must place passengers within 6" of wreck (NOT at 0,0!)
    joinedSquad.disembarkLimit = undefined;
    apc.models[0].x = 42;
    apc.models[0].y = 26;
    embarkUnitInTransport(joinedSquad, apc);
    apc.models[0].alive = false;
    apc.activity = 'destroyed';
    disembarkUnitFromTransport(joinedSquad, apc, [], 72, 48, units, true);
    assert.equal(joinedSquad.embarkedInId, null);
    assert.ok(
      joinedSquad.models.every((m) => Math.hypot(m.x - 42, m.y - 26) <= 6.5),
      'Pasazerowie z wraku musza pojawic sie w 6" od zniszczonego transportu, a nie w (0,0)',
    );
    apc.models[0].alive = true;
    apc.activity = 'ready';

    // Auto-load AI transports works cleanly
    joinedSquad.disembarkLimit = undefined;
    autoLoadAiTransports(units);
    assert.ok(getTransportUsedSlots(apc, units) > 0);

    // Limited weapon: once added to usedLimitedWeaponIds, stays blocked across rounds!
    const limUnit = parseRosterToUnits(`Missile [1] Q4+ D4+ | 60pts |\nHunter Missile (36", A1, AP(3), Deadly(3), Limited)`, 'player', 'skirmish', 48, 48)[0];
    const missile = limUnit.weapons[0];
    assert.equal(canUnitUseWeapon(limUnit, missile, []).ok, true);
    limUnit.usedLimitedWeaponIds.push(missile.id);
    assert.equal(canUnitUseWeapon(limUnit, missile, []).ok, false);
  });

  it('role AI: fire_support wchodzi w osłonę (≤6") i strzela, flanker wybiera flankę, heavy środek', () => {
    const fsAi = parseRosterToUnits(
      `Support Gunner [1] Q4+ D4+ | 70pts |\nHeavy Rifle (30", A3, AP(1))`,
      'ai',
      'skirmish',
      48,
      48,
    )[0];
    const flankerAi = parseRosterToUnits(
      `Fast Scout [1] Q4+ D4+ | 60pts | Fast, Scout\nCarbine (18", A2)`,
      'ai',
      'skirmish',
      48,
      48,
    )[0];
    const heavyAi = parseRosterToUnits(
      `Heavy Walker [1] Q4+ D2+ | 220pts | Tough(12)\nCannon (24", A4, AP(2))`,
      'ai',
      'skirmish',
      48,
      48,
    )[0];
    const targetPlayer = parseRosterToUnits(
      `Target Squad [3] Q4+ D4+ | 90pts |\n3x Rifle (24", A1)`,
      'player',
      'skirmish',
      48,
      48,
    )[0];

    assert.equal(fsAi.role, 'fire_support');
    assert.equal(flankerAi.role, 'flanker');
    assert.equal(heavyAi.role, 'heavy');

    // Place Fire Support 4" away from a Cover ruin and 20" from enemy
    fsAi.models[0].x = 24;
    fsAi.models[0].y = 10;
    targetPlayer.models.forEach((m, i) => {
      m.x = 23 + i;
      m.y = 32;
    });
    const coverRuin: TerrainPiece = {
      id: 'cov-1',
      name: 'Ruiny Osłony',
      kind: 'cover',
      shape: 'rect',
      traits: ['cover'],
      x: 24,
      y: 14,
      w: 5,
      h: 4,
      angle: 0,
    };
    const fsState: TabletopState = {
      phase: 'play',
      scale: 'skirmish',
      tableWidth: 48,
      tableHeight: 48,
      round: 1,
      maxRounds: 4,
      turnSide: 'ai',
      rollMode: 'auto',
      dragMode: 'unit',
      playerRosterRaw: '',
      aiRosterRaw: '',
      terrains: [coverRuin],
      objectives: [{ id: 1, x: 24, y: 26, owner: 'neutral' }],
      units: [fsAi, targetPlayer],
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
    const fsRes = runAiActivation(fsState, () => 0.9);
    assert.ok(fsRes);
    assert.equal(fsRes.action, 'advance');
    assert.match(fsRes.summary, /osłona: Ruiny Osłony/);
    assert.ok(fsAi.models[0].y >= 12 && fsAi.models[0].y <= 16.5);

    // Flanker prefers side objective (#1 at x=8) over center (#2 at x=24) when enemy is out of range
    targetPlayer.models.forEach((m, i) => {
      m.x = 23 + i;
      m.y = 44;
    });
    flankerAi.models[0].x = 20;
    flankerAi.models[0].y = 8;
    const flState: TabletopState = {
      ...fsState,
      terrains: [],
      objectives: [
        { id: 1, x: 8, y: 24, owner: 'neutral' },
        { id: 2, x: 24, y: 24, owner: 'neutral' },
      ],
      units: [flankerAi, targetPlayer],
    };
    const flRes = runAiActivation(flState, () => 0.5);
    assert.ok(flRes);
    assert.match(flRes.summary, /znacznik #1/);

    // Heavy prefers center objective (#2 at x=24) over side (#1 at x=8)
    heavyAi.models[0].x = 14;
    heavyAi.models[0].y = 8;
    const hvState: TabletopState = {
      ...fsState,
      terrains: [],
      objectives: [
        { id: 1, x: 8, y: 24, owner: 'neutral' },
        { id: 2, x: 24, y: 24, owner: 'neutral' },
      ],
      units: [heavyAi, targetPlayer],
    };
    const hvRes = runAiActivation(hvState, () => 0.5);
    assert.ok(hvRes);
    assert.match(hvRes.summary, /znacznik #2/);
  });
});
