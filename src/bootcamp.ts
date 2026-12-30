import { faceUnitToward, updateObjectiveOwnership } from './engine.ts';
import type { TabletopState, TabletopUnit, TerrainPiece, Vec2 } from './types.ts';

export type BootcampStepId =
  | 'select_shooter'
  | 'move_shooter'
  | 'shoot_scout'
  | 'inspect_log_finish'
  | 'run_ai_1'
  | 'charge_warrior'
  | 'melee_attack'
  | 'run_ai_2'
  | 'end_round_1'
  | 'shoot_in_cover'
  | 'run_ai_r2_charge'
  | 'finish_slow_r2'
  | 'end_round_2'
  | 'complete';

export interface BootcampCanvasHint {
  point: Vec2;
  radiusIn: number;
  color: string;
  label: string;
  kind: 'click_unit' | 'move_here' | 'click_enemy';
}

export interface BootcampStepInfo {
  index: number;
  total: number;
  id: BootcampStepId;
  title: string;
  body: string;
  extraHtml?: string;
  highlightAction?: string; // data-action attribute to pulse in UI
  highlightSelector?: string; // optional element id to pulse (e.g. #tour-ai-panel)
}

export const BOOTCAMP_SHOOT_SPOT: Vec2 = { x: 14.5, y: 14.0 };
export const BOOTCAMP_CHARGE_SPOT: Vec2 = { x: 19.5, y: 10.8 };

