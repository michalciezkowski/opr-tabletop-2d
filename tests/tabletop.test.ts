import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runAiActivation, scoreTargetForWeapon } from '../src/ai.ts';
import {
  buildAttackPlan,
  canUnitUseWeapon,
  healUnitOneWound,
  resolveAutoAttack,
  resolveManualAttack,
} from '../src/combat.ts';
import { moveUnitOrModel, updateObjectiveOwnership } from '../src/engine.ts';
import {
  checkUnitCoherency,
  distBaseToBase,
  evaluateModelLOS,
  findPathAvoidingBlocking,
} from '../src/geometry.ts';
import { detectScaleFromRoster, parseRosterToUnits, parseWeaponsLine } from '../src/parser.ts';
import { DEMO_FULL_PLAYER, DEMO_SKIRMISH_AI, DEMO_SKIRMISH_PLAYER } from '../src/presets.ts';
import { createDefaultObjectives, generateBalancedTerrain } from '../src/terrain.ts';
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
  });

  it('tworzy spojna formacje modeli i przesuwa caly oddzial razem lub 1 model osobno', () => {
    const units = parseRosterToUnits(DEMO_FULL_PLAYER, 'player', 'full', 72, 48);
    const sisters = units[0];
    assert.equal(sisters.models.length, 10);
    assert.equal(checkUnitCoherency(sisters).coherent, true);

    const beforeX = sisters.models.map((m) => m.x);
    moveUnitOrModel(sisters, null, 3, -2, [], 72, 48);
    for (let i = 0; i < sisters.models.length; i++) {
      assert.ok(Math.abs(sisters.models[i].x - (beforeX[i] + 3)) < 0.05);
    }

    // Move a single model far away -> breaks coherency
    moveUnitOrModel(sisters, sisters.models[0].id, 0, -6, [], 72, 48);
    assert.equal(checkUnitCoherency(sisters).coherent, false);
  });
});

describe('combat engine & AI', () => {
  it('uwzglednia Cover (+1 Def), AP oraz obsluguje rzuty Auto i Reczne (Manual)', () => {
    const playerUnits = parseRosterToUnits(DEMO_SKIRMISH_PLAYER, 'player', 'skirmish', 48, 48);
    const aiUnits = parseRosterToUnits(DEMO_SKIRMISH_AI, 'ai', 'skirmish', 48, 48);
    const shooter = playerUnits[1]; // Warrior Sister with 24" Battle Rifle
    const target = aiUnits[1]; // Orc Boy D5+
    shooter.models[0].x = 10;
    shooter.models[0].y = 24;
    target.models[0].x = 24;
    target.models[0].y = 24;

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

    // Deterministic auto roll: always rolls 6 for hit and 1 for save
    let call = 0;
    const riggedRng = () => (call++ === 0 ? 0.99 : 0.01);
    const autoRes = resolveAutoAttack(plan, target, riggedRng);
    assert.equal(autoRes.hits, 1);
    assert.equal(autoRes.modelsKilled, 1);

    // Manual roll on Orc Boss (Tough 3)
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

    // Place a player unit right on objective #1
    playerUnits[0].models[0].x = objectives[0].x;
    playerUnits[0].models[0].y = objectives[0].y;
    updateObjectiveOwnership(objectives, [...playerUnits, ...aiUnits]);
    assert.equal(objectives[0].owner, 'player');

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
    const sisters = units[0]; // Battle Rifle + Heavy Flamer + Strike
    const [rifle, flamer, strike] = sisters.weapons;

    assert.equal(canUnitUseWeapon(sisters, rifle).ok, true);
    sisters.usedWeaponIds.push(rifle.id);
    sisters.attackKindUsed = 'ranged';

    assert.equal(canUnitUseWeapon(sisters, rifle).ok, false); // already used
    assert.equal(canUnitUseWeapon(sisters, flamer).ok, true); // second ranged weapon allowed
    assert.equal(canUnitUseWeapon(sisters, strike).ok, false); // melee blocked after shooting

    sisters.activity = 'activated';
    assert.equal(canUnitUseWeapon(sisters, flamer).ok, false); // hard lock after activation

    // Rush (> 6" Advance) blocks shooting, but allows melee (Charge)
    sisters.activity = 'active';
    sisters.usedWeaponIds = [];
    sisters.attackKindUsed = null;
    moveUnitOrModel(sisters, null, 0, -9, [], 72, 48, 12);
    assert.equal(canUnitUseWeapon(sisters, rifle, []).ok, false);
    assert.equal(canUnitUseWeapon(sisters, strike, []).ok, true);

    // Hard movement cap: trying to drag 30" further still clamps at 12" from start
    moveUnitOrModel(sisters, null, 0, -30, [], 72, 48, 12);
    const maxMoved = Math.max(
      ...sisters.models.map((m) => Math.hypot(m.x - m.startX, m.y - m.startY)),
    );
    assert.ok(maxMoved <= 12.05, `Expected <= 12", got ${maxMoved}`);
  });

  it('priorytet celow AI: AP/Deadly celuje w Tough/ciężki pancerz, a Blast w liczny oddzial', () => {
    const units = parseRosterToUnits(DEMO_FULL_PLAYER, 'player', 'full', 72, 48);
    const sisters10 = units[0]; // 10 models, D4+, Tough 1
    const walker = units[2]; // 1 model, D2+, Tough 12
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
        scoreTargetForWeapon(sisters10, rocket, clearLos, []),
    );

    const flamer = parseWeaponsLine('1x Heavy Flamer (12", A1, Blast(3))', 'x')[0];
    assert.ok(
      scoreTargetForWeapon(sisters10, flamer, clearLos, []) >
        scoreTargetForWeapon(walker, flamer, clearLos, []),
    );

    // Manual heal test
    walker.models[0].wounds = 4;
    assert.equal(healUnitOneWound(walker), true);
    assert.equal(walker.models[0].wounds, 3);
  });
});
