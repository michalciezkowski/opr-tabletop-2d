import { runAiActivation } from './ai.ts';
import {
  computeViewport,
  renderSetupPreviewCanvas,
  renderTabletopCanvas,
  screenToWorld,
} from './canvas.ts';
import type { CanvasOverlayState, ViewportTransform, VisualEffect } from './canvas.ts';
import {
  applyWoundsToUnit,
  buildAttackPlan,
  canUnitUseWeapon,
  getEffectiveWeaponCount,
  getSortedUnitWeapons,
  getUnitFearBonus,
  healUnitOneWound,
  isAssaultWeapon,
  resolveAutoAttack,
  resolveDangerousTerrainTest,
  resolveManualAttack,
  resolveMeleeCounterAttack,
  resolveMoraleTest,
  rollD6,
} from './combat.ts';
import {
  advanceToNextRound,
  autoLoadAiTransports,
  canEndRound,
  canUnitEmbarkIn,
  disembarkUnitFromTransport,
  embarkUnitInTransport,
  evictUnitFromBlocking,
  faceUnitToward,
  getEffectiveMaxMove,
  getTransportUsedSlots,
  getUnitCentroid,
  getUnitMaxMovedDistance,
  moveUnitOrModel,
  pullBackAfterMelee,
  recordFirstFinishedSide,
  regroupUnitFormation,
  snapshotUnitStartPositions,
  unitIsInTerrainTrait,
} from './engine.ts';
import {
  checkUnitCoherency,
  distPoints,
  evaluateUnitLOS,
  pointInTerrain,
} from './geometry.ts';
import {
  GUIDE_TABS,
  TOUR_STEPS,
  renderGuideModalHtml,
  renderTourOverlayHtml,
} from './guide.ts';
import { detectScaleFromRoster, parseRosterToUnits, unitHasRule } from './parser.ts';
import {
  DEMO_FULL_AI,
  DEMO_FULL_PLAYER,
  DEMO_SKIRMISH_AI,
  DEMO_SKIRMISH_PLAYER,
} from './presets.ts';
import { APP_STYLES } from './styles.ts';
import {
  DEPLOYMENT_LAYOUTS,
  TERRAIN_META,
  TERRAIN_THEMES,
  clampToDeploymentZone,
  createDefaultObjectives,
  deployUnitsInZones,
  formatTerrainTraits,
  generateThemedTerrain,
  getTableDimensions,
} from './terrain.ts';
import type {
  DeploymentLayout,
  GameScale,
  TabletopState,
  TabletopUnit,
  TerrainKind,
  TerrainShape,
  TerrainTheme,
  TerrainTrait,
  Vec2,
} from './types.ts';

const STORAGE_KEY = 'opr_tabletop_2d_v1';

let state: TabletopState = createInitialState('skirmish');
let undoStack: string[] = [];
let guideOpen = false;
let guideTab = GUIDE_TABS[0].id;
let tourStep: number | null = null;
let pendingFocusUnitId: string | null = null;
let gameOverModalOpen = false;
let pendingDisembark: { passengerId: string; transportId: string } | null = null;
let zoom = 1;
let panX = 0;
let panY = 0;
let lastVp: ViewportTransform | null = null;
const overlay: CanvasOverlayState = {
  measureStart: null,
  measureEnd: null,
  aiPath: [],
  hoverWorld: null,
};

// Drag interaction state
let dragKind: 'none' | 'unit' | 'model' | 'terrain' | 'objective' | 'measure' | 'pan' = 'none';
let dragLastWorld: Vec2 | null = null;
let dragLastScreen: Vec2 | null = null;
let dragObjId: number | null = null;
let dragMoved = false;

let lastLogCollapsed = false;
let effectsRafId: number | null = null;

function runEffectsAnimationLoop(): void {
  if (effectsRafId !== null) return;
  const tick = () => {
    const now = performance.now();
    const list = overlay.effects ?? [];
    const alive = list.filter((ef) => now - ef.createdAt < ef.durationMs);
    overlay.effects = alive;
    redrawCanvas();
    if (alive.length > 0) {
      effectsRafId = requestAnimationFrame(tick);
    } else {
      effectsRafId = null;
    }
  };
  effectsRafId = requestAnimationFrame(tick);
}

function spawnCombatEffects(
  attacker: TabletopUnit,
  target: TabletopUnit,
  isMelee: boolean,
  woundsDealt: number,
  targetShakenNow = false,
): void {
  const from = getUnitCentroid(attacker);
  const to = getUnitCentroid(target);
  const now = performance.now();
  const baseColor = attacker.side === 'player' ? '#38bdf8' : '#f97316';
  const next: VisualEffect[] = [
    ...(overlay.effects ?? []),
    {
      kind: isMelee ? 'melee' : 'tracer',
      from,
      to,
      color: baseColor,
      createdAt: now,
      durationMs: 560,
    },
  ];
  const killed = target.activity === 'destroyed';
  const label = killed
    ? woundsDealt > 0
      ? `-${woundsDealt} HP 💀`
      : '💀 ZNISZCZONA'
    : woundsDealt > 0
      ? `-${woundsDealt} HP${targetShakenNow ? ' • SHAKEN' : ''}`
      : targetShakenNow
        ? '⚠️ SHAKEN'
        : 'PUDŁO';
  const labelColor = killed
    ? '#f87171'
    : woundsDealt > 0
      ? '#fca5a5'
      : targetShakenNow
        ? '#facc15'
        : '#94a3b8';
  next.push({
    kind: 'floater',
    from: to,
    to,
    color: labelColor,
    text: label,
    createdAt: now + 90,
    durationMs: 1150,
  });
  overlay.effects = next;
  runEffectsAnimationLoop();
}

function createInitialState(
  scale: GameScale,
  theme: TerrainTheme = 'balanced',
  layout: DeploymentLayout = 'top_bottom',
): TabletopState {
  const { width, height } = getTableDimensions(scale);
  const terrains = generateThemedTerrain(scale, theme);
  return {
    phase: 'setup',
    scale,
    terrainTheme: theme,
    deploymentLayout: layout,
    tableWidth: width,
    tableHeight: height,
    round: 1,
    maxRounds: 4,
    turnSide: 'player',
    firstFinishedSide: null,
    playerVp: 0,
    aiVp: 0,
    rollMode: 'auto',
    dragMode: 'unit',
    playerRosterRaw: scale === 'skirmish' ? DEMO_SKIRMISH_PLAYER : DEMO_FULL_PLAYER,
    aiRosterRaw: scale === 'skirmish' ? DEMO_SKIRMISH_AI : DEMO_FULL_AI,
    terrains,
    objectives: createDefaultObjectives(scale, terrains),
    units: [],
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
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pushUndo(): void {
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 25) undoStack.shift();
}

function saveState(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function loadState(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TabletopState;
      if (parsed && parsed.phase && Array.isArray(parsed.terrains)) {
        state = parsed;
      }
    }
  } catch {
    // ignore corrupted save
  }
}

function addLog(side: 'player' | 'ai' | 'system', summary: string, details?: string): void {
  state.log.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    round: state.round,
    side,
    summary,
    details,
  });
  if (state.log.length > 60) state.log.pop();
}

function evacuateDestroyedTransports(): void {
  const destroyedTransports = state.units.filter(
    (u) => u.transportCapacity !== null && u.activity === 'destroyed',
  );
  for (const transport of destroyedTransports) {
    const passengers = state.units.filter(
      (u) => u.embarkedInId === transport.id && u.activity !== 'destroyed',
    );
    for (const p of passengers) {
      disembarkUnitFromTransport(
        p,
        transport,
        state.terrains,
        state.tableWidth,
        state.tableHeight,
        state.units,
        true,
      );
      p.morale = 'shaken';
      const dRes = resolveDangerousTerrainTest(p, `Ewakuacja z wraku ${transport.name}`);
      addLog(
        p.side,
        `💥 ${transport.name} zniszczony! ${p.name} ewakuuje się w 6" i staje się SHAKEN.${dRes ? ` ${dRes.summary}` : ''}`,
      );
    }
  }
}

function buildUnitsFromRosters(): void {
  const detected =
    detectScaleFromRoster(state.playerRosterRaw) ?? detectScaleFromRoster(state.aiRosterRaw);
  const theme = state.terrainTheme ?? 'balanced';
  const layout = state.deploymentLayout ?? 'top_bottom';
  if (detected && detected !== state.scale) {
    state.scale = detected;
    const dim = getTableDimensions(detected);
    state.tableWidth = dim.width;
    state.tableHeight = dim.height;
    state.terrains = generateThemedTerrain(detected, theme);
    state.objectives = createDefaultObjectives(detected, state.terrains);
  }

  const playerUnits = parseRosterToUnits(
    state.playerRosterRaw,
    'player',
    state.scale,
    state.tableWidth,
    state.tableHeight,
  );
  const aiUnits = parseRosterToUnits(
    state.aiRosterRaw,
    'ai',
    state.scale,
    state.tableWidth,
    state.tableHeight,
  );
  state.units = [...playerUnits, ...aiUnits];
  deployUnitsInZones(
    state.units,
    layout,
    state.terrains,
    state.tableWidth,
    state.tableHeight,
  );
  autoLoadAiTransports(state.units);
  state.round = 1;
  state.turnSide = 'player';
  state.firstFinishedSide = null;
  state.playerVp = 0;
  state.aiVp = 0;
  state.gameOver = false;
  state.gameOverVerdict = undefined;
  gameOverModalOpen = false;
  state.selectedUnitId = playerUnits[0]?.id ?? null;
  state.selectedModelId = null;
  state.targetUnitId = null;
  state.selectedWeaponId = playerUnits[0] ? getSortedUnitWeapons(playerUnits[0])[0]?.id ?? null : null;
  state.log = [];
  overlay.aiPath = [];
  addLog(
    'system',
    `Załadowano bitwę (${state.scale === 'skirmish' ? 'Skirmish 48"×48"' : 'Pełna Skala 72"×48"'}): Gracz ${playerUnits.length} unitów vs AI ${aiUnits.length} unitów.`,
  );
}