const BOOTCAMP_STEPS: Array<{
  id: BootcampStepId;
  title: string;
  body: string;
  extraHtml?: string;
  highlightAction?: string;
  highlightSelector?: string;
}> = [
  {
    id: 'select_shooter',
    title: 'Wybierz swoją pierwszą figurkę',
    body: 'Kliknij niebieską <strong>Siostrę Strzelczynię</strong> na planszy. Zobaczysz wokół niej <strong>3 kolorowe koła</strong>: 🟢 <strong>zielone</strong> (podejście + strzał), 🟠 <strong>pomarańczowe</strong> (szybki bieg lub szarża) i 🔵 <strong>niebieskie</strong> (jak daleko dolatują kule z jej karabinu).',
  },
  {
    id: 'move_shooter',
    title: 'Podejdź do żółtego punktu (flagi)',
    body: 'Złap <strong>Siostrę Strzelczynię</strong> myszką i przeciągnij na pulsujący <strong>zielony punkt</strong> (wewnątrz 🟢 zielonego koła). Staniesz obok <strong>żółtego znacznika #1</strong>, żeby go przejąć, i nadal będziesz mógł strzelić!',
  },
  {
    id: 'shoot_scout',
    title: 'Wyceluj w czerwonego wroga i strzel',
    body: 'Kliknij czerwonego <strong>Orka Zwiadowcę</strong> — pojawi się zielona linia (czysty strzał, nic go nie zasłania). Teraz spójrz w panel po prawej i kliknij pulsujący przycisk <strong>⚔️ Atakuj</strong>!',
    highlightAction: 'execute-auto-attack',
  },
  {
    id: 'inspect_log_finish',
    title: 'Wróg padł! Zobacz dlaczego i oddaj turę',
    body: 'Świetnie! Teraz kliknij <strong>✓ Zakończ aktywację</strong> (po prawej) — to oznacza „ta figurka już skończyła swój ruch, teraz kolej komputera”.',
    extraHtml: `
      <div class="bootcamp-dice-box">
        <div class="bootcamp-dice-title">🎲 Jak działają ataki? (zawsze 2 rzuty kostką — komputer robi je za Ciebie)</div>
        <div class="bootcamp-dice-steps">
          <div class="bootcamp-dice-step"><strong>1. 🎯 Trafienie:</strong> Twoja figurka rzuciła 4 kostki <code>[6, 5, 4, 2]</code> → wynik <code>4+</code> to trafienie (<strong>3 trafienia</strong>).</div>
          <div class="bootcamp-dice-step"><strong>2. 🛡️ Obrona wroga:</strong> Ork rzucił za pancerz <code>[2, 1, 2]</code> → nic nie odbił i odpadł z gry!</div>
        </div>
        <div class="bootcamp-dice-note">Zapis każdego rzutu zawsze znajdziesz w okienku <strong>📜 Ostatni wpis</strong> po prawej oraz w Dzienniku na dole.</div>
      </div>
    `,
    highlightAction: 'finish-unit-activation',
    highlightSelector: '#tour-ai-panel',
  },
  {
    id: 'run_ai_1',
    title: 'Kolej komputera (ruch na zmianę)',
    body: 'W tej grze ruszacie się <strong>po jednej figurce na zmianę</strong>. Kliknij <strong>🤖 Wykonaj Ruch AI</strong> — zobaczysz jak czerwony <strong>Ork Wojownik</strong> biegnie w stronę Twojej drugiej figurki.',
    highlightAction: 'run-ai',
  },
  {
    id: 'charge_warrior',
    title: 'Szarża wręcz (atak z bliska)',
    body: 'Twoja kolej! Kliknij drugą niebieską figurkę — <strong>Siostrę z Mieczem</strong>. Jej pistolet nie sięga wroga, ale z mieczem może <strong>zaszarżować</strong> aż do 🟠 pomarańczowego koła! Przeciągnij ją na pulsujący punkt tuż obok <strong>Orka Wojownika</strong>.',
  },
  {
    id: 'melee_attack',
    title: 'Cios mieczem i kontratak wroga',
    body: 'Kliknij <strong>Orka Wojownika</strong>, a w panelu po prawej kliknij <strong>⚔️ Atakuj</strong> (miecz <em>Power Sword</em> jest już wybrany). Potem kliknij <strong>✓ Zakończ aktywację</strong> — w walce z bliska wróg zawsze <strong>oddaje cios (kontratak)</strong>, jeśli przeżyje!',
    highlightAction: 'execute-auto-attack',
  },
  {
    id: 'run_ai_2',
    title: 'Powolny przeciwnik (cecha Slow)',
    body: 'Komputerowi został jeszcze gruby <strong>Ork Pancerny</strong> — ma ciężką zbroję, więc porusza się powoli (<em>Slow</em>). Kliknij <strong>🤖 Wykonaj Ruch AI</strong> — nie zdąży zaatakować, ale schowa się za barykadą!',
    highlightAction: 'run-ai',
  },
  {
    id: 'end_round_1',
    title: 'Koniec Rundy 1 — zgarniasz punkt!',
    body: 'Wszystkie figurki na planszy już się ruszyły! Twoja Strzelczyni stoi przy <strong>znaczniku #1</strong> (zmienił kolor na niebieski = jest Twój). Kliknij <strong>⏭️ Zakończ Rundę</strong>, aby zgarnąć <strong>+1 punkt zwycięstwa (VP)</strong> i zacząć Rundę 2!',
    highlightAction: 'end-round',
  },
  {
    id: 'shoot_in_cover',
    title: 'Runda 2: Strzał do wroga za murkiem (Osłona)',
    body: 'Nowa runda = wszystkie figurki znów mogą działać! Kliknij <strong>Siostrę Strzelczynię</strong> i wyceluj w <strong>Orka Pancernego</strong> za barykadą. Zobaczysz <strong>żółtą linię</strong> — murek daje mu <strong>osłonę (Cover)</strong>, więc łatwiej mu się obronić. Kliknij <strong>⚔️ Atakuj</strong>, a potem <strong>✓ Zakończ aktywację</strong>.',
    highlightAction: 'execute-auto-attack',
  },
  {
    id: 'run_ai_r2_charge',
    title: 'Wróg atakuje — ale Twoja figurka oddaje!',
    body: 'Kliknij <strong>🤖 Wykonaj Ruch AI</strong> — ranny <strong>Ork Wojownik</strong> rzuca się z powrotem na Twoją <strong>Siostrę z Mieczem</strong>. Jego ciosy pudłują, a Twoja figurka <strong>kontratakuje i go pokonuje</strong>!',
    highlightAction: 'run-ai',
  },
  {
    id: 'finish_slow_r2',
    title: 'Dobicie ostatniego przeciwnika!',
    body: 'Został tylko ranny <strong>Ork Pancerny</strong> (ma już tylko <code>1/3</code> życia)! Kliknij swoją <strong>Siostrę z Mieczem</strong>, wyceluj w niego (sięga już pistoletem albo mieczem!), kliknij <strong>⚔️ Atakuj</strong> i zakończ aktywację.',
    highlightAction: 'execute-auto-attack',
  },
  {
    id: 'end_round_2',
    title: 'Zakończ Rundę 2 i odbierz kolejny punkt',
    body: 'Wszyscy wrogowie pokonani, a znacznik #1 należy do Ciebie! Kliknij <strong>⏭️ Zakończ Rundę</strong>, aby dopisać drugi punkt zwycięstwa (<code>2 VP</code>).',
    highlightAction: 'end-round',
  },
  {
    id: 'complete',
    title: '🎉 Brawo! Rozumiesz już całą grę!',
    body: 'Właśnie rozegrałeś swoją pierwszą bitwę: wiesz już jak działają <strong>kolorowe koła ruchu i zasięgu</strong>, <strong>strzelanie</strong>, <strong>2 rzuty kostką</strong>, <strong>szarża i kontratak</strong>, <strong>osłona za murkiem</strong> oraz <strong>przejmowanie punktów (flag)</strong>. Czas na prawdziwą bitwę!',
  },
];

export function getBootcampStepInfo(stepIndex: number): BootcampStepInfo {
  const clamped = Math.max(0, Math.min(BOOTCAMP_STEPS.length - 1, stepIndex));
  const raw = BOOTCAMP_STEPS[clamped];
  return {
    index: clamped,
    total: BOOTCAMP_STEPS.length,
    ...raw,
  };
}

/**
 * Creates a clean, minimal 32"x24" training arena for "OPR dla Opornych".
 */
export function createBootcampState(): TabletopState {
  const terrains: TerrainPiece[] = [
    {
      id: 'tut-barricade',
      name: 'Barykada (Osłona)',
      kind: 'cover',
      traits: ['cover'],
      shape: 'rect',
      x: 23.0,
      y: 9.8,
      w: 5.8,
      h: 2.2,
      angle: 0,
    },
  ];

  const shooter: TabletopUnit = {
    id: 'tut-shooter',
    name: 'Warrior Sister (Strzelec)',
    side: 'player',
    role: 'fire_support',
    quality: 4,
    defense: 4,
    tough: 1,
    points: 45,
    rules: ['Devout'],
    rawRules: 'Devout',
    weapons: [
      {
        id: 'tut-w-rifle',
        name: 'Battle Rifle',
        range: 18,
        attacks: 4,
        count: 1,
        ap: 1,
        blast: 0,
        deadly: 0,
        rules: ['AP(1)'],
        raw: 'Battle Rifle (18", A4, AP(1))',
      },
      {
        id: 'tut-w-ccw1',
        name: 'CCW',
        range: 0,
        attacks: 1,
        count: 1,
        ap: 0,
        blast: 0,
        deadly: 0,
        rules: [],
        raw: 'CCW (A1)',
      },
    ],
    models: [
      {
        id: 'tut-m-shooter',
        label: 'S1',
        x: 10.5,
        y: 18.0,
        startX: 10.5,
        startY: 18.0,
        radius: 0.62,
        wounds: 0,
        maxWounds: 1,
        alive: true,
        facing: -Math.PI / 2,
      },
    ],
    activity: 'ready',
    morale: 'normal',
    currentAction: null,
    hasMoved: false,
    hasAttacked: false,
    usedWeaponIds: [],
    usedLimitedWeaponIds: [],
    attackKindUsed: null,
    fatigued: false,
    transportCapacity: null,
    embarkedInId: null,
  };

  const meleeSister: TabletopUnit = {
    id: 'tut-melee',
    name: 'Protector Sister (Miecz)',
    side: 'player',
    role: 'flanker',
    quality: 4,
    defense: 4,
    tough: 3,
    points: 65,
    rules: ['Tough(3)', 'Devout'],
    rawRules: 'Tough(3), Devout',
    weapons: [
      {
        id: 'tut-w-pistol',
        name: 'Short Pistol',
        range: 9,
        attacks: 2,
        count: 1,
        ap: 0,
        blast: 0,
        deadly: 0,
        rules: [],
        raw: 'Short Pistol (9", A2)',
      },
      {
        id: 'tut-w-sword',
        name: 'Power Sword',
        range: 0,
        attacks: 4,
        count: 1,
        ap: 1,
        blast: 0,
        deadly: 0,
        rules: ['AP(1)'],
        raw: 'Power Sword (A4, AP(1))',
      },
    ],
    models: [
      {
        id: 'tut-m-melee',
        label: 'M1',
        x: 19.0,
        y: 19.5,
        startX: 19.0,
        startY: 19.5,
        radius: 0.68,
        wounds: 0,
        maxWounds: 3,
        alive: true,
        facing: -Math.PI / 2,
      },
    ],
    activity: 'ready',
    morale: 'normal',
    currentAction: null,
    hasMoved: false,
    hasAttacked: false,
    usedWeaponIds: [],
    usedLimitedWeaponIds: [],
    attackKindUsed: null,
    fatigued: false,
    transportCapacity: null,
    embarkedInId: null,
  };

  const orcScout: TabletopUnit = {
    id: 'tut-orc-scout',
    name: 'Orc Boy (Zwiadowca)',
    side: 'ai',
    role: 'objective',
    quality: 5,
    defense: 5,
    tough: 1,
    points: 30,
    rules: ['Bad Shot'],
    rawRules: 'Bad Shot',
    weapons: [
      {
        id: 'tut-w-carbine',
        name: 'Carbine',
        range: 18,
        attacks: 2,
        count: 1,
        ap: 0,
        blast: 0,
        deadly: 0,
        rules: [],
        raw: 'Carbine (18", A2)',
      },
      {
        id: 'tut-w-ccw2',
        name: 'CCW',
        range: 0,
        attacks: 2,
        count: 1,
        ap: 0,
        blast: 0,
        deadly: 0,
        rules: [],
        raw: 'CCW (A2)',
      },
    ],
    models: [
      {
        id: 'tut-m-orc-scout',
        label: 'O1',
        x: 8.5,
        y: 6.5,
        startX: 8.5,
        startY: 6.5,
        radius: 0.62,
        wounds: 0,
        maxWounds: 1,
        alive: true,
        facing: Math.PI / 2,
      },
    ],
    activity: 'ready',
    morale: 'normal',
    currentAction: null,
    hasMoved: false,
    hasAttacked: false,
    usedWeaponIds: [],
    usedLimitedWeaponIds: [],
    attackKindUsed: null,
    fatigued: false,
    transportCapacity: null,
    embarkedInId: null,
  };

  const orcWarrior: TabletopUnit = {
    id: 'tut-orc-warrior',
    name: 'Orc Boss (Wojownik)',
    side: 'ai',
    role: 'flanker',
    quality: 4,
    defense: 4,
    tough: 5,
    points: 75,
    rules: ['Tough(5)'],
    rawRules: 'Tough(5)',
    weapons: [
      {
        id: 'tut-w-choppa',
        name: 'Choppa',
        range: 0,
        attacks: 3,
        count: 1,
        ap: 0,
        blast: 0,
        deadly: 0,
        rules: [],
        raw: 'Choppa (A3)',
      },
    ],
    models: [
      {
        id: 'tut-m-orc-warrior',
        label: 'O2',
        x: 19.8,
        y: 4.5,
        startX: 19.8,
        startY: 4.5,
        radius: 0.72,
        wounds: 0,
        maxWounds: 5,
        alive: true,
        facing: Math.PI / 2,
      },
    ],
    activity: 'ready',
    morale: 'normal',
    currentAction: null,
    hasMoved: false,
    hasAttacked: false,
    usedWeaponIds: [],
    usedLimitedWeaponIds: [],
    attackKindUsed: null,
    fatigued: false,
    transportCapacity: null,
    embarkedInId: null,
  };

  const orcSlow: TabletopUnit = {
    id: 'tut-orc-slow',
    name: 'Orc Ultra Veteran (Pancerny • Slow)',
    side: 'ai',
    role: 'heavy',
    quality: 3,
    defense: 3,
    tough: 3,
    points: 95,
    rules: ['Slow', 'Tough(3)'],
    rawRules: 'Slow, Tough(3)',
    weapons: [
      {
        id: 'tut-w-hcarb',
        name: 'Heavy Carbine',
        range: 18,
        attacks: 2,
        count: 1,
        ap: 0,
        blast: 0,
        deadly: 0,
        rules: [],
        raw: 'Heavy Carbine (18", A2)',
      },
      {
        id: 'tut-w-claw',
        name: 'Power Claw',
        range: 0,
        attacks: 2,
        count: 1,
        ap: 2,
        blast: 0,
        deadly: 0,
        rules: ['AP(2)'],
        raw: 'Power Claw (A2, AP(2))',
      },
    ],
    models: [
      {
        id: 'tut-m-orc-slow',
        label: 'O3',
        x: 26.5,
        y: 4.2,
        startX: 26.5,
        startY: 4.2,
        radius: 0.75,
        wounds: 0,
        maxWounds: 3,
        alive: true,
        facing: Math.PI / 2,
      },
    ],
    activity: 'ready',
    morale: 'normal',
    currentAction: null,
    hasMoved: false,
    hasAttacked: false,
    usedWeaponIds: [],
    usedLimitedWeaponIds: [],
    attackKindUsed: null,
    fatigued: false,
    transportCapacity: null,
    embarkedInId: null,
  };

  return {
    phase: 'play',
    scale: 'skirmish',
    viewMode: '2.5d',
    terrainTheme: 'balanced',
    deploymentLayout: 'top_bottom',
    tableWidth: 32,
    tableHeight: 24,
    round: 1,
    maxRounds: 4,
    turnSide: 'player',
    firstFinishedSide: null,
    playerVp: 0,
    aiVp: 0,
    rollMode: 'auto',
    dragMode: 'unit',
    playerRosterRaw: '',
    aiRosterRaw: '',
    terrains,
    objectives: [{ id: 1, x: 16, y: 12, owner: 'neutral' }],
    units: [shooter, meleeSister, orcScout, orcWarrior, orcSlow],
    selectedUnitId: null,
    selectedModelId: null,
    targetUnitId: null,
    selectedWeaponId: null,
    selectedTerrainId: null,
    showRanges: true,
    showLos: true,
    measureMode: false,
    log: [
      {
        id: 'tut-log-0',
        round: 1,
        side: 'system',
        summary: '🎓 Witaj na Arenie Szkoleniowej „OPR dla Opornych”! Postępuj zgodnie z żółtym paskiem u góry.',
      },
    ],
  };
}