function renderSetupView(): string {
  return `
    <header class="topbar">
      <div class="brand">
        <h1>⚔️ OPR Tabletop 2D (Co-Op vs AI)</h1>
        <span class="pill">Widok z góry • LOS • Osłony • Auto/Ręczne kości</span>
      </div>
      <div class="toolbar">
        <button class="btn" data-action="load-demo-skirmish">Załaduj Demo Skirmish (GFF 48"×48")</button>
        <button class="btn" data-action="load-demo-full">Załaduj Demo Pełna Skala (GF 72"×48")</button>
        <button class="btn" data-action="open-guide">📖 Ściągawka zasad</button>
      </div>
    </header>
    <div class="setup-container">
      <div class="card">
        <h2>1. Wybierz skalę stołu i wklej rozpiski z ArmyForge</h2>
        <div class="row" style="margin-bottom: 10px;">
          <button class="btn ${state.scale === 'skirmish' ? 'btn-active' : ''}" data-action="set-scale" data-scale="skirmish">
            Skirmish — GFF / AoFS (48"×48")
          </button>
          <button class="btn ${state.scale === 'full' ? 'btn-active' : ''}" data-action="set-scale" data-scale="full">
            Pełna Skala — GF / AoF (72"×48")
          </button>
          <span class="muted">Skala jest też wykrywana automatycznie z nagłówka [GFF]/[AOFS]/[GF]/[AOF].</span>
        </div>

        <div class="setup-grid">
          <div>
            <div class="row-between" style="margin-bottom:6px;">
              <strong style="color:#93c5fd;">🔵 Rozpiska Gracza (ArmyForge Text)</strong>
            </div>
            <textarea class="roster-input" id="player-roster-input">${escapeHtml(state.playerRosterRaw)}</textarea>
          </div>
          <div>
            <div class="row-between" style="margin-bottom:6px;">
              <strong style="color:#fca5a5;">🔴 Rozpiska AI (ArmyForge Text)</strong>
            </div>
            <textarea class="roster-input" id="ai-roster-input">${escapeHtml(state.aiRosterRaw)}</textarea>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 340px;gap:14px;align-items:start;margin:12px 0 14px;">
          <div>
            <h3 style="margin:0 0 6px;color:var(--accent);font-size:13.5px;">2. Tematyczny stół (klasy terenów OPR v3.6)</h3>
            <div class="row" style="margin-bottom:12px;">
              ${TERRAIN_THEMES.map(
                (th) => `
                  <button class="btn btn-sm ${(state.terrainTheme ?? 'balanced') === th.id ? 'btn-active' : ''}" data-action="set-theme" data-theme="${th.id}" title="${escapeHtml(th.desc)}">
                    ${escapeHtml(th.label)}
                  </button>
                `,
              ).join('')}
            </div>

            <h3 style="margin:0 0 6px;color:var(--accent);font-size:13.5px;">3. Strefy rozstawienia</h3>
            <div class="row">
              ${DEPLOYMENT_LAYOUTS.map(
                (dl) => `
                  <button class="btn btn-sm ${(state.deploymentLayout ?? 'top_bottom') === dl.id ? 'btn-active' : ''}" data-action="set-layout" data-layout="${dl.id}">
                    ${escapeHtml(dl.label)}
                  </button>
                `,
              ).join('')}
            </div>
          </div>

          <div style="background:#090d16;border:1px solid var(--border);border-radius:8px;padding:8px;">
            <div class="row-between" style="margin-bottom:6px;">
              <span class="small" style="color:var(--accent);font-weight:600;">👁️ Podgląd stołu i stref (${state.tableWidth}"×${state.tableHeight}")</span>
              <button class="btn btn-sm" data-action="regen-terrain" title="Przelosuj układ terenów">🎲</button>
            </div>
            <canvas id="setup-preview-canvas" width="320" height="220" style="width:100%;height:auto;display:block;border-radius:4px;"></canvas>
            <div class="muted" style="margin-top:5px;font-size:11px;">
              🔵 Gracz • 🔴 AI • 🟡 Znaczniki • 🧱 Blocking • 🛡️/🪖 Cover • 🌲 Las • ☢️ Dangerous
            </div>
          </div>
        </div>

        <div class="row-between">
          <span class="muted">Przed 1. rundą możesz dowolnie przestawić wylosowane jednostki w strefie i rzucić na inicjatywę.</span>
          <div class="row">
            <button class="btn" data-action="start-tour">❓ Jak grać</button>
            <button class="btn" data-action="go-terrain">🗺️ Edytor Stołu</button>
            <button class="btn btn-primary" data-action="go-deploy">🎲 Rozstawienie i Start</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderTerrainSidebar(): string {
  const selected = state.terrains.find((t) => t.id === state.selectedTerrainId);
  return `
    <div class="card">
      <h2>🗺️ Edytor Stołu (${state.tableWidth}"×${state.tableHeight}")</h2>
      <p class="muted" style="margin-top:0;">Przeciągaj tereny, znaczniki celów lub modele bezpośrednio na mapie. Kółko myszy = zoom.</p>
      <div class="row" style="margin-bottom:8px;">
        <button class="btn btn-primary" data-action="regen-terrain">🎲 Losuj nowy stół</button>
        <button class="btn" data-action="clear-terrain">🗑️ Wyczyść tereny</button>
      </div>
      <div class="row">
        <button class="btn btn-sm" data-action="add-terrain" data-preset="building">+ 🧱 Budynek</button>
        <button class="btn btn-sm" data-action="add-terrain" data-preset="rock">+ 🪨 Skała (okrągła)</button>
        <button class="btn btn-sm" data-action="add-terrain" data-preset="trench">+ 🪖 Okop</button>
        <button class="btn btn-sm" data-action="add-terrain" data-preset="forest">+ 🌲 Gęsty Las</button>
        <button class="btn btn-sm" data-action="add-terrain" data-preset="ruins">+ 🏚️ Ruiny</button>
        <button class="btn btn-sm" data-action="add-terrain" data-preset="barricade">+ 🛡️ Barykada</button>
        <button class="btn btn-sm" data-action="add-terrain" data-preset="dangerous">+ ☢️ Zagrożenie</button>
      </div>
    </div>

    ${
      selected
        ? `
      <div class="card">
        <h3>Wybrany teren: ${escapeHtml(selected.name)}</h3>
        <div class="muted" style="margin-bottom:8px;">${escapeHtml(formatTerrainTraits(selected) || TERRAIN_META[selected.kind].shortDesc)}</div>
        <div class="row" style="margin-bottom:6px;">
          <button class="btn btn-sm" data-action="toggle-terrain-shape">${selected.shape === 'circle' ? '⬜ Zmień na Prostokąt' : '⚪ Zmień na Okrąg'}</button>
          <button class="btn btn-sm" data-action="rotate-terrain" data-delta="-15">↺ -15°</button>
          <button class="btn btn-sm" data-action="rotate-terrain" data-delta="15">↻ +15°</button>
          <button class="btn btn-sm" data-action="resize-terrain" data-dw="1" data-dh="0">Szer. +1"</button>
          <button class="btn btn-sm" data-action="resize-terrain" data-dw="-1" data-dh="0">Szer. -1"</button>
          <button class="btn btn-sm" data-action="resize-terrain" data-dw="0" data-dh="1">Wys. +1"</button>
          <button class="btn btn-sm" data-action="resize-terrain" data-dw="0" data-dh="-1">Wys. -1"</button>
        </div>
        <button class="btn btn-danger btn-sm" data-action="delete-terrain">Usuń teren</button>
      </div>
    `
        : `<div class="card"><span class="muted">Kliknij dowolny teren na mapie, aby zmienić kształt, obrócić, zmienić rozmiar lub usunąć.</span></div>`
    }

    <div class="card">
      <h3>Legenda cech terenów OPR v3.6 i Stref VP</h3>
      <div class="legend-grid">
        <div>🧱 <strong>Blocking:</strong> Impassable + blokuje LOS</div>
        <div>🛡️ <strong>Cover:</strong> +1 Def w/za osłoną</div>
        <div>🪖 <strong>Okop:</strong> +1 Def <em>tylko w środku</em></div>
        <div>🌫️ <strong>Dense:</strong> nie widać na wylot</div>
        <div>🌲 <strong>Difficult:</strong> ruch maks. 6"</div>
        <div>🏚️ <strong>Unstable:</strong> Dangerous przy ruchu &gt;6"</div>
        <div>☢️ <strong>Dangerous:</strong> auto-test na 1</div>
        <div>🟡 <strong>Znacznik (Strefa VP, 3"):</strong> przejmowany na koniec rundy</div>
      </div>
      <div class="muted" style="margin-top:8px;font-size:11.5px;line-height:1.45;">
        <strong>🟡 Strefy VP (Znaczniki Celów):</strong> przerywany okrąg o promieniu <code>3"</code> wokół numeru to strefa kontroli znacznika. Na koniec każdej z 4 rund strona, której oddział stoi w <code>3"</code> (bez wrogów w <code>3"</code>), przejmuje znacznik (niebieski = Gracz, czerwony = AI) i dostaje <strong>+1 VP (Victory Point)</strong> za każdy kontrolowany znacznik. Przejęty znacznik pozostaje Twój nawet po odejściu, dopóki wróg nie wejdzie w <code>3"</code> (wtedy staje się sporny/neutralny).
      </div>
    </div>

    <div class="card">
      <div class="row-between">
        <button class="btn" data-action="go-setup">← Rozpiski</button>
        <button class="btn btn-success" data-action="go-deploy-from-terrain">🎲 Rozstawienie →</button>
      </div>
    </div>
  `;
}

function renderDeploySidebar(): string {
  const layoutLabel =
    DEPLOYMENT_LAYOUTS.find((l) => l.id === (state.deploymentLayout ?? 'top_bottom'))?.label ??
    'Góra / Dół';
  const themeLabel =
    TERRAIN_THEMES.find((t) => t.id === (state.terrainTheme ?? 'balanced'))?.label ??
    'Klasyczny';
  const specialDeployUnits = state.units
    .filter((u) => u.side === 'player' && unitHasRule(u, /\b(Scout|Ambush|Infiltrate|Vanguard)\b/i))
    .map((u) => u.name);

  const playerTransports = state.units.filter(
    (u) => u.side === 'player' && u.transportCapacity !== null && u.activity !== 'destroyed',
  );
  const transportDeployHtml =
    playerTransports.length > 0
      ? `
      <div class="card">
        <h3>🚐 Załadunek Transportów (przed Rundą 1)</h3>
        ${playerTransports
          .map((tr) => {
            const used = getTransportUsedSlots(tr, state.units);
            const embarked = state.units.filter((u) => u.embarkedInId === tr.id);
            const eligible = state.units.filter((u) => canUnitEmbarkIn(u, tr, state.units, false));
            return `
              <div style="margin-bottom:8px;">
                <div class="small"><strong>${escapeHtml(tr.name)}</strong> (${used}/${tr.transportCapacity} miejsc)</div>
                ${
                  embarked.length > 0
                    ? `<div class="row" style="margin-top:4px;">${embarked
                        .map(
                          (p) =>
                            `<button class="btn btn-sm" data-action="deploy-disembark" data-unit-id="${escapeHtml(p.id)}">🚪 Wyładuj: ${escapeHtml(p.name)}</button>`,
                        )
                        .join('')}</div>`
                    : ''
                }
                ${
                  eligible.length > 0
                    ? `<div class="row" style="margin-top:4px;">${eligible
                        .map(
                          (p) =>
                            `<button class="btn btn-sm btn-primary" data-action="deploy-embark" data-unit-id="${escapeHtml(p.id)}" data-transport-id="${escapeHtml(tr.id)}">🚐 Załaduj: ${escapeHtml(p.name)}</button>`,
                        )
                        .join('')}</div>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `
      : '';

  return `
    <div class="card" style="border-color:var(--accent);">
      <h2>🎯 Faza Rozstawienia (przed Rundą 1)</h2>
      <p class="muted" style="margin-top:0;">
        Stół: <strong>${escapeHtml(themeLabel)}</strong><br/>
        Strefy: <strong>${escapeHtml(layoutLabel)}</strong>
      </p>
      <p class="small">
        Ustaw swoje jednostki wewnątrz <strong>niebieskiej strefy rozstawienia</strong> (wyjście poza strefę jest zablokowane, chyba że jednostka ma <code>Scout</code> / <code>Ambush</code> / <code>Infiltrate</code>).
      </p>
      ${
        specialDeployUnits.length > 0
          ? `<div class="small" style="color:#93c5fd;margin-bottom:8px;">🔭 Rozszerzone rozstawienie: <strong>${escapeHtml(specialDeployUnits.join(', '))}</strong></div>`
          : ''
      }
      <div class="row" style="margin-bottom:10px;">
        <button class="btn btn-sm" data-action="regen-terrain">🗺️ Losuj nowy teren</button>
        <button class="btn btn-sm" data-action="reroll-deploy">🎲 Przelosuj jednostki</button>
        <button class="btn btn-sm" data-action="go-terrain">✏️ Edytuj teren</button>
      </div>
      <button class="btn btn-success" style="width:100%;padding:10px;font-size:13.5px;" data-action="roll-first-player-and-start">
        ⚔️ Losuj 1. gracza i Start Rundy 1
      </button>
    </div>

    ${transportDeployHtml}

    <div class="card">
      <div class="row-between">
        <button class="btn" data-action="go-setup">← Zmień rozpiski / stół</button>
      </div>
    </div>
  `;
}

function renderSelectedUnitCard(unit: TabletopUnit): string {
  const aliveModels = unit.models.filter((m) => m.alive);
  const alive = aliveModels.length;
  const moved = getUnitMaxMovedDistance(unit, state.terrains, state.tableWidth, state.tableHeight);
  const coherency = checkUnitCoherency(unit);
  const isActivated = unit.activity === 'activated';
  const isDestroyed = unit.activity === 'destroyed';
  const usedIds = unit.usedWeaponIds ?? [];
  const target = state.units.find(
    (u) => u.id === state.targetUnitId && u.side !== unit.side && u.activity !== 'destroyed',
  );
  const sortedWeapons = getSortedUnitWeapons(unit);
  const selectedWeapon =
    sortedWeapons.find((w) => w.id === state.selectedWeaponId) ?? sortedWeapons[0] ?? null;

  const hpBadge =
    unit.models.length === 1 && unit.models[0].maxWounds > 1
      ? `HP ${Math.max(0, unit.models[0].maxWounds - unit.models[0].wounds)}/${unit.models[0].maxWounds}`
      : `${alive}/${unit.models.length} mod.`;

  const maxAdvance = getEffectiveMaxMove(unit, 'advance', state.terrains);
  const maxRush = getEffectiveMaxMove(unit, 'rush', state.terrains);
  const isRushing = moved > maxAdvance + 0.15 || unit.currentAction === 'rush';
  const isInMelee = unit.currentAction === 'charge' || unit.attackKindUsed === 'melee';

  const isShaken = unit.morale === 'shaken';

  const weaponOptions = sortedWeapons
    .map((w) => {
      const usedLimited = (unit.usedLimitedWeaponIds ?? []).includes(w.id);
      const usedTag = usedLimited
        ? ' [⛔ Limited — zużyta]'
        : usedIds.includes(w.id)
          ? ' [✓ Użyta]'
          : '';
      const effCount = getEffectiveWeaponCount(unit, w);
      const countNote =
        unit.models.length > 1 && effCount !== w.count ? ` (${effCount}/${w.count} żywych)` : '';
      const assault = isAssaultWeapon(w);
      const rangedBlocked = w.range > 0 && !assault && (isRushing || isInMelee);
      const noCarrier = effCount <= 0;
      const blockTag = isShaken
        ? ' [⛔ SHAKEN]'
        : usedLimited
          ? ''
          : noCarrier
            ? ' [⛔ 0 modeli]'
            : rangedBlocked
              ? isInMelee
                ? ' [⛔ Szarża — tylko Assault/Wręcz]'
                : ' [⛔ Rush — brak strzału]'
              : '';
      const disabledAttr =
        isShaken || usedLimited || noCarrier || rangedBlocked
          ? 'disabled style="color:#64748b;"'
          : '';
      return `<option value="${escapeHtml(w.id)}" ${selectedWeapon?.id === w.id ? 'selected' : ''} ${disabledAttr}>${escapeHtml(w.raw)}${countNote}${usedTag}${blockTag}</option>`;
    })
    .join('');

  const selectedWeaponGrayed = Boolean(
    selectedWeapon &&
      (isShaken ||
        (unit.usedLimitedWeaponIds ?? []).includes(selectedWeapon.id) ||
        getEffectiveWeaponCount(unit, selectedWeapon) <= 0 ||
        (selectedWeapon.range > 0 && !isAssaultWeapon(selectedWeapon) && (isRushing || isInMelee))),
  );

  const playerLockedByAiTurn = unit.side === 'player' && isPlayerTurnLocked();

  const isEmbarked = Boolean(unit.embarkedInId);
  const carrierUnit = isEmbarked
    ? state.units.find((t) => t.id === unit.embarkedInId) ?? null
    : null;
  const nearbyTransports =
    !isEmbarked && !isActivated && !playerLockedByAiTurn && !unit.hasAttacked
      ? state.units.filter((t) => canUnitEmbarkIn(unit, t, state.units, true))
      : [];

  let combatHtml = isDestroyed
    ? `<div class="small" style="color:#fca5a5;margin-top:6px;">💀 Jednostka została zniszczona — jej aktywacja zakończyła się automatycznie.</div>`
    : isActivated
      ? `<div class="muted" style="margin-top:6px;">✓ Jednostka zakończyła już aktywację w tej rundzie. Kliknij <strong>🔓 Odblokuj</strong>, jeśli chcesz wprowadzić korektę.</div>`
    : playerLockedByAiTurn
      ? `<div class="small" style="color:#fca5a5;margin-top:6px;">🔴 <strong>Teraz tura AI</strong> — kliknij <strong>🤖 Wykonaj Ruch AI</strong>, zanim aktywujesz kolejną swoją jednostkę.</div>`
      : unit.consolidatePending
        ? `<div class="small" style="color:#86efac;margin-top:6px;">🏃 <strong>Konsolidacja (maks. 3")</strong> — pokonałeś wroga w walce wręcz! Przeciągnij oddział o maks. 3" w wybranym kierunku, a potem kliknij <strong>✓ Zakończ Konsolidację</strong>.</div>`
        : isEmbarked
        ? `<div class="small" style="color:#93c5fd;margin-top:6px;">🚐 Jednostka znajduje się wewnątrz <strong>${escapeHtml(carrierUnit?.name ?? 'Transportu')}</strong> (nie może strzelać ze środka). Kliknij <strong>🚪 Wysiądź (6")</strong>, aby rozstawić ją w promieniu 6" i działać w tej aktywacji.</div>`
        : isShaken
          ? `<div class="small" style="color:#fde68a;margin-top:6px;">⚠️ Jednostka jest <strong>SHAKEN</strong> — nie może się ruszać ani atakować. Kliknij <strong>🛡️ Odpocznij (zdejmij Shaken)</strong>, aby zużyć aktywację na odzyskanie morale.</div>`
          : `<div class="muted" style="margin-top:6px;">Kliknij <strong>wrogą</strong> jednostkę na mapie (lub 🎯 na liście), aby sprawdzić LOS i wykonać atak.</div>`;

  if (
    target &&
    selectedWeapon &&
    !isActivated &&
    !isDestroyed &&
    !isShaken &&
    !playerLockedByAiTurn &&
    !isEmbarked &&
    !unit.consolidatePending
  ) {
    const useCheck = canUnitUseWeapon(unit, selectedWeapon, state.terrains);
    const plan = buildAttackPlan(unit, target, selectedWeapon, state.terrains, state.units);
    const los = evaluateUnitLOS(
      unit,
      target,
      state.terrains,
      selectedWeapon.range > 0 ? selectedWeapon.range : undefined,
      state.units,
    );
    const losLabel =
      selectedWeapon.range === 0
        ? `Walka wręcz (${los.minDistance.toFixed(1)}")`
        : los.status === 'clear'
          ? `🟢 CLEAR (${los.minDistance.toFixed(1)}", ${los.shootersWithLos}/${los.totalAliveShooters} modeli)`
          : los.status === 'cover'
            ? `🟡 COVER +1 Def (${los.minDistance.toFixed(1)}", ${los.shootersWithLos}/${los.totalAliveShooters} modeli)`
            : `🔴 BLOCKED / poza zasięgiem (${los.minDistance.toFixed(1)}")`;

    const notesHtml =
      plan.notes.length > 0
        ? `<div class="muted">Modyfikatory: ${escapeHtml(plan.notes.join(' • '))}</div>`
        : '';

    const eligibleOtherWeapons = unit.weapons.filter(
      (w) =>
        canUnitUseWeapon(unit, w, state.terrains).ok &&
        (w.range > 0) === (selectedWeapon.range > 0) &&
        buildAttackPlan(unit, target, w, state.terrains).totalAttacks > 0,
    );

    const rollControls = !useCheck.ok
      ? `<div class="small" style="color:#f59e0b;">⛔ ${escapeHtml(useCheck.reason ?? 'Broń niedostępna')}</div>`
      : state.rollMode === 'auto'
        ? `
          <div class="row">
            <button class="btn btn-primary" data-action="execute-auto-attack" ${plan.totalAttacks === 0 ? 'disabled' : ''}>
              🎲 Atakuj (${plan.totalAttacks} kości na ${plan.hitTarget}+)
            </button>
            ${
              eligibleOtherWeapons.length >= 2
                ? `<button class="btn btn-success btn-sm" data-action="execute-all-auto-attacks">
                     🔥 Wszystkie bronie (${eligibleOtherWeapons.length})
                   </button>`
                : ''
            }
          </div>
        `
        : `
          <div class="small" style="color:#fde68a;">
            ✋ Rzuć fizycznymi kośćmi: <strong>${plan.totalAttacks} kości na ${plan.hitTarget}+</strong>, obrona celu: <strong>D${target.defense}+ → ${plan.defenseTarget}+</strong>${plan.targetRegeneration ? ' (+ Regen 5+)' : ''}.
          </div>
          <div class="manual-grid">
            <label>Trafienia (Hits)
              <input type="number" id="manual-hits" min="0" max="200" value="${Math.round(plan.totalAttacks * ((7 - plan.hitTarget) / 6))}" />
            </label>
            <label>Nieudane obrony (Wounds)
              <input type="number" id="manual-wounds" min="0" max="200" value="0" />
            </label>
            ${
              plan.targetRegeneration
                ? `<label>Obronione przez Regen (5+)
                     <input type="number" id="manual-regen" min="0" max="200" value="0" />
                   </label>`
                : ''
            }
          </div>
          <button class="btn btn-success" data-action="execute-manual-attack">
            ✅ Zastosuj wynik z fizycznych kości
          </button>
        `;

    const targetAlive = target.models.filter((m) => m.alive);
    const targetDamaged = targetAlive.find((m) => m.wounds > 0);
    const targetHpSummary =
      target.models.length === 1 && target.models[0].maxWounds > 1
        ? `HP ${Math.max(0, target.models[0].maxWounds - target.models[0].wounds)}/${target.models[0].maxWounds}${target.models[0].wounds > 0 ? ` (-${target.models[0].wounds})` : ''}`
        : `${targetAlive.length}/${target.models.length} mod.${targetDamaged ? ` (-${targetDamaged.wounds} HP)` : ''}`;

    const targetWeaponsText = target.weapons.map((w) => w.raw).join(', ');
    const targetDetailsHtml = `
      <div class="muted" style="border-top:1px solid rgba(148,163,184,0.2);padding-top:4px;margin-top:2px;">
        <div><strong>Statystyki celu:</strong> Q${target.quality}+ D${target.defense}+${target.morale === 'shaken' ? ' • <span style="color:#f59e0b;">SHAKEN</span>' : ''}${target.fatigued ? ' • <span style="color:#f87171;">⚡ FATIGUED</span>' : ''}</div>
        ${target.rawRules ? `<div><strong>Zasady:</strong> ${escapeHtml(target.rawRules)}</div>` : ''}
        ${targetWeaponsText ? `<div><strong>Broń celu:</strong> ${escapeHtml(targetWeaponsText)}</div>` : ''}
      </div>
    `;

    combatHtml = `
      <div class="attack-box">
        <div class="row-between">
          <strong>Cel: ${escapeHtml(target.name)} <span class="pill ${targetDamaged ? 'pill-ai' : ''}">${targetHpSummary}</span></strong>
          <span class="small">${losLabel}</span>
        </div>
        ${targetDetailsHtml}
        <div class="small">
          Ataki: <strong>${plan.totalAttacks}</strong> • Trafienie: <strong>${plan.hitTarget}+</strong> • Obrona celu: <strong>D${target.defense}+ → ${plan.defenseTarget}+</strong> (AP ${plan.ap}${plan.coverBonus ? ', Cover +1' : ''})
        </div>
        ${notesHtml}
        ${rollControls}
      </div>
    `;
  }

  return `
    <div class="card">
      <h2>
        <span>${unit.side === 'player' ? '🔵' : '🔴'} ${escapeHtml(unit.name)} ${isActivated ? '✓' : ''}</span>
        <span class="pill">Q${unit.quality}+ D${unit.defense}+ • ${hpBadge}</span>
      </h2>
      ${unit.rawRules ? `<div class="muted" style="margin-bottom:6px;">${escapeHtml(unit.rawRules)}</div>` : ''}
      <div class="row-between small" style="margin-bottom:6px;">
        <span>
          Ruch: <strong>${moved.toFixed(1)}" / ${maxRush}"</strong>
          ${isRushing ? ' <span class="pill pill-warn" style="padding:1px 6px;font-size:10.5px;">RUSH (brak strzału)</span>' : ''}
          ${unit.fatigued ? ' <span class="pill pill-ai" style="padding:1px 6px;font-size:10.5px;">⚡ FATIGUED (melee 6+)</span>' : ''}
          ${unit.hasAttacked && !isActivated ? ' <span class="pill" style="padding:1px 6px;font-size:10.5px;">🔒 Po ataku (brak ruchu)</span>' : ''}
        </span>
        ${
          !coherency.coherent
            ? `<span style="color:#f87171;font-weight:700;">⚠️ Złamana kohezja (&gt;1")!</span>`
            : `<span style="color:#4ade80;">✓ Kohezja OK</span>`
        }
      </div>
      <div class="row" style="margin-bottom:8px;">
        <button class="btn btn-sm ${unit.morale === 'shaken' ? 'btn-danger' : ''}" data-action="toggle-morale" data-unit-id="${escapeHtml(unit.id)}">
          Morale: ${unit.morale === 'shaken' ? 'SHAKEN' : 'Normal'}
        </button>
        <button class="btn btn-sm" data-action="roll-morale" data-unit-id="${escapeHtml(unit.id)}">🎲 Test Morale</button>
        <button class="btn btn-sm" data-action="add-wound" data-unit-id="${escapeHtml(unit.id)}" title="Zadaj 1 ranę ręcznie">+1 Rana</button>
        <button class="btn btn-sm" data-action="heal-wound" data-unit-id="${escapeHtml(unit.id)}" title="Cofnij 1 ranę ręcznie">-1 Rana</button>
        ${
          isEmbarked && !isActivated && !playerLockedByAiTurn && unit.side === 'player'
            ? `<button class="btn btn-sm btn-primary" data-action="play-disembark" data-unit-id="${escapeHtml(unit.id)}">🚪 Wysiądź (6")</button>`
            : ''
        }
        ${nearbyTransports
          .map(
            (tr) =>
              `<button class="btn btn-sm btn-primary" data-action="play-embark" data-unit-id="${escapeHtml(unit.id)}" data-transport-id="${escapeHtml(tr.id)}">🚐 Wsiądź do ${escapeHtml(tr.name)}</button>`,
          )
          .join('')}
        ${
          alive > 1 && !isActivated && !unit.hasAttacked && !isEmbarked
            ? `<button class="btn btn-sm" data-action="regroup-unit" data-unit-id="${escapeHtml(unit.id)}" title="Zbierz rozbite modele z powrotem w zwartą formację">🧲 Sklej oddział</button>`
            : ''
        }
        ${
          isDestroyed
            ? ''
            : unit.consolidatePending
              ? `<button class="btn btn-sm btn-success" data-action="finish-unit-activation" data-unit-id="${escapeHtml(unit.id)}">✓ Zakończ Konsolidację (3")</button>`
              : isActivated
                ? `<button class="btn btn-sm" data-action="unlock-unit-activation" data-unit-id="${escapeHtml(unit.id)}">🔓 Odblokuj (korekcja)</button>`
                : isShaken && !unit.hasMoved && !unit.hasAttacked
                  ? `<button class="btn btn-sm btn-primary" data-action="rally-shaken" data-unit-id="${escapeHtml(unit.id)}" ${playerLockedByAiTurn ? 'disabled' : ''}>🛡️ Odpocznij (zdejmij Shaken)</button>`
                  : unit.pendingMelee
                    ? `<button class="btn btn-sm btn-success" data-action="finish-unit-activation" data-unit-id="${escapeHtml(unit.id)}" ${playerLockedByAiTurn ? 'disabled' : ''}>⚔️ Zakończ walkę (Kontra + Morale)</button>`
                    : `<button class="btn btn-sm btn-success" data-action="finish-unit-activation" data-unit-id="${escapeHtml(unit.id)}" ${playerLockedByAiTurn ? 'disabled' : ''}>✓ Zakończ aktywację</button>`
        }
      </div>
      ${
        unit.weapons.length > 0
          ? `<label class="small muted" style="display:block;margin-bottom:4px;">Broń (w jednej aktywacji możesz użyć wszystkich broni tego samego typu):</label>
             <select id="weapon-select" ${selectedWeaponGrayed ? 'style="opacity:0.5;color:#94a3b8;"' : ''}>${weaponOptions}</select>`
          : ''
      }
      ${combatHtml}
    </div>
  `;
}

function isPlayerTurnLocked(): boolean {
  if (state.phase !== 'play') return false;
  if (state.gameOver) return true;
  const readyAi = state.units.filter((u) => u.side === 'ai' && u.activity === 'ready').length;
  return state.turnSide === 'ai' && readyAi > 0;
}

function getCommittedActiveUnit(): TabletopUnit | null {
  if (state.phase !== 'play') return null;
  return (
    state.units.find(
      (u) =>
        u.activity !== 'activated' &&
        u.activity !== 'destroyed' &&
        (u.hasMoved || u.hasAttacked || u.consolidatePending),
    ) ?? null
  );
}

function renderPlaySidebar(): string {
  const selected = state.units.find((u) => u.id === state.selectedUnitId);
  const committedUnit = getCommittedActiveUnit();
  const playerObj = state.objectives.filter((o) => o.owner === 'player').length;
  const aiObj = state.objectives.filter((o) => o.owner === 'ai').length;
  const remainingPlayer = state.units.filter(
    (u) => u.side === 'player' && u.activity !== 'activated' && u.activity !== 'destroyed',
  ).length;
  const readyAi = state.units.filter((u) => u.side === 'ai' && u.activity === 'ready').length;
  const roundDone = canEndRound(state);
  const aiBtnLockedByTurn = state.turnSide === 'player' && remainingPlayer > 0;

  const renderList = (side: 'player' | 'ai') =>
    state.units
      .filter((u) => u.side === side)
      .map((u) => {
        const alive = u.models.filter((m) => m.alive).length;
        const damaged = u.models.find((m) => m.alive && m.wounds > 0);
        const canTarget =
          Boolean(selected) &&
          selected!.side !== u.side &&
          u.activity !== 'destroyed' &&
          !u.embarkedInId;
        const trNote =
          u.transportCapacity !== null
            ? ` 🚐${getTransportUsedSlots(u, state.units)}/${u.transportCapacity}`
            : u.embarkedInId
              ? ` 🚐w: ${state.units.find((t) => t.id === u.embarkedInId)?.name ?? 'Transport'}`
              : '';
        const statText =
          (u.models.length === 1 && u.models[0].maxWounds > 1
            ? `HP ${Math.max(0, u.models[0].maxWounds - u.models[0].wounds)}/${u.models[0].maxWounds}`
            : `[${alive}/${u.models.length}]${damaged ? ` (-${damaged.wounds} HP)` : ''}`) + trNote;
        const statColor = damaged ? 'style="color:#fca5a5;font-weight:700;"' : 'class="muted"';
        const cls = [
          'unit-list-item',
          u.id === state.selectedUnitId ? 'is-selected' : '',
          canTarget && u.id === state.targetUnitId ? 'is-target' : '',
          u.activity === 'activated' ? 'is-done' : '',
          u.activity === 'destroyed' ? 'is-dead' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `
          <div class="${cls}" data-action="pick-unit" data-unit-id="${escapeHtml(u.id)}">
            <div>
              <strong>${u.activity === 'activated' ? '✓ ' : ''}${escapeHtml(u.name)}</strong>
              <span ${statColor}> ${statText}</span>
              ${u.morale === 'shaken' ? '<span style="color:#f59e0b;font-size:11px;"> SHAKEN</span>' : ''}
              ${u.fatigued ? '<span style="color:#f87171;font-size:11px;"> ⚡FATIGUED</span>' : ''}
            </div>
            ${
              canTarget
                ? `<button class="btn btn-sm" data-action="set-target" data-unit-id="${escapeHtml(u.id)}" title="Ustaw jako cel">🎯</button>`
                : ''
            }
          </div>
        `;
      })
      .join('');

  const logHtml =
    state.log.length === 0
      ? '<div class="muted">Brak wpisów.</div>'
      : state.log
          .slice(0, 25)
          .map(
            (e) => `
          <div class="log-entry ${e.side}">
            <div><strong>[R${e.round}]</strong> ${escapeHtml(e.summary)}</div>
            ${e.details ? `<div class="muted">${escapeHtml(e.details)}</div>` : ''}
          </div>
        `,
          )
          .join('');

  const latestLog = state.log[0] ?? null;
  const latestLogHtml = latestLog
    ? `
      <div style="border-top:1px solid var(--border);margin-top:8px;padding-top:6px;">
        <button
          type="button"
          data-action="toggle-last-log"
          style="width:100%;display:flex;align-items:center;justify-content:space-between;background:transparent;border:none;color:var(--muted);font-size:11.5px;font-weight:600;padding:2px 0;cursor:pointer;"
          title="Zwiń lub rozwiń ostatni wpis z dziennika"
        >
          <span>📜 Ostatni wpis z dziennika</span>
          <span>${lastLogCollapsed ? '▸ Rozwiń' : '▾ Zwiń'}</span>
        </button>
        ${
          lastLogCollapsed
            ? ''
            : `
              <div class="log-entry ${latestLog.side}" style="margin-top:5px;">
                <div><strong>[R${latestLog.round}]</strong> ${escapeHtml(latestLog.summary)}</div>
                ${latestLog.details ? `<div class="muted">${escapeHtml(latestLog.details)}</div>` : ''}
              </div>
            `
        }
      </div>
    `
    : '';

  return `
    <div class="card" id="tour-ai-panel">
      <div class="row-between" style="margin-bottom:8px;">
        <span class="pill">Runda ${state.round} / ${state.maxRounds}</span>
        <span class="pill ${state.gameOver ? 'pill-player' : isPlayerTurnLocked() ? 'pill-ai' : 'pill-player'}">
          ${state.gameOver ? '🏁 Koniec Bitwy' : roundDone ? '✓ Koniec rundy' : isPlayerTurnLocked() ? '🔴 Tura AI' : '🔵 Tura Gracza'}
        </span>
      </div>
      ${
        state.gameOver
          ? `
            <div style="padding:8px 10px;border-radius:6px;background:rgba(56,189,248,0.12);border:1px solid var(--accent);margin-bottom:8px;">
              <strong>${escapeHtml(state.gameOverVerdict ?? '🏁 Koniec Bitwy')}</strong>
              <div class="small muted" style="margin-top:3px;">Znaczniki: 🔵 ${playerObj} vs 🔴 ${aiObj} • Suma VP: 🔵 ${state.playerVp ?? 0} vs 🔴 ${state.aiVp ?? 0}</div>
            </div>
            <div class="row">
              <button class="btn btn-primary" data-action="open-gameover">🏆 Podsumowanie bitwy</button>
              <button class="btn btn-danger" data-action="go-setup">⚙️ Nowa Gra</button>
            </div>
          `
          : `
            <div class="row">
              <button
                class="btn btn-primary"
                data-action="run-ai"
                ${readyAi === 0 || committedUnit || aiBtnLockedByTurn ? 'disabled' : ''}
                title="${committedUnit ? `Najpierw zakończ aktywację ${escapeHtml(committedUnit.name)} (lub Cofnij)` : aiBtnLockedByTurn ? 'Najpierw wykonaj aktywację swojej jednostki (Gracza)' : ''}"
              >
                🤖 ${aiBtnLockedByTurn ? `Ruch AI (teraz tura Gracza)` : `Wykonaj Ruch AI (${readyAi})`}
              </button>
              <button class="btn ${roundDone ? 'btn-success' : ''}" data-action="end-round" ${committedUnit ? 'disabled' : ''}>
                ${state.round >= state.maxRounds ? '🏁 Zakończ Bitwę (R4)' : '⏭️ Zakończ Rundę'}
              </button>
            </div>
          `
      }
      ${
        committedUnit
          ? `<div class="small" style="color:#fde68a;margin-top:6px;">🔒 Trwa aktywacja: <strong>${escapeHtml(committedUnit.name)}</strong> — kliknij <strong>✓ Zakończ aktywację</strong> lub <strong>↩️ Cofnij</strong>, aby wybrać inną jednostkę.</div>`
          : ''
      }
      ${latestLogHtml}
    </div>

    <div id="tour-active-card">
      ${
        selected
          ? renderSelectedUnitCard(selected)
          : `<div class="card"><span class="muted">Kliknij swoją jednostkę na mapie, aby ją przesuwać (cały oddział lub Shift = pojedynczy model) i atakować.</span></div>`
      }
    </div>

    <div class="card" id="tour-units-panel">
      <h3>🔵 Jednostki Gracza</h3>
      ${renderList('player')}
      <h3 style="margin-top:10px;">🔴 Jednostki AI</h3>
      ${renderList('ai')}
    </div>

    <div class="card" id="tour-log-panel">
      <h3>📜 Dziennik Bitwy</h3>
      <div class="log-list">${logHtml}</div>
    </div>
  `;
}

function renderTabletopShell(): string {
  const isTerrain = state.phase === 'terrain';
  const isDeploy = state.phase === 'deploy';
  const totalObj = state.objectives.length;
  const playerObj = state.objectives.filter((o) => o.owner === 'player').length;
  const aiObj = state.objectives.filter((o) => o.owner === 'ai').length;
  const pVp = state.playerVp ?? 0;
  const aVp = state.aiVp ?? 0;

  return `
    <header class="topbar">
      <div class="brand" id="tour-scoreboard">
        <h1>⚔️ OPR Tabletop 2D</h1>
        <span class="pill">${state.tableWidth}"×${state.tableHeight}"</span>
        <span class="pill pill-player" title="Kontrolowane znaczniki (oraz suma VP z zakończonych rund)">🔵 ${playerObj}/${totalObj} (${pVp} VP)</span>
        <span class="pill pill-ai" title="Kontrolowane znaczniki AI (oraz suma VP z zakończonych rund)">🔴 ${aiObj}/${totalObj} (${aVp} VP)</span>
      </div>
      <div class="toolbar">
        <button class="btn btn-sm ${state.dragMode === 'unit' ? 'btn-active' : ''}" data-action="set-drag-mode" data-mode="unit" title="Przeciąganie jednego modelu przesuwa całą formację">
          🧲 Ruch: Cały oddział
        </button>
        <button class="btn btn-sm ${state.dragMode === 'model' ? 'btn-active' : ''}" data-action="set-drag-mode" data-mode="model" title="Przesuwanie pojedynczych podstawek (albo przytrzymaj Shift)">
          👤 Pojedynczy model
        </button>
        <button class="btn btn-sm ${state.rollMode === 'auto' ? 'btn-active' : ''}" data-action="set-roll-mode" data-mode="auto">
          🎲 Rzuty: Auto
        </button>
        <button class="btn btn-sm ${state.rollMode === 'manual' ? 'btn-active' : ''}" data-action="set-roll-mode" data-mode="manual">
          ✋ Ręczne kości
        </button>
        <button class="btn btn-sm ${state.measureMode ? 'btn-active' : ''}" data-action="toggle-measure">
          📏 Miarka & LOS
        </button>
        <button class="btn btn-sm ${state.showRanges ? 'btn-active' : ''}" data-action="toggle-ranges">
          ⭕ Zasięgi
        </button>
        <button class="btn btn-sm ${(state.viewMode ?? '2.5d') === '2.5d' ? 'btn-active' : ''}" data-action="toggle-view-mode" title="Przełącz widok 2D Taktyczny ↔ 2,5D Stół">
          ${(state.viewMode ?? '2.5d') === '2.5d' ? '🧊 Widok: 2,5D' : '🗺️ Widok: 2D'}
        </button>
        <button class="btn btn-sm" data-action="reset-view">🔍 Reset widoku</button>
        <button class="btn btn-sm" data-action="undo" ${undoStack.length === 0 ? 'disabled' : ''}>↩️ Cofnij</button>
        <button
          class="btn btn-sm"
          data-action="${isTerrain ? 'start-battle-from-terrain' : 'go-terrain'}"
          ${state.phase === 'play' ? 'disabled title="Edytor Stołu jest zablokowany po rozpoczęciu rozgrywki"' : ''}
        >
          ${isTerrain ? '⚔️ Gra' : '🗺️ Teren'}
        </button>
        <button class="btn btn-sm" data-action="open-guide">❓ Jak grać</button>
        <button class="btn btn-sm btn-danger" data-action="go-setup">⚙️ Nowa Gra</button>
      </div>
    </header>
    <div class="workspace">
      <div class="canvas-pane">
        <canvas id="tabletop-canvas" class="${state.measureMode || pendingDisembark ? 'is-measuring' : ''}"></canvas>
        <div class="canvas-hud">
          <span>${
            pendingDisembark
              ? '🚪 TRYB WYSIADANIA: Kliknij punkt na mapie w promieniu 6" od transportu, aby wysadzić oddział • Esc = Anuluj'
              : 'LPM: przeciągnij oddział / teren • Shift+LPM: 1 model • PPM / Środkowy: przesuń kamerę • Kółko: zoom'
          }</span>
        </div>
      </div>
      <aside class="sidebar">
        ${isTerrain ? renderTerrainSidebar() : isDeploy ? renderDeploySidebar() : renderPlaySidebar()}
      </aside>
    </div>
  `;
}

function centerCameraOnUnit(unit: TabletopUnit): void {
  const canvas = document.getElementById('tabletop-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const focusUnit = unit.embarkedInId
    ? state.units.find((t) => t.id === unit.embarkedInId) ?? unit
    : unit;
  const alive = focusUnit.models.filter((m) => m.alive);
  if (alive.length === 0) return;
  const c = getUnitCentroid(focusUnit);
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(300, Math.floor(rect.width * dpr));
  const h = Math.max(240, Math.floor(rect.height * dpr));
  const vpZero = computeViewport(
    w,
    h,
    state.tableWidth,
    state.tableHeight,
    zoom,
    0,
    0,
    state.viewMode ?? '2.5d',
  );
  const unitPxX = vpZero.offsetX + c.x * vpZero.scale;
  const unitPxY = vpZero.offsetY + c.y * vpZero.scaleY;
  panX = (w / 2 - unitPxX) / dpr;
  panY = (h / 2 - unitPxY) / dpr;
}

function redrawCanvas(): void {
  const canvas = document.getElementById('tabletop-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.max(300, Math.floor(rect.width * dpr));
  const targetH = Math.max(240, Math.floor(rect.height * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  lastVp = computeViewport(
    canvas.width,
    canvas.height,
    state.tableWidth,
    state.tableHeight,
    zoom,
    panX * dpr,
    panY * dpr,
    state.viewMode ?? '2.5d',
  );
  renderTabletopCanvas(canvas, state, lastVp, overlay);
}

function getCanvasPoint(canvas: HTMLCanvasElement, e: MouseEvent): { sx: number; sy: number; world: Vec2 } {
  const rect = canvas.getBoundingClientRect();
  const dpr = canvas.width / Math.max(1, rect.width);
  const sx = (e.clientX - rect.left) * dpr;
  const sy = (e.clientY - rect.top) * dpr;
  const vp =
    lastVp ??
    computeViewport(
      canvas.width,
      canvas.height,
      state.tableWidth,
      state.tableHeight,
      zoom,
      panX * dpr,
      panY * dpr,
      state.viewMode ?? '2.5d',
    );
  return { sx, sy, world: screenToWorld(sx, sy, vp) };
}

function hitTestModel(world: Vec2): { unit: TabletopUnit; modelId: string } | null {
  for (let i = state.units.length - 1; i >= 0; i--) {
    const unit = state.units[i];
    if (unit.activity === 'destroyed' || unit.embarkedInId) continue;
    for (const m of unit.models) {
      if (!m.alive) continue;
      if (distPoints(world, m) <= Math.max(m.radius, 0.75)) {
        return { unit, modelId: m.id };
      }
    }
  }
  return null;
}

function attachCanvasEvents(): void {
  const canvas = document.getElementById('tabletop-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    zoom = Math.max(0.6, Math.min(3.5, zoom * factor));
    redrawCanvas();
  });

  canvas.addEventListener('mousedown', (e) => {
    const { sx, sy, world } = getCanvasPoint(canvas, e);
    dragMoved = false;
    dragLastWorld = world;
    dragLastScreen = { x: sx, y: sy };

    // Right or middle mouse button -> pan camera
    if (e.button === 1 || e.button === 2) {
      dragKind = 'pan';
      return;
    }

    // Interactive Disembark destination picker (crosshair cursor)
    if (pendingDisembark && e.button === 0) {
      const p = state.units.find((u) => u.id === pendingDisembark?.passengerId);
      const tr = state.units.find((u) => u.id === pendingDisembark?.transportId);
      pendingDisembark = null;
      overlay.disembarkOrigin = null;
      if (p && tr) {
        pushUndo();
        p.activity = 'active';
        disembarkUnitFromTransport(
          p,
          tr,
          state.terrains,
          state.tableWidth,
          state.tableHeight,
          state.units,
          false,
          world,
        );
        state.selectedUnitId = p.id;
        state.selectedWeaponId = getSortedUnitWeapons(p)[0]?.id ?? null;
        addLog(
          p.side,
          `🚪 ${p.name} wysiada z ${tr.name} we wskazanym miejscu (zasięg 6") — możesz teraz doregulować pozycję i zaatakować.`,
        );
        saveState();
      }
      renderApp();
      return;
    }

    if (state.measureMode) {
      dragKind = 'measure';
      overlay.measureStart = world;
      overlay.measureEnd = world;
      redrawCanvas();
      return;
    }

    // Check models first
    const hitModel = hitTestModel(world);
    if (hitModel) {
      const prevSelected = state.units.find((u) => u.id === state.selectedUnitId);

      // In play phase: clicking an AI unit while a Player unit is selected sets it as TARGET!
      if (
        state.phase === 'play' &&
        prevSelected &&
        prevSelected.side === 'player' &&
        hitModel.unit.side === 'ai' &&
        !e.altKey
      ) {
        state.targetUnitId = hitModel.unit.id;
        faceUnitToward(prevSelected, hitModel.unit);
        saveState();
        renderApp();
        return;
      }

      // Lock unit switching once a Player unit has moved or attacked (until finished or Undo)
      const committed = getCommittedActiveUnit();
      if (committed && committed.id !== hitModel.unit.id) {
        return;
      }

      // Clicking an AI unit in play phase (without Alt) only inspects it — never activates or drags AI units
      if (state.phase === 'play' && hitModel.unit.side === 'ai' && !e.altKey) {
        state.selectedUnitId = hitModel.unit.id;
        state.selectedModelId = hitModel.modelId;
        state.targetUnitId = null;
        saveState();
        renderApp();
        return;
      }

      if (state.selectedUnitId !== hitModel.unit.id) {
        state.selectedUnitId = hitModel.unit.id;
        const sortedW = getSortedUnitWeapons(hitModel.unit);
        const unusedW = sortedW.find((w) => !(hitModel.unit.usedWeaponIds ?? []).includes(w.id));
        state.selectedWeaponId = unusedW?.id ?? sortedW[0]?.id ?? null;
        // Never keep a friendly unit as target
        const curTarget = state.units.find((u) => u.id === state.targetUnitId);
        if (curTarget && curTarget.side === hitModel.unit.side) {
          state.targetUnitId = null;
        }
      }
      if (
        hitModel.unit.side === 'player' &&
        hitModel.unit.activity === 'ready' &&
        state.phase === 'play' &&
        !isPlayerTurnLocked()
      ) {
        hitModel.unit.activity = 'active';
        snapshotUnitStartPositions(hitModel.unit);
      }
      state.selectedModelId = hitModel.modelId;
      state.selectedTerrainId = null;

      // Hard lock: AI models cannot be manually dragged during play (only in deploy or via Run AI),
      // and player models are locked when activated, Shaken, after attacking (except 3" Consolidate), or during AI turn.
      if (
        state.phase === 'play' &&
        (hitModel.unit.side === 'ai' ||
          hitModel.unit.activity === 'activated' ||
          (hitModel.unit.hasAttacked && !hitModel.unit.consolidatePending) ||
          hitModel.unit.morale === 'shaken' ||
          (hitModel.unit.side === 'player' && isPlayerTurnLocked()))
      ) {
        saveState();
        renderApp();
        return;
      }

      pushUndo();
      dragKind = state.dragMode === 'model' || e.shiftKey ? 'model' : 'unit';
      redrawCanvas();
      return;
    }

    // Check objectives in terrain editor
    if (state.phase === 'terrain') {
      const hitObj = state.objectives.find((o) => distPoints(world, o) <= 1.2);
      if (hitObj) {
        pushUndo();
        dragKind = 'objective';
        dragObjId = hitObj.id;
        return;
      }

      const hitTerrain = [...state.terrains].reverse().find((t) => pointInTerrain(world, t));
      if (hitTerrain) {
        pushUndo();
        state.selectedTerrainId = hitTerrain.id;
        dragKind = 'terrain';
        renderApp();
        return;
      }
    }

    // Empty space -> pan
    dragKind = 'pan';
  });
}

function attachGlobalDragListeners(): void {
  window.addEventListener('mousemove', (e) => {
    if (dragKind === 'none') return;
    const activeCanvas = document.getElementById('tabletop-canvas') as HTMLCanvasElement | null;
    if (!activeCanvas) return;
    const { sx, sy, world } = getCanvasPoint(activeCanvas, e);

    if (dragKind === 'pan' && dragLastScreen) {
      const rect = activeCanvas.getBoundingClientRect();
      const dpr = activeCanvas.width / Math.max(1, rect.width);
      panX += (sx - dragLastScreen.x) / dpr;
      panY += (sy - dragLastScreen.y) / dpr;
      dragLastScreen = { x: sx, y: sy };
      redrawCanvas();
      return;
    }

    if (dragKind === 'measure') {
      overlay.measureEnd = world;
      redrawCanvas();
      return;
    }

    if (!dragLastWorld) return;
    const dx = world.x - dragLastWorld.x;
    const dy = world.y - dragLastWorld.y;
    if (Math.hypot(dx, dy) < 0.01) return;
    dragMoved = true;

    if ((dragKind === 'unit' || dragKind === 'model') && state.selectedUnitId) {
      const unit = state.units.find((u) => u.id === state.selectedUnitId);
      if (unit && !(state.phase === 'play' && unit.side === 'ai')) {
        const maxMove =
          state.phase === 'play'
            ? getEffectiveMaxMove(unit, 'rush', state.terrains)
            : undefined;
        moveUnitOrModel(
          unit,
          dragKind === 'model' ? state.selectedModelId : null,
          dx,
          dy,
          state.terrains,
          state.tableWidth,
          state.tableHeight,
          maxMove,
          state.units,
        );
        // In Deploy phase: enforce deployment zone boundaries unless unit has Scout (+9") / Ambush / Infiltrate!
        if (state.phase === 'deploy') {
          const isUnrestricted = unitHasRule(unit, /\b(Ambush|Infiltrate)\b/i);
          const extraReach = unitHasRule(unit, /\b(Scout|Vanguard)\b/i) ? 9 : 0;
          for (const m of unit.models) {
            if (!m.alive) continue;
            const c = clampToDeploymentZone(
              { x: m.x, y: m.y },
              m.radius,
              unit.side,
              state.deploymentLayout ?? 'top_bottom',
              state.tableWidth,
              state.tableHeight,
              extraReach,
              isUnrestricted,
            );
            m.x = c.x;
            m.y = c.y;
            m.startX = c.x;
            m.startY = c.y;
          }
        }
      }
    } else if (dragKind === 'terrain' && state.selectedTerrainId) {
      const t = state.terrains.find((x) => x.id === state.selectedTerrainId);
      if (t) {
        t.x = Math.max(1, Math.min(state.tableWidth - 1, t.x + dx));
        t.y = Math.max(1, Math.min(state.tableHeight - 1, t.y + dy));
      }
    } else if (dragKind === 'objective' && dragObjId !== null) {
      const o = state.objectives.find((x) => x.id === dragObjId);
      if (o) {
        o.x = Math.max(2, Math.min(state.tableWidth - 2, o.x + dx));
        o.y = Math.max(2, Math.min(state.tableHeight - 2, o.y + dy));
      }
    }

    dragLastWorld = world;
    redrawCanvas();
  });

  window.addEventListener('mouseup', () => {
    if (dragKind === 'none') return;
    const ended = dragKind;
    dragKind = 'none';
    dragLastWorld = null;
    dragLastScreen = null;
    dragObjId = null;

    if (ended === 'unit' || ended === 'model' || ended === 'terrain' || ended === 'objective') {
      if ((ended === 'unit' || ended === 'model') && dragMoved && state.selectedUnitId) {
        const movedUnit = state.units.find((u) => u.id === state.selectedUnitId);
        if (movedUnit) {
          const maxMove =
            state.phase === 'play'
              ? getEffectiveMaxMove(movedUnit, 'rush', state.terrains)
              : undefined;
          evictUnitFromBlocking(
            movedUnit,
            state.terrains,
            state.tableWidth,
            state.tableHeight,
            maxMove,
            state.units,
          );
          // OPR v3.6: Automatic Dangerous Terrain Test (or Unstable if moved > 6")
          if (state.phase === 'play' && !movedUnit.dangerousTestedThisActivation) {
            const movedDist = getUnitMaxMovedDistance(
              movedUnit,
              state.terrains,
              state.tableWidth,
              state.tableHeight,
            );
            const inDangerous = unitIsInTerrainTrait(movedUnit, state.terrains, 'dangerous');
            const triggeredUnstable =
              movedDist > 6.05 && unitIsInTerrainTrait(movedUnit, state.terrains, 'unstable');
            if (inDangerous || triggeredUnstable) {
              const dRes = resolveDangerousTerrainTest(
                movedUnit,
                inDangerous ? 'Dangerous Terrain' : 'Unstable Terrain (>6")',
              );
              if (dRes) addLog(movedUnit.side, dRes.summary);
              if (movedUnit.activity === 'destroyed') {
                movedUnit.pendingMelee = undefined;
                movedUnit.consolidatePending = false;
                evacuateDestroyedTransports();
                state.turnSide = movedUnit.side === 'player' ? 'ai' : 'player';
                recordFirstFinishedSide(state);
                addLog(
                  movedUnit.side,
                  `💀 ${movedUnit.name} została zniszczona przez teren — aktywacja zakończona.`,
                );
              }
            }
          }
        }
      }
      if (!dragMoved && undoStack.length > 0) {
        undoStack.pop();
      }
      saveState();
      renderApp();
    }
  });
}

function syncSetupTextareas(): void {
  const pEl = document.getElementById('player-roster-input') as HTMLTextAreaElement | null;
  const aEl = document.getElementById('ai-roster-input') as HTMLTextAreaElement | null;
  if (pEl) state.playerRosterRaw = pEl.value;
  if (aEl) state.aiRosterRaw = aEl.value;
}

function handleAction(action: string, el: HTMLElement): void {
  switch (action) {
    case 'load-demo-skirmish': {
      state = createInitialState('skirmish');
      saveState();
      renderApp();
      return;
    }
    case 'load-demo-full': {
      state = createInitialState('full');
      saveState();
      renderApp();
      return;
    }
    case 'set-scale': {
      syncSetupTextareas();
      const sc = (el.dataset.scale as GameScale) || 'skirmish';
      state.scale = sc;
      const dim = getTableDimensions(sc);
      state.tableWidth = dim.width;
      state.tableHeight = dim.height;
      state.terrains = generateThemedTerrain(
        sc,
        state.terrainTheme ?? 'balanced',
        Math.random,
        state.deploymentLayout ?? 'top_bottom',
      );
      state.objectives = createDefaultObjectives(sc, state.terrains);
      saveState();
      renderApp();
      return;
    }
    case 'set-theme': {
      syncSetupTextareas();
      const th = (el.dataset.theme as TerrainTheme) || 'balanced';
      state.terrainTheme = th;
      state.terrains = generateThemedTerrain(
        state.scale,
        th,
        Math.random,
        state.deploymentLayout ?? 'top_bottom',
      );
      state.objectives = createDefaultObjectives(state.scale, state.terrains);
      saveState();
      renderApp();
      return;
    }
    case 'set-layout': {
      syncSetupTextareas();
      state.deploymentLayout = (el.dataset.layout as DeploymentLayout) || 'top_bottom';
      if ((state.terrainTheme ?? 'balanced') === 'space_hulk') {
        state.terrains = generateThemedTerrain(
          state.scale,
          'space_hulk',
          Math.random,
          state.deploymentLayout,
        );
        state.objectives = createDefaultObjectives(state.scale, state.terrains);
      }
      saveState();
      renderApp();
      return;
    }
    case 'go-setup': {
      state.phase = 'setup';
      state.gameOver = false;
      gameOverModalOpen = false;
      tourStep = null;
      guideOpen = false;
      saveState();
      renderApp();
      return;
    }
    case 'toggle-last-log': {
      lastLogCollapsed = !lastLogCollapsed;
      renderApp();
      return;
    }
    case 'go-terrain': {
      if (state.phase === 'play') return;
      syncSetupTextareas();
      if (state.units.length === 0) buildUnitsFromRosters();
      state.phase = 'terrain';
      saveState();
      renderApp();
      return;
    }
    case 'go-deploy': {
      syncSetupTextareas();
      buildUnitsFromRosters();
      state.phase = 'deploy';
      saveState();
      renderApp();
      return;
    }
    case 'go-deploy-from-terrain': {
      state.phase = 'deploy';
      state.selectedTerrainId = null;
      saveState();
      renderApp();
      return;
    }
    case 'reroll-deploy': {
      pushUndo();
      for (const u of state.units) u.embarkedInId = null;
      deployUnitsInZones(
        state.units,
        state.deploymentLayout ?? 'top_bottom',
        state.terrains,
        state.tableWidth,
        state.tableHeight,
      );
      autoLoadAiTransports(state.units);
      saveState();
      renderApp();
      return;
    }
    case 'deploy-embark': {
      const p = state.units.find((u) => u.id === el.dataset.unitId);
      const tr = state.units.find((u) => u.id === el.dataset.transportId);
      if (!p || !tr || !canUnitEmbarkIn(p, tr, state.units, false)) return;
      pushUndo();
      embarkUnitInTransport(p, tr);
      saveState();
      renderApp();
      return;
    }
    case 'deploy-disembark': {
      const p = state.units.find((u) => u.id === el.dataset.unitId);
      const tr = p?.embarkedInId ? state.units.find((u) => u.id === p.embarkedInId) : null;
      if (!p || !tr) return;
      pushUndo();
      disembarkUnitFromTransport(p, tr, state.terrains, state.tableWidth, state.tableHeight, state.units, true);
      p.disembarkLimit = undefined;
      saveState();
      renderApp();
      return;
    }
    case 'play-disembark': {
      const p = state.units.find((u) => u.id === el.dataset.unitId);
      const tr = p?.embarkedInId ? state.units.find((u) => u.id === p.embarkedInId) : null;
      if (!p || !tr || p.activity === 'activated' || (p.side === 'player' && isPlayerTurnLocked())) return;
      pendingDisembark = { passengerId: p.id, transportId: tr.id };
      overlay.disembarkOrigin = getUnitCentroid(tr);
      centerCameraOnUnit(tr);
      renderApp();
      return;
    }
    case 'play-embark': {
      const p = state.units.find((u) => u.id === el.dataset.unitId);
      const tr = state.units.find((u) => u.id === el.dataset.transportId);
      if (!p || !tr || !canUnitEmbarkIn(p, tr, state.units, true)) return;
      if (p.side === 'player' && isPlayerTurnLocked()) return;
      pushUndo();
      embarkUnitInTransport(p, tr);
      p.activity = 'activated';
      state.turnSide = p.side === 'player' ? 'ai' : 'player';
      recordFirstFinishedSide(state);
      addLog(p.side, `🚐 ${p.name} wsiada do ${tr.name} i kończy aktywację.`);
      saveState();
      renderApp();
      return;
    }
    case 'roll-first-player-and-start':
    case 'start-battle-from-terrain': {
      state.phase = 'play';
      state.selectedTerrainId = null;
      for (const u of state.units) {
        u.hasMoved = false;
        u.hasAttacked = false;
        u.activity = 'ready';
        snapshotUnitStartPositions(u);
      }
      const starter: 'player' | 'ai' = Math.random() < 0.5 ? 'player' : 'ai';
      state.turnSide = starter;
      state.firstFinishedSide = null;
      addLog(
        'system',
        `🎲 Losowanie 1. gracza (Runda 1): zaczyna ${starter === 'player' ? '🔵 Gracz' : '🔴 AI'}!`,
      );
      saveState();
      renderApp();
      return;
    }
    case 'regen-terrain': {
      pushUndo();
      state.terrains = generateThemedTerrain(
        state.scale,
        state.terrainTheme ?? 'balanced',
        Math.random,
        state.deploymentLayout ?? 'top_bottom',
      );
      state.objectives = createDefaultObjectives(state.scale, state.terrains);
      if (state.phase === 'deploy' && state.units.length > 0) {
        deployUnitsInZones(
          state.units,
          state.deploymentLayout ?? 'top_bottom',
          state.terrains,
          state.tableWidth,
          state.tableHeight,
        );
      }
      state.selectedTerrainId = null;
      saveState();
      renderApp();
      return;
    }
    case 'clear-terrain': {
      pushUndo();
      state.terrains = [];
      state.selectedTerrainId = null;
      saveState();
      renderApp();
      return;
    }
    case 'add-terrain': {
      pushUndo();
      const preset = el.dataset.preset || 'building';
      const id = `ter-${Date.now()}`;
      const presetMap: Record<
        string,
        { name: string; kind: TerrainKind; shape: TerrainShape; traits: TerrainTrait[]; w: number; h: number }
      > = {
        building: { name: 'Budynek', kind: 'blocking', shape: 'rect', traits: ['impassable', 'sight_blocking'], w: 6, h: 4.5 },
        rock: { name: 'Skała', kind: 'blocking', shape: 'circle', traits: ['impassable', 'sight_blocking'], w: 5, h: 5 },
        trench: { name: 'Okop', kind: 'cover', shape: 'rect', traits: ['cover_inside'], w: 7, h: 2.4 },
        forest: { name: 'Gęsty Las', kind: 'difficult', shape: 'circle', traits: ['difficult', 'cover', 'dense'], w: 7, h: 7 },
        ruins: { name: 'Ruiny', kind: 'cover', shape: 'rect', traits: ['cover', 'unstable'], w: 5.5, h: 4 },
        barricade: { name: 'Barykada', kind: 'cover', shape: 'rect', traits: ['cover'], w: 6, h: 1.8 },
        dangerous: { name: 'Strefa Zagrożenia', kind: 'dangerous', shape: 'circle', traits: ['dangerous'], w: 4.8, h: 4.8 },
      };
      const cfg = presetMap[preset] ?? presetMap.building;
      state.terrains.push({
        id,
        name: cfg.name,
        kind: cfg.kind,
        shape: cfg.shape,
        traits: cfg.traits,
        x: state.tableWidth / 2,
        y: state.tableHeight / 2,
        w: cfg.w,
        h: cfg.h,
        angle: 0,
      });
      state.selectedTerrainId = id;
      saveState();
      renderApp();
      return;
    }
    case 'toggle-terrain-shape': {
      const t = state.terrains.find((x) => x.id === state.selectedTerrainId);
      if (!t) return;
      pushUndo();
      t.shape = t.shape === 'circle' ? 'rect' : 'circle';
      saveState();
      renderApp();
      return;
    }
    case 'rotate-terrain': {
      const t = state.terrains.find((x) => x.id === state.selectedTerrainId);
      if (!t) return;
      pushUndo();
      t.angle = (t.angle + Number(el.dataset.delta || 15)) % 360;
      saveState();
      renderApp();
      return;
    }
    case 'resize-terrain': {
      const t = state.terrains.find((x) => x.id === state.selectedTerrainId);
      if (!t) return;
      pushUndo();
      t.w = Math.max(1.5, Math.min(18, t.w + Number(el.dataset.dw || 0)));
      t.h = Math.max(1.5, Math.min(18, t.h + Number(el.dataset.dh || 0)));
      saveState();
      renderApp();
      return;
    }
    case 'delete-terrain': {
      if (!state.selectedTerrainId) return;
      pushUndo();
      state.terrains = state.terrains.filter((x) => x.id !== state.selectedTerrainId);
      state.selectedTerrainId = null;
      saveState();
      renderApp();
      return;
    }
    case 'set-drag-mode': {
      state.dragMode = (el.dataset.mode as 'unit' | 'model') || 'unit';
      saveState();
      renderApp();
      return;
    }
    case 'set-roll-mode': {
      state.rollMode = (el.dataset.mode as 'auto' | 'manual') || 'auto';
      saveState();
      renderApp();
      return;
    }
    case 'toggle-measure': {
      state.measureMode = !state.measureMode;
      if (!state.measureMode) {
        overlay.measureStart = null;
        overlay.measureEnd = null;
      }
      renderApp();
      return;
    }
    case 'toggle-ranges': {
      state.showRanges = !state.showRanges;
      saveState();
      renderApp();
      return;
    }
    case 'toggle-view-mode': {
      state.viewMode = (state.viewMode ?? '2.5d') === '2.5d' ? '2d' : '2.5d';
      saveState();
      renderApp();
      return;
    }
    case 'reset-view': {
      zoom = 1;
      panX = 0;
      panY = 0;
      redrawCanvas();
      return;
    }
    case 'undo': {
      const prev = undoStack.pop();
      if (prev) {
        state = JSON.parse(prev) as TabletopState;
        saveState();
        renderApp();
      }
      return;
    }
    case 'pick-unit': {
      const id = el.dataset.unitId;
      const u = state.units.find((x) => x.id === id);
      if (!u || u.activity === 'destroyed') return;
      const committed = getCommittedActiveUnit();
      if (committed && committed.id !== u.id) return;
      state.selectedUnitId = u.id;
      const sortedW = getSortedUnitWeapons(u);
      const unusedWeapon = sortedW.find((w) => !(u.usedWeaponIds ?? []).includes(w.id));
      state.selectedWeaponId = unusedWeapon?.id ?? sortedW[0]?.id ?? null;
      const curTarget = state.units.find((x) => x.id === state.targetUnitId);
      if (curTarget && curTarget.side === u.side) {
        state.targetUnitId = null;
      }
      if (u.side === 'player' && u.activity === 'ready' && !isPlayerTurnLocked()) {
        u.activity = 'active';
        snapshotUnitStartPositions(u);
      }
      centerCameraOnUnit(u);
      saveState();
      renderApp();
      return;
    }
    case 'set-target': {
      const id = el.dataset.unitId;
      const attacker = state.units.find((x) => x.id === state.selectedUnitId);
      const target = state.units.find((x) => x.id === id);
      if (attacker && target && target.side !== attacker.side && target.activity !== 'destroyed') {
        state.targetUnitId = id!;
        saveState();
        renderApp();
      }
      return;
    }
    case 'add-wound': {
      const u = state.units.find((x) => x.id === el.dataset.unitId);
      if (!u || u.activity === 'destroyed') return;
      pushUndo();
      const { modelsKilled } = applyWoundsToUnit(u, 1, 1);
      addLog(
        u.side,
        `Korekta ręczna: ${u.name} otrzymuje +1 ranę${modelsKilled > 0 ? ' (model zdjęty)' : ''}.`,
      );
      evacuateDestroyedTransports();
      saveState();
      renderApp();
      return;
    }
    case 'heal-wound': {
      const u = state.units.find((x) => x.id === el.dataset.unitId);
      if (!u) return;
      pushUndo();
      if (healUnitOneWound(u)) {
        addLog(u.side, `Korekta ręczna: ${u.name} cofa 1 ranę.`);
      }
      saveState();
      renderApp();
      return;
    }
    case 'regroup-unit': {
      const u = state.units.find((x) => x.id === el.dataset.unitId);
      if (!u || u.activity === 'activated' || u.hasAttacked) return;
      pushUndo();
      const maxMove =
        state.phase === 'play' ? getEffectiveMaxMove(u, 'rush', state.terrains) : undefined;
      regroupUnitFormation(
        u,
        state.terrains,
        state.tableWidth,
        state.tableHeight,
        maxMove,
        1.0,
        state.units,
      );
      saveState();
      renderApp();
      return;
    }
    case 'toggle-morale': {
      const u = state.units.find((x) => x.id === el.dataset.unitId);
      if (!u) return;
      pushUndo();
      u.morale = u.morale === 'shaken' ? 'normal' : 'shaken';
      saveState();
      renderApp();
      return;
    }
    case 'roll-morale': {
      const u = state.units.find((x) => x.id === el.dataset.unitId);
      if (!u) return;
      pushUndo();
      const roll = rollD6(1)[0];
      const passed = roll >= u.quality;
      if (!passed) u.morale = 'shaken';
      addLog(
        u.side,
        `Test Morale dla ${u.name}: wyrzucono ${roll} (Q${u.quality}+) → ${passed ? 'ZDANY' : 'OBLANY (Shaken)'}.`,
      );
      saveState();
      renderApp();
      return;
    }
    case 'rally-shaken': {
      const u = state.units.find((x) => x.id === el.dataset.unitId);
      if (!u || u.activity === 'activated' || u.activity === 'destroyed') return;
      if (u.side === 'player' && isPlayerTurnLocked()) return;
      pushUndo();
      u.morale = 'normal';
      if (u.currentAction === 'charge') {
        u.fatigued = true;
      }
      u.activity = 'activated';
      u.currentAction = 'hold';
      state.turnSide = u.side === 'player' ? 'ai' : 'player';
      recordFirstFinishedSide(state);
      addLog(u.side, `${u.name} odpoczywa (Hold) — zdejmuje status SHAKEN i kończy aktywację.`);
      saveState();
      renderApp();
      return;
    }
    case 'finish-unit-activation': {
      const u = state.units.find((x) => x.id === el.dataset.unitId);
      if (!u || u.activity === 'activated' || u.activity === 'destroyed') return;
      if (u.side === 'player' && isPlayerTurnLocked()) return;
      pushUndo();

      // Finish pending 3" Consolidate move if already won melee
      if (u.consolidatePending) {
        u.consolidatePending = false;
        u.activity = 'activated';
        state.turnSide = u.side === 'player' ? 'ai' : 'player';
        recordFirstFinishedSide(state);
        addLog(u.side, `${u.name} kończy Konsolidację (3") i kończy aktywację.`);
        saveState();
        renderApp();
        return;
      }

      // Resolve deferred melee counter-attack, combined melee Morale Test, and Consolidate (3") / 1" pullback!
      if (u.pendingMelee) {
        const defender = state.units.find((x) => x.id === u.pendingMelee?.targetId);
        const totalAttackerWounds = u.pendingMelee.woundsDealt;
        u.pendingMelee = undefined;
        u.fatigued = true;
        if (defender && defender.activity !== 'destroyed') {
          const counter = resolveMeleeCounterAttack(defender, u, state.terrains);
          const defenderWounds = counter?.woundsDealt ?? 0;
          if (counter) {
            addLog(
              defender.side,
              `⚔️ Kontratak ${defender.name} → ${u.name}: ${counter.summaries.join(' | ')}`,
              counter.details.join(' ; '),
            );
          }
          const attackerScore = totalAttackerWounds + getUnitFearBonus(u);
          const defenderScore = defenderWounds + getUnitFearBonus(defender);
          if (attackerScore > defenderScore && defender.activity !== 'destroyed') {
            const mRes = resolveMoraleTest(defender, 'melee');
            addLog(defender.side, mRes.summary);
          } else if (defenderScore > attackerScore && u.activity !== 'destroyed') {
            const mRes = resolveMoraleTest(u, 'melee');
            addLog(u.side, mRes.summary);
          }
        }
        // OPR v3.6: if defender was destroyed/routed and attacker survived -> 3" Consolidate move!
        if ((!defender || defender.activity === 'destroyed') && u.activity !== 'destroyed') {
          u.consolidatePending = true;
          snapshotUnitStartPositions(u);
          addLog(
            u.side,
            `🏃 ${u.name} pokonał wroga w walce wręcz! Możesz wykonać Konsolidację (do 3") w wybranym kierunku, a potem kliknij „✓ Zakończ Konsolidację”.`,
          );
          saveState();
          renderApp();
          return;
        }
        if (defender && defender.activity !== 'destroyed' && u.activity !== 'destroyed') {
          pullBackAfterMelee(u, defender, state.terrains, state.tableWidth, state.tableHeight, state.units);
        }
      }

      if (u.currentAction === 'charge') {
        u.fatigued = true;
      }
      u.activity = 'activated';
      state.turnSide = u.side === 'player' ? 'ai' : 'player';
      recordFirstFinishedSide(state);
      addLog(u.side, `${u.name} kończy aktywację.`);
      saveState();
      renderApp();
      return;
    }
    case 'unlock-unit-activation': {
      const u = state.units.find((x) => x.id === el.dataset.unitId);
      if (!u || u.activity !== 'activated') return;
      pushUndo();
      u.activity = 'active';
      u.hasAttacked = false;
      u.usedWeaponIds = [];
      u.attackKindUsed = null;
      u.pendingMelee = undefined;
      addLog('system', `Odblokowano ${u.name} (korekcja ręczna).`);
      saveState();
      renderApp();
      return;
    }
    case 'execute-auto-attack': {
      const attacker = state.units.find((u) => u.id === state.selectedUnitId);
      const target = state.units.find((u) => u.id === state.targetUnitId);
      if (attacker && target && attacker.side !== target.side) {
        faceUnitToward(attacker, target);
      }
      const weapon =
        attacker?.weapons.find((w) => w.id === state.selectedWeaponId) ?? attacker?.weapons[0];
      if (!attacker || !target || !weapon || attacker.side === target.side) return;
      if (!canUnitUseWeapon(attacker, weapon, state.terrains).ok) return;
      pushUndo();
      const plan = buildAttackPlan(attacker, target, weapon, state.terrains, state.units);
      const res = resolveAutoAttack(plan, target);
      const isMelee = weapon.range === 0;
      const isAssault = isAssaultWeapon(weapon);
      attacker.hasAttacked = true;
      attacker.usedWeaponIds = [...(attacker.usedWeaponIds ?? []), weapon.id];
      if (plan.limited) {
        attacker.usedLimitedWeaponIds = [...(attacker.usedLimitedWeaponIds ?? []), weapon.id];
      }
      // Assault counts as both ranged and melee — do not lock out melee weapons after firing Assault!
      if (!isAssault) {
        attacker.attackKindUsed = isMelee ? 'melee' : 'ranged';
      }
      if (isMelee) {
        attacker.currentAction = 'charge';
      }
      // Auto-select next unused weapon (if Assault was used, allow melee or ranged)
      const nextWeapon = attacker.weapons.find(
        (w) =>
          canUnitUseWeapon(attacker, w, state.terrains).ok &&
          (isAssault || (w.range > 0) === !isMelee || (isMelee && isAssaultWeapon(w))),
      );
      if (nextWeapon) state.selectedWeaponId = nextWeapon.id;
      const rollsText = [
        res.hitRolls ? `Trafienia: [${res.hitRolls.join(', ')}]` : '',
        res.saveRolls && res.saveRolls.length ? `Obrony: [${res.saveRolls.join(', ')}]` : '',
        res.regenRolls && res.regenRolls.length ? `Regen: [${res.regenRolls.join(', ')}]` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      addLog(
        attacker.side,
        `${attacker.name} → ${target.name}: ${res.summary}`,
        rollsText,
      );
      const woundsDealtNow = res.woundsAfterRegen * Math.max(1, plan.deadly || 1);
      let targetBecameShaken = false;
      const isPartOfMelee = isMelee || (isAssault && Boolean(attacker.pendingMelee?.targetId === target.id));
      if (isPartOfMelee) {
        const prevWounds =
          attacker.pendingMelee?.targetId === target.id ? attacker.pendingMelee.woundsDealt : 0;
        attacker.pendingMelee = {
          targetId: target.id,
          woundsDealt: prevWounds + woundsDealtNow,
        };
      } else if (res.moraleTestNeeded && target.activity !== 'destroyed') {
        // Automatic Morale Test after shooting when target took casualties and is <= 50% strength
        const mRes = resolveMoraleTest(target, 'shooting');
        targetBecameShaken = target.morale === 'shaken';
        addLog(target.side, mRes.summary);
      }
      evacuateDestroyedTransports();
      saveState();
      renderApp();
      spawnCombatEffects(attacker, target, isMelee, woundsDealtNow, targetBecameShaken);
      return;
    }
    case 'execute-all-auto-attacks': {
      const attacker = state.units.find((u) => u.id === state.selectedUnitId);
      const target = state.units.find((u) => u.id === state.targetUnitId);
      if (attacker && target && attacker.side !== target.side) {
        faceUnitToward(attacker, target);
      }
      const selectedWeapon =
        attacker?.weapons.find((w) => w.id === state.selectedWeaponId) ?? attacker?.weapons[0];
      if (!attacker || !target || !selectedWeapon || attacker.side === target.side) return;
      const isRanged = selectedWeapon.range > 0 && !isAssaultWeapon(selectedWeapon);
      const weaponsToFire = attacker.weapons.filter(
        (w) =>
          canUnitUseWeapon(attacker, w, state.terrains).ok &&
          (isAssaultWeapon(w) || (w.range > 0) === isRanged),
      );
      if (weaponsToFire.length === 0) return;
      pushUndo();
      let totalAttackerWounds = 0;
      let anyShootingMorale = false;
      for (const w of weaponsToFire) {
        if (target.activity === 'destroyed') break;
        const plan = buildAttackPlan(attacker, target, w, state.terrains);
        if (plan.totalAttacks === 0) continue;
        const res = resolveAutoAttack(plan, target);
        totalAttackerWounds += res.woundsAfterRegen * Math.max(1, plan.deadly || 1);
        if (res.moraleTestNeeded) anyShootingMorale = true;
        attacker.hasAttacked = true;
        attacker.usedWeaponIds = [...(attacker.usedWeaponIds ?? []), w.id];
        if (plan.limited) {
          attacker.usedLimitedWeaponIds = [...(attacker.usedLimitedWeaponIds ?? []), w.id];
        }
        attacker.attackKindUsed = isRanged ? 'ranged' : 'melee';
        const rollsText = [
          res.hitRolls ? `Trafienia: [${res.hitRolls.join(', ')}]` : '',
          res.saveRolls && res.saveRolls.length ? `Obrony: [${res.saveRolls.join(', ')}]` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        addLog(
          attacker.side,
          `${attacker.name} → ${target.name}: ${res.summary}`,
          rollsText,
        );
      }
      let targetBecameShaken = false;
      if (isRanged && anyShootingMorale && target.activity !== 'destroyed') {
        const mRes = resolveMoraleTest(target, 'shooting');
        targetBecameShaken = target.morale === 'shaken';
        addLog(target.side, mRes.summary);
      }
      if (!isRanged) {
        attacker.currentAction = 'charge';
        attacker.fatigued = true;
        const prevWounds =
          attacker.pendingMelee?.targetId === target.id ? attacker.pendingMelee.woundsDealt : 0;
        attacker.pendingMelee = {
          targetId: target.id,
          woundsDealt: prevWounds + totalAttackerWounds,
        };
      }
      saveState();
      renderApp();
      spawnCombatEffects(attacker, target, !isRanged, totalAttackerWounds, targetBecameShaken);
      return;
    }
    case 'execute-manual-attack': {
      const attacker = state.units.find((u) => u.id === state.selectedUnitId);
      const target = state.units.find((u) => u.id === state.targetUnitId);
      if (attacker && target && attacker.side !== target.side) {
        faceUnitToward(attacker, target);
      }
      const weapon =
        attacker?.weapons.find((w) => w.id === state.selectedWeaponId) ?? attacker?.weapons[0];
      if (!attacker || !target || !weapon || attacker.side === target.side) return;
      if (!canUnitUseWeapon(attacker, weapon, state.terrains).ok) return;
      const hitsEl = document.getElementById('manual-hits') as HTMLInputElement | null;
      const woundsEl = document.getElementById('manual-wounds') as HTMLInputElement | null;
      const regenEl = document.getElementById('manual-regen') as HTMLInputElement | null;
      const hits = Number(hitsEl?.value || 0);
      const wounds = Number(woundsEl?.value || 0);
      const regen = Number(regenEl?.value || 0);
      pushUndo();
      const plan = buildAttackPlan(attacker, target, weapon, state.terrains, state.units);
      const res = resolveManualAttack(plan, target, hits, wounds, regen);
      const isMelee = weapon.range === 0;
      const isAssault = isAssaultWeapon(weapon);
      attacker.hasAttacked = true;
      attacker.usedWeaponIds = [...(attacker.usedWeaponIds ?? []), weapon.id];
      if (plan.limited) {
        attacker.usedLimitedWeaponIds = [...(attacker.usedLimitedWeaponIds ?? []), weapon.id];
      }
      if (!isAssault) {
        attacker.attackKindUsed = isMelee ? 'melee' : 'ranged';
      }
      if (isMelee) {
        attacker.currentAction = 'charge';
      }
      const nextWeapon = attacker.weapons.find(
        (w) => canUnitUseWeapon(attacker, w).ok && (w.range > 0) === (weapon.range > 0),
      );
      if (nextWeapon) {
        state.selectedWeaponId = nextWeapon.id;
      } else if (attacker.side === 'ai') {
        attacker.activity = 'activated';
        state.turnSide = 'player';
      }
      addLog(
        attacker.side,
        `${attacker.name} → ${target.name}: ${res.summary}${res.moraleTestNeeded ? ' ⚠️ Wymagany Test Morale!' : ''}`,
      );
      saveState();
      renderApp();
      spawnCombatEffects(
        attacker,
        target,
        isMelee,
        res.woundsAfterRegen * Math.max(1, plan.deadly || 1),
        target.morale === 'shaken',
      );
      return;
    }
    case 'run-ai': {
      if (state.gameOver || getCommittedActiveUnit()) return;
      const remainingPlayer = state.units.filter(
        (u) => u.side === 'player' && u.activity !== 'activated' && u.activity !== 'destroyed',
      ).length;
      if (state.turnSide === 'player' && remainingPlayer > 0) return;
      pushUndo();
      const result = runAiActivation(state);
      if (result) {
        overlay.aiPath = result.movedPath;
        const details =
          result.details ??
          (result.autoResolution?.hitRolls
            ? `Trafienia: [${result.autoResolution.hitRolls.join(', ')}]`
            : undefined);
        addLog('ai', result.summary, details);
        if (!result.needsManualRoll) {
          state.turnSide = 'player';
          recordFirstFinishedSide(state);
        }
      }
      evacuateDestroyedTransports();
      saveState();
      renderApp();
      if (result && result.targetId && !result.needsManualRoll) {
        const aiAttacker = state.units.find((u) => u.id === result.unitId);
        const aiTarget = state.units.find((u) => u.id === result.targetId);
        if (aiAttacker && aiTarget) {
          const woundsDealt =
            (result.autoResolution?.woundsAfterRegen ?? 0) *
            Math.max(1, result.attackPlan?.deadly || 1);
          spawnCombatEffects(
            aiAttacker,
            aiTarget,
            result.action === 'charge',
            woundsDealt,
            aiTarget.morale === 'shaken',
          );
        }
      }
      return;
    }
    case 'end-round': {
      if (state.gameOver) {
        gameOverModalOpen = true;
        renderApp();
        return;
      }
      pushUndo();
      const msg = advanceToNextRound(state);
      overlay.aiPath = [];
      addLog('system', msg);
      if (state.gameOver) {
        gameOverModalOpen = true;
      }
      saveState();
      renderApp();
      return;
    }
    case 'open-gameover': {
      gameOverModalOpen = true;
      renderApp();
      return;
    }
    case 'close-gameover': {
      gameOverModalOpen = false;
      renderApp();
      return;
    }
    case 'noop': {
      return;
    }
    case 'open-guide': {
      tourStep = null;
      guideOpen = true;
      renderApp();
      return;
    }
    case 'close-guide': {
      guideOpen = false;
      renderApp();
      return;
    }
    case 'set-guide-tab': {
      const tabId = el.dataset.tabId;
      if (tabId) guideTab = tabId;
      renderApp();
      return;
    }
    case 'start-tour': {
      guideOpen = false;
      if (state.phase === 'setup' || state.units.length === 0) {
        const pEl = document.getElementById('player-roster-input') as HTMLTextAreaElement | null;
        const aEl = document.getElementById('ai-roster-input') as HTMLTextAreaElement | null;
        if (pEl && pEl.value.trim()) state.playerRosterRaw = pEl.value;
        if (aEl && aEl.value.trim()) state.aiRosterRaw = aEl.value;
        if (!state.playerRosterRaw.trim()) state.playerRosterRaw = DEMO_SKIRMISH_PLAYER;
        if (!state.aiRosterRaw.trim()) state.aiRosterRaw = DEMO_SKIRMISH_AI;
        buildUnitsFromRosters();
        autoLoadAiTransports(state.units);
        state.phase = 'play';
        state.turnSide = 'player';
        state.round = 1;
        state.firstFinishedSide = null;
        addLog('system', '🎓 Uruchomiono tryb samouczka — zaczyna Gracz. Przesuń zaznaczoną jednostkę!');
      } else if (state.phase === 'terrain' || state.phase === 'deploy') {
        autoLoadAiTransports(state.units);
        state.phase = 'play';
        state.turnSide = 'player';
      }
      const firstPlayer = state.units.find(
        (u) => u.side === 'player' && u.activity !== 'destroyed' && !u.embarkedInId,
      );
      if (firstPlayer) {
        state.selectedUnitId = firstPlayer.id;
        state.selectedWeaponId = getSortedUnitWeapons(firstPlayer)[0]?.id ?? null;
        zoom = 1.65;
        pendingFocusUnitId = firstPlayer.id;
      }
      saveState();
      tourStep = 0;
      renderApp();
      return;
    }
    case 'tour-next': {
      if (tourStep !== null) {
        tourStep = tourStep + 1 < TOUR_STEPS.length ? tourStep + 1 : null;
      }
      renderApp();
      return;
    }
    case 'tour-prev': {
      if (tourStep !== null && tourStep > 0) {
        tourStep -= 1;
      }
      renderApp();
      return;
    }
    case 'tour-close': {
      tourStep = null;
      renderApp();
      return;
    }
  }
}

function positionTourOverlay(): void {
  if (tourStep === null) return;
  const step = TOUR_STEPS[tourStep];
  if (!step) return;
  const spot = document.getElementById('tour-spotlight');
  const card = document.getElementById('tour-card');
  if (!spot || !card) return;

  const target =
    (document.querySelector(step.selector) as HTMLElement | null) ??
    (step.fallbackSelector ? (document.querySelector(step.fallbackSelector) as HTMLElement | null) : null);

  if (target) {
    target.scrollIntoView({ block: 'nearest', behavior: 'instant' as ScrollBehavior });
    const r = target.getBoundingClientRect();
    const pad = 6;
    const left = Math.max(4, r.left - pad);
    const top = Math.max(4, r.top - pad);
    const width = Math.min(window.innerWidth - left - 4, r.width + pad * 2);
    const height = Math.min(window.innerHeight - top - 4, r.height + pad * 2);
    spot.style.left = `${left}px`;
    spot.style.top = `${top}px`;
    spot.style.width = `${width}px`;
    spot.style.height = `${height}px`;

    const cardW = Math.min(370, window.innerWidth - 24);
    const cardH = card.offsetHeight || 170;
    let cx = r.left - cardW - 18;
    let cy = Math.max(12, Math.min(window.innerHeight - cardH - 12, r.top));
    if (step.id === 'canvas') {
      // Keep the centered player unit completely unobstructed while dragging!
      cx = Math.max(12, r.right - cardW - 16);
      cy = Math.max(12, r.top + 14);
    } else {
      if (cx < 12) {
        cx = r.right + 18;
      }
      if (cx + cardW > window.innerWidth - 12) {
        cx = Math.max(12, Math.min(window.innerWidth - cardW - 12, r.left + r.width / 2 - cardW / 2));
        cy = r.bottom + 14;
        if (cy + cardH > window.innerHeight - 12) {
          cy = Math.max(12, r.top - cardH - 14);
        }
      }
    }
    card.style.left = `${cx}px`;
    card.style.top = `${cy}px`;
  } else {
    spot.style.left = '50%';
    spot.style.top = '50%';
    spot.style.width = '0px';
    spot.style.height = '0px';
    card.style.left = '50%';
    card.style.top = '50%';
    card.style.transform = 'translate(-50%, -50%)';
  }
}

function renderGameOverModalHtml(): string {
  const playerObj = state.objectives.filter((o) => o.owner === 'player').length;
  const aiObj = state.objectives.filter((o) => o.owner === 'ai').length;
  const neutralObj = state.objectives.filter((o) => o.owner === 'neutral').length;
  const pAliveUnits = state.units.filter((u) => u.side === 'player' && u.activity !== 'destroyed').length;
  const pTotalUnits = state.units.filter((u) => u.side === 'player').length;
  const aAliveUnits = state.units.filter((u) => u.side === 'ai' && u.activity !== 'destroyed').length;
  const aTotalUnits = state.units.filter((u) => u.side === 'ai').length;
  const objRows = state.objectives
    .map((o) => {
      const badge =
        o.owner === 'player'
          ? '<span style="color:#60a5fa;font-weight:600;">🔵 Gracz</span>'
          : o.owner === 'ai'
            ? '<span style="color:#f87171;font-weight:600;">🔴 AI</span>'
            : '<span class="muted">⚪ Neutralny</span>';
      return `<li>Znacznik <strong>#${o.id}</strong>: ${badge}</li>`;
    })
    .join('');

  return `
    <div class="guide-backdrop" data-action="close-gameover">
      <div class="guide-modal" style="max-width:540px;" data-action="noop">
        <div class="guide-header">
          <div>
            <h2>${escapeHtml(state.gameOverVerdict ?? '🏁 Koniec Bitwy')}</h2>
            <div class="muted">Bitwa zakończona po ${state.maxRounds} rundach — końcowe podsumowanie</div>
          </div>
          <button class="btn btn-sm" data-action="close-gameover" title="Zamknij (Esc)">✕</button>
        </div>
        <div class="guide-body">
          <div class="guide-section">
            <h4>📊 Wynik końcowy</h4>
            <ul>
              <li><strong>Przejęte strefy (Runda ${state.maxRounds}):</strong> 🔵 Gracz: <strong>${playerObj}</strong> • 🔴 AI: <strong>${aiObj}</strong> ${neutralObj > 0 ? `• ⚪ Neutralne: ${neutralObj}` : ''}</li>
              <li><strong>Suma punktów VP (R1–R${state.maxRounds}):</strong> 🔵 Gracz: <strong>${state.playerVp ?? 0} VP</strong> • 🔴 AI: <strong>${state.aiVp ?? 0} VP</strong></li>
              <li><strong>Ocalałe jednostki:</strong> 🔵 Gracz: <strong>${pAliveUnits}/${pTotalUnits}</strong> • 🔴 AI: <strong>${aAliveUnits}/${aTotalUnits}</strong></li>
            </ul>
          </div>
          <div class="guide-section">
            <h4>🟡 Kontrola znaczników na koniec gry</h4>
            <ul>${objRows}</ul>
          </div>
        </div>
        <div class="guide-footer">
          <button class="btn" data-action="close-gameover">👁️ Obejrzyj stół i Dziennik</button>
          <button class="btn btn-primary" data-action="go-setup">⚙️ Nowa Gra</button>
        </div>
      </div>
    </div>
  `;
}

function renderApp(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const baseHtml = state.phase === 'setup' ? renderSetupView() : renderTabletopShell();
  const guideHtml = guideOpen ? renderGuideModalHtml(guideTab) : '';
  const tourHtml = tourStep !== null ? renderTourOverlayHtml(tourStep) : '';
  const gameOverHtml =
    state.phase === 'play' && state.gameOver && gameOverModalOpen ? renderGameOverModalHtml() : '';
  root.innerHTML = baseHtml + guideHtml + tourHtml + gameOverHtml;

  const weaponSelect = document.getElementById('weapon-select') as HTMLSelectElement | null;
  if (weaponSelect) {
    weaponSelect.addEventListener('change', () => {
      state.selectedWeaponId = weaponSelect.value;
      saveState();
      renderApp();
    });
  }

  if (state.phase === 'setup') {
    const preview = document.getElementById('setup-preview-canvas') as HTMLCanvasElement | null;
    if (preview) {
      requestAnimationFrame(() => renderSetupPreviewCanvas(preview, state));
    }
  } else {
    attachCanvasEvents();
    requestAnimationFrame(() => {
      if (pendingFocusUnitId) {
        const focusU = state.units.find((u) => u.id === pendingFocusUnitId);
        pendingFocusUnitId = null;
        if (focusU) centerCameraOnUnit(focusU);
      }
      redrawCanvas();
      positionTourOverlay();
    });
  }
}

function bootstrap(): void {
  const styleTag = document.createElement('style');
  styleTag.textContent = APP_STYLES;
  document.head.appendChild(styleTag);

  loadState();
  attachGlobalDragListeners();

  document.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement | null)?.closest('[data-action]') as HTMLElement | null;
    if (!target) return;
    e.stopPropagation();
    const action = target.dataset.action;
    if (action) handleAction(action, target);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (guideOpen || tourStep !== null || gameOverModalOpen || pendingDisembark)) {
      guideOpen = false;
      tourStep = null;
      gameOverModalOpen = false;
      pendingDisembark = null;
      overlay.disembarkOrigin = null;
      renderApp();
    }
  });

  window.addEventListener('resize', () => {
    if (state.phase !== 'setup') redrawCanvas();
    if (tourStep !== null) positionTourOverlay();
  });

  renderApp();
}

bootstrap();