/**
 * Evaluates whether the player has completed the current Bootcamp step (and catches up if multiple actions happened).
 */
export function evaluateBootcampStep(state: TabletopState, currentStep: number): number {
  let stepIdx = currentStep;
  const shooter = state.units.find((u) => u.id === 'tut-shooter');
  const melee = state.units.find((u) => u.id === 'tut-melee');
  const scout = state.units.find((u) => u.id === 'tut-orc-scout');
  const warrior = state.units.find((u) => u.id === 'tut-orc-warrior');
  const slowOrc = state.units.find((u) => u.id === 'tut-orc-slow');

  for (let guard = 0; guard < BOOTCAMP_STEPS.length; guard++) {
    const step = getBootcampStepInfo(stepIdx).id;
    let advance = false;
    if (step === 'select_shooter') {
      advance =
        state.selectedUnitId === 'tut-shooter' ||
        Boolean(shooter && (shooter.hasMoved || shooter.hasAttacked || shooter.activity === 'activated'));
    } else if (step === 'move_shooter' && shooter) {
      const m = shooter.models[0];
      const moved = Math.hypot(m.x - m.startX, m.y - m.startY);
      advance = moved >= 1.5 || shooter.hasAttacked || shooter.activity === 'activated';
    } else if (step === 'shoot_scout' && shooter) {
      advance =
        shooter.hasAttacked ||
        shooter.activity === 'activated' ||
        scout?.activity === 'destroyed';
    } else if (step === 'inspect_log_finish' && shooter) {
      advance = shooter.activity === 'activated';
    } else if (step === 'run_ai_1' && warrior) {
      advance = warrior.activity === 'activated' || warrior.activity === 'destroyed';
    } else if (step === 'charge_warrior' && melee && warrior) {
      const mm = melee.models[0];
      const wm = warrior.models[0];
      // Base-to-base <= 3.0" is center-to-center <= 4.4"
      advance =
        Math.hypot(mm.x - wm.x, mm.y - wm.y) <= 4.4 ||
        melee.hasAttacked ||
        melee.activity === 'activated';
    } else if (step === 'melee_attack' && melee) {
      advance = melee.activity === 'activated';
    } else if (step === 'run_ai_2' && slowOrc) {
      advance = slowOrc.activity === 'activated' || slowOrc.activity === 'destroyed';
    } else if (step === 'end_round_1') {
      advance = state.round >= 2;
    } else if (step === 'shoot_in_cover' && shooter) {
      advance = state.round >= 2 && shooter.activity === 'activated';
    } else if (step === 'run_ai_r2_charge' && warrior) {
      advance = state.round >= 2 && (warrior.activity === 'activated' || warrior.activity === 'destroyed');
    } else if (step === 'finish_slow_r2' && melee) {
      advance =
        state.round >= 2 &&
        (melee.activity === 'activated' || slowOrc?.activity === 'destroyed');
    } else if (step === 'end_round_2') {
      advance = state.round >= 3;
    }
    if (!advance) break;
    stepIdx = Math.min(BOOTCAMP_STEPS.length - 1, stepIdx + 1);
  }

  return stepIdx;
}

/**
 * Returns the pulsing target ring to render directly on the Canvas for the active Bootcamp step.
 */
export function getBootcampCanvasHint(
  state: TabletopState,
  stepIndex: number,
): BootcampCanvasHint | null {
  const step = getBootcampStepInfo(stepIndex).id;
  const shooter = state.units.find((u) => u.id === 'tut-shooter');
  const melee = state.units.find((u) => u.id === 'tut-melee');
  const scout = state.units.find((u) => u.id === 'tut-orc-scout');
  const warrior = state.units.find((u) => u.id === 'tut-orc-warrior');
  const slowOrc = state.units.find((u) => u.id === 'tut-orc-slow');

  if (step === 'select_shooter' && shooter) {
    return {
      point: { x: shooter.models[0].x, y: shooter.models[0].y },
      radiusIn: 1.5,
      color: '#facc15',
      label: '👆 Kliknij niebieską figurkę',
      kind: 'click_unit',
    };
  }
  if (step === 'move_shooter') {
    return {
      point: BOOTCAMP_SHOOT_SPOT,
      radiusIn: 1.6,
      color: '#4ade80',
      label: '⬇️ Przeciągnij tutaj (obok flagi)',
      kind: 'move_here',
    };
  }
  if (step === 'shoot_scout' && scout && scout.activity !== 'destroyed') {
    if (state.targetUnitId !== scout.id) {
      return {
        point: { x: scout.models[0].x, y: scout.models[0].y },
        radiusIn: 1.5,
        color: '#f87171',
        label: '🎯 Kliknij czerwonego wroga',
        kind: 'click_enemy',
      };
    }
    return null;
  }
  if (step === 'charge_warrior' && melee && warrior) {
    if (state.selectedUnitId !== melee.id) {
      return {
        point: { x: melee.models[0].x, y: melee.models[0].y },
        radiusIn: 1.5,
        color: '#facc15',
        label: '👆 Kliknij Siostrę z Mieczem',
        kind: 'click_unit',
      };
    }
    return {
      point: BOOTCAMP_CHARGE_SPOT,
      radiusIn: 1.5,
      color: '#fb923c',
      label: '⚔️ Przeciągnij tutaj (Szarża)',
      kind: 'move_here',
    };
  }
  if (step === 'melee_attack' && melee && warrior && !melee.hasAttacked) {
    if (state.targetUnitId !== warrior.id) {
      return {
        point: { x: warrior.models[0].x, y: warrior.models[0].y },
        radiusIn: 1.5,
        color: '#f87171',
        label: '🎯 Kliknij Orka Wojownika',
        kind: 'click_enemy',
      };
    }
    return null;
  }
  if (step === 'shoot_in_cover' && shooter && slowOrc && !shooter.hasAttacked) {
    if (state.selectedUnitId !== shooter.id) {
      return {
        point: { x: shooter.models[0].x, y: shooter.models[0].y },
        radiusIn: 1.5,
        color: '#facc15',
        label: '👆 Kliknij Strzelczynię (Runda 2)',
        kind: 'click_unit',
      };
    }
    if (state.targetUnitId !== slowOrc.id) {
      return {
        point: { x: slowOrc.models[0].x, y: slowOrc.models[0].y },
        radiusIn: 1.6,
        color: '#facc15',
        label: '🛡️ Kliknij Orka za Osłoną',
        kind: 'click_enemy',
      };
    }
  }
  if (step === 'finish_slow_r2' && melee && slowOrc && slowOrc.activity !== 'destroyed' && !melee.hasAttacked) {
    if (state.selectedUnitId !== melee.id) {
      return {
        point: { x: melee.models[0].x, y: melee.models[0].y },
        radiusIn: 1.5,
        color: '#facc15',
        label: '👆 Kliknij Protector Sister (Miecz)',
        kind: 'click_unit',
      };
    }
    if (state.targetUnitId !== slowOrc.id) {
      return {
        point: { x: slowOrc.models[0].x, y: slowOrc.models[0].y },
        radiusIn: 1.5,
        color: '#f87171',
        label: '🎯 Dobij Orka Pancernego',
        kind: 'click_enemy',
      };
    }
  }
  return null;
}

/**
 * Deterministic scripted AI activation during the Bootcamp so every distance & Cover angle works 100%.
 */
export function runBootcampAiActivation(
  state: TabletopState,
): {
  unitId: string;
  movedPath: Vec2[];
  summary: string;
  targetId?: string;
  action?: 'hold' | 'rush' | 'charge';
  weapon?: import('./types.ts').ParsedWeapon;
  counterKill?: { defenderId: string; attackerId: string; wounds: number };
} | null {
  const warrior = state.units.find((u) => u.id === 'tut-orc-warrior');
  const slowOrc = state.units.find((u) => u.id === 'tut-orc-slow');
  const melee = state.units.find((u) => u.id === 'tut-melee');

  // Round 2: Orc Boss charges right back into Protector Sister, misses, and Protector Sister kills him on Counter-Attack!
  if (state.round >= 2 && warrior && warrior.activity !== 'activated' && warrior.activity !== 'destroyed') {
    const wm = warrior.models[0];
    const from = { x: wm.x, y: wm.y };
    const to = melee
      ? { x: melee.models[0].x, y: melee.models[0].y - 1.5 }
      : { x: wm.x, y: wm.y + 1.2 };
    wm.startX = wm.x;
    wm.startY = wm.y;
    wm.x = to.x;
    wm.y = to.y;
    if (melee) {
      faceUnitToward(warrior, melee);
      faceUnitToward(melee, warrior);
    }
    // Orc swings Choppa (blocked/missed), Protector Sister counter-attacks and finishes him off!
    wm.wounds = wm.maxWounds;
    wm.alive = false;
    warrior.currentAction = 'charge';
    warrior.activity = 'destroyed';
    updateObjectiveOwnership(state.objectives, state.units);
    return {
      unitId: warrior.id,
      targetId: melee?.id,
      action: 'charge',
      weapon: warrior.weapons[0],
      movedPath: [from, to],
      counterKill: melee ? { defenderId: melee.id, attackerId: warrior.id, wounds: 3 } : undefined,
      summary: `${warrior.name} szarżuje na ${melee?.name ?? 'Siostrę'} (Choppa: [3, 2, 1] → PUDŁO!) → ⚔️ KONTRATAK ${melee?.name ?? 'Siostry'}: Power Sword [6, 5, 5, 4] → -3 HP 💀 Ork Wojownik pokonany!`,
    };
  }

  if (warrior && warrior.activity !== 'activated' && warrior.activity !== 'destroyed') {
    const m = warrior.models[0];
    const from = { x: m.x, y: m.y };
    const to = { x: 19.5, y: 9.2 }; // exactly 10.3" from Assault Sister: out of 9" pistol, inside 12" Charge!
    m.startX = m.x;
    m.startY = m.y;
    m.x = to.x;
    m.y = to.y;
    if (melee) faceUnitToward(warrior, melee);
    warrior.currentAction = 'rush';
    warrior.activity = 'activated';
    updateObjectiveOwnership(state.objectives, state.units);
    return {
      unitId: warrior.id,
      movedPath: [from, to],
      summary: `${warrior.name} biegnie (Rush) w stronę Twojej Siostry z Mieczem!`,
    };
  }

  if (slowOrc && slowOrc.activity !== 'activated' && slowOrc.activity !== 'destroyed') {
    const m = slowOrc.models[0];
    const from = { x: m.x, y: m.y };
    const to = { x: 24.8, y: 7.4 }; // Slow movement: lands cleanly behind the Cover barricade!
    m.startX = m.x;
    m.startY = m.y;
    m.x = to.x;
    m.y = to.y;
    slowOrc.currentAction = 'advance';
    slowOrc.activity = 'activated';
    updateObjectiveOwnership(state.objectives, state.units);
    return {
      unitId: slowOrc.id,
      movedPath: [from, to],
      summary: `${slowOrc.name} (Slow) powoli przesuwa się za Barykadę (Cover +1 Def) — w tej rundzie nie zdąży zaatakować.`,
    };
  }

  return null;
}

/**
 * Deterministic D6 sequences so Bootcamp combat plays out "jak po sznurku" every single time.
 */
export function getBootcampScriptedRolls(
  stepIndex: number,
  kind: 'attack' | 'counter',
  attackerId?: string,
  round = 1,
): number[] | null {
  const step = getBootcampStepInfo(stepIndex).id;
  if ((step === 'shoot_scout' || (attackerId === 'tut-shooter' && round === 1)) && kind === 'attack') {
    // 4 shots Q4+: [6, 5, 4, 2] -> 3 hits (plus Devout AP) -> saves fail [2, 1, 2] -> Scout dies cleanly!
    return [6, 5, 4, 2, 2, 1, 2];
  }
  if ((step === 'finish_slow_r2' || (attackerId === 'tut-melee' && round >= 2)) && kind === 'attack') {
    // Round 2 finishing blow on Slow Orc (1/3 HP): guaranteed hits + failed save -> Ork Ultra dies!
    return [6, 5, 5, 4, 1, 2, 1, 2];
  }
  if ((step === 'melee_attack' || step === 'charge_warrior' || attackerId === 'tut-melee') && kind === 'attack') {
    // Power Sword 4A Q4+ AP(1): [5, 5, 4, 2] -> 3 hits -> D4+ (+1 AP = 5+): [6, 3, 2] -> 2 wounds (Ork drops to 3/5 HP!)
    return [5, 5, 4, 2, 6, 3, 2];
  }
  if ((step === 'melee_attack' || step === 'charge_warrior' || attackerId === 'tut-melee') && kind === 'counter') {
    // Ork Choppa 3A Q4+: [5, 2, 1] -> 1 hit -> Sister D4+: [2] -> 1 wound (Sister 2/3 HP) -> Ork passes morale [5] so he charges back in R2!
    return [5, 2, 1, 2, 5];
  }
  if ((step === 'shoot_in_cover' || (attackerId === 'tut-shooter' && round >= 2)) && kind === 'attack') {
    // Battle Rifle 4A Q4+ AP(1) vs D3+ (+1 AP, -1 Cover -> 3+): hits [6, 5, 5, 4] -> 4 hits, saves [5, 4, 2, 1] -> 2 saved by Cover, 2 HP dealt!
    return [6, 5, 5, 4, 5, 4, 2, 1];
  }
  return null;
}
