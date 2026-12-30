export const APP_STYLES = `
:root {
  --bg: #0b1120;
  --surface: #111827;
  --surface-2: #1e293b;
  --border: #334155;
  --text: #f1f5f9;
  --muted: #94a3b8;
  --accent: #38bdf8;
  --player: #3b82f6;
  --ai: #ef4444;
  --ok: #22c55e;
  --warn: #f59e0b;
}

* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  height: 100%;
  background: var(--bg);
  color: var(--text);
  font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  font-size: 14px;
}

#app {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 14px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.brand h1 {
  margin: 0;
  font-size: 16px;
  color: var(--accent);
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  font-size: 12px;
  font-weight: 600;
}
.pill-player { border-color: var(--player); color: #93c5fd; }
.pill-ai { border-color: var(--ai); color: #fca5a5; }
.pill-warn { border-color: var(--warn); color: #fde68a; }

.toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.btn {
  background: var(--surface-2);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 6px 10px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.btn:hover:not(:disabled) { border-color: var(--accent); background: #273549; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-primary { background: #0284c7; border-color: #38bdf8; color: #fff; }
.btn-primary:hover:not(:disabled) { background: #0369a1; }
.btn-success { background: #15803d; border-color: #4ade80; color: #fff; }
.btn-danger { background: #991b1b; border-color: #f87171; color: #fff; }
.btn-active { background: #0369a1; border-color: #38bdf8; color: #fff; }
.btn-sm { padding: 4px 8px; font-size: 12px; }

.workspace {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.canvas-pane {
  flex: 1;
  position: relative;
  min-width: 0;
  background: #090d16;
}

#tabletop-canvas {
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}
#tabletop-canvas.is-measuring { cursor: crosshair; }
#tabletop-canvas:active { cursor: grabbing; }

.canvas-hud {
  position: absolute;
  bottom: 10px;
  left: 10px;
  display: flex;
  gap: 6px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 11.5px;
  color: var(--muted);
  pointer-events: none;
}

.sidebar {
  width: 380px;
  max-width: 44vw;
  background: var(--surface);
  border-left: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 12px;
  gap: 12px;
}

.card {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
}
.card h2, .card h3 {
  margin: 0 0 8px 0;
  font-size: 13.5px;
  color: var(--accent);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.row-between { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.muted { color: var(--muted); font-size: 12px; }
.small { font-size: 12px; }

.setup-container {
  max-width: 1060px;
  margin: 18px auto;
  padding: 0 16px 24px;
  overflow-y: auto;
  width: 100%;
}
.setup-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin: 14px 0;
}
textarea.roster-input {
  width: 100%;
  min-height: 220px;
  background: #0b1120;
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 8px;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
  resize: vertical;
}

select, input[type="number"], input[type="text"] {
  background: #0b1120;
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 5px;
  padding: 5px 8px;
  font-size: 12.5px;
}
select { width: 100%; }

.unit-list-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: rgba(15, 23, 42, 0.5);
  margin-bottom: 5px;
  cursor: pointer;
}
.unit-list-item:hover { border-color: var(--border); }
.unit-list-item.is-selected { border-color: var(--accent); background: rgba(56, 189, 248, 0.14); }
.unit-list-item.is-target { border-color: var(--warn); background: rgba(245, 158, 11, 0.14); }
.unit-list-item.is-done { opacity: 0.55; }
.unit-list-item.is-dead { opacity: 0.35; text-decoration: line-through; }

.attack-box {
  background: rgba(15, 23, 42, 0.72);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 8px;
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.manual-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.manual-grid label {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11.5px;
  color: var(--muted);
}

.log-list {
  max-height: 210px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.log-entry {
  font-size: 12px;
  padding: 5px 7px;
  border-radius: 5px;
  background: rgba(15, 23, 42, 0.65);
  border-left: 3px solid var(--border);
}
.log-entry.player { border-left-color: var(--player); }
.log-entry.ai { border-left-color: var(--ai); }
.log-entry.system { border-left-color: var(--warn); }

.legend-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
  font-size: 11.5px;
}

.guide-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(2, 6, 23, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.guide-modal {
  width: min(760px, 96vw);
  max-height: 88vh;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.guide-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  background: rgba(15, 23, 42, 0.7);
}
.guide-header h2 {
  margin: 0 0 2px;
  font-size: 17px;
}
.guide-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
  background: rgba(15, 23, 42, 0.4);
}
.guide-body {
  padding: 14px 16px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.guide-section {
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
}
.guide-section h4 {
  margin: 0 0 6px;
  font-size: 13.5px;
  color: var(--accent);
}
.guide-section ul {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12.5px;
  line-height: 1.48;
}
.guide-section code {
  background: rgba(56, 189, 248, 0.14);
  color: #bae6fd;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 11.5px;
}
.guide-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
  background: rgba(15, 23, 42, 0.7);
}

.tour-layer {
  position: fixed;
  inset: 0;
  z-index: 1300;
  pointer-events: none;
}
.tour-spotlight {
  position: fixed;
  border: 2px solid var(--accent);
  border-radius: 10px;
  box-shadow: 0 0 0 9999px rgba(2, 6, 23, 0.72), 0 0 24px rgba(56, 189, 248, 0.45);
  transition: all 0.2s ease;
  pointer-events: none;
}
.tour-card {
  position: fixed;
  width: min(370px, calc(100vw - 24px));
  background: var(--panel);
  border: 1px solid var(--accent);
  border-radius: 10px;
  padding: 12px 14px;
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.6);
  pointer-events: auto;
  z-index: 1301;
}

/* BIG Yellow-Black "OPR dla Opornych" Tutorial CTA button */
.btn-tutorial-cta {
  width: 100%;
  padding: 14px 18px;
  border-radius: 10px;
  border: 3px solid #090d16;
  background: linear-gradient(135deg, #facc15 0%, #eab308 100%);
  color: #090d16;
  font-size: 15px;
  font-weight: 900;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  cursor: pointer;
  box-shadow:
    0 0 0 2px #facc15,
    0 8px 22px rgba(250, 204, 21, 0.35);
  transition: transform 0.12s ease, box-shadow 0.12s ease, filter 0.12s ease;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.btn-tutorial-cta:hover {
  transform: translateY(-1px);
  filter: brightness(1.06);
  box-shadow:
    0 0 0 2px #fef08a,
    0 12px 28px rgba(250, 204, 21, 0.5);
}

/* Non-blocking top tutorial mission bar above the Canvas */
.bootcamp-banner {
  background: linear-gradient(90deg, #1e1b08 0%, #262006 60%, #17150a 100%);
  border-bottom: 2px solid #facc15;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.bootcamp-badge {
  background: #facc15;
  color: #090d16;
  font-weight: 900;
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 999px;
  white-space: nowrap;
}
.bootcamp-text {
  flex: 1;
  min-width: 240px;
  font-size: 13px;
  line-height: 1.42;
  color: #fefce8;
}
.bootcamp-text strong {
  color: #fde047;
}
.bootcamp-text code {
  background: rgba(250, 204, 21, 0.18);
  color: #fef08a;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 11.5px;
}
.bootcamp-dice-box {
  margin-top: 8px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(250, 204, 21, 0.55);
  border-radius: 8px;
  padding: 8px 11px;
  font-size: 12.5px;
  color: #e2e8f0;
}
.bootcamp-dice-title {
  font-weight: 800;
  color: #fde047;
  margin-bottom: 5px;
}
.bootcamp-dice-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}
.bootcamp-dice-step {
  line-height: 1.4;
}
.bootcamp-dice-note {
  margin-top: 5px;
  font-size: 11.5px;
  color: #94a3b8;
}

/* Bootcamp Step 0 Intro Modal ("O co w tym w ogóle chodzi?") */
.bootcamp-intro-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(2, 6, 23, 0.82);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  z-index: 1200;
}
.bootcamp-intro-card {
  width: 100%;
  max-width: 680px;
  background: linear-gradient(180deg, #0f172a 0%, #111827 100%);
  border: 2px solid #facc15;
  border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.75), 0 0 36px rgba(250, 204, 21, 0.18);
  padding: 22px 24px;
  color: #f8fafc;
}
.bootcamp-intro-kicker {
  display: inline-block;
  background: #facc15;
  color: #090d16;
  font-weight: 900;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 4px 10px;
  border-radius: 999px;
  margin-bottom: 10px;
}
.bootcamp-intro-card h2 {
  margin: 0 0 6px;
  font-size: 22px;
  line-height: 1.25;
  color: #fefce8;
}
.bootcamp-intro-sub {
  margin: 0 0 16px;
  font-size: 13.5px;
  color: #cbd5e1;
}
.bootcamp-intro-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
  margin-bottom: 16px;
}
.bootcamp-intro-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  background: rgba(30, 41, 59, 0.72);
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 11px;
  padding: 12px 14px;
}
.bootcamp-intro-icon {
  font-size: 26px;
  line-height: 1;
  flex-shrink: 0;
  margin-top: 2px;
}
.bootcamp-intro-item h3 {
  margin: 0 0 3px;
  font-size: 14.5px;
  color: #fde047;
}
.bootcamp-intro-item p {
  margin: 0;
  font-size: 13px;
  line-height: 1.48;
  color: #e2e8f0;
}
.bootcamp-intro-reassure {
  background: rgba(250, 204, 21, 0.1);
  border: 1px dashed rgba(250, 204, 21, 0.45);
  border-radius: 9px;
  padding: 10px 13px;
  font-size: 12.5px;
  color: #fef08a;
  margin-bottom: 16px;
  line-height: 1.45;
}
.bootcamp-intro-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.bootcamp-intro-cta {
  background: linear-gradient(135deg, #facc15 0%, #eab308 100%);
  color: #090d16;
  border: 2px solid #090d16;
  border-radius: 10px;
  font-weight: 900;
  font-size: 15px;
  padding: 11px 22px;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(250, 204, 21, 0.35);
  transition: transform 0.12s ease, filter 0.12s ease;
}
.bootcamp-intro-cta:hover {
  transform: translateY(-1px);
  filter: brightness(1.06);
}
@keyframes bootcampPulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(250, 204, 21, 0.95), 0 0 16px rgba(250, 204, 21, 0.7); }
  50% { box-shadow: 0 0 0 7px rgba(250, 204, 21, 0), 0 0 26px rgba(250, 204, 21, 1); }
}
.bootcamp-highlight {
  outline: 3px solid #facc15 !important;
  border-color: #facc15 !important;
  animation: bootcampPulse 1.15s infinite;
}
button.bootcamp-highlight {
  background: linear-gradient(135deg, #facc15 0%, #eab308 100%) !important;
  color: #090d16 !important;
  font-weight: 900 !important;
}

/* Turn status UX: floating tabletop turn banner, red AI border glow, pulsing AI button & toast */
.canvas-pane.is-ai-turn {
  box-shadow:
    inset 0 0 0 2.5px rgba(239, 68, 68, 0.82),
    inset 0 0 26px rgba(239, 68, 68, 0.18);
}
.turn-float-banner {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 25;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 800;
  letter-spacing: 0.01em;
  backdrop-filter: blur(6px);
  box-shadow: 0 8px 22px rgba(2, 6, 23, 0.55);
  white-space: nowrap;
}
.turn-float-player {
  background: rgba(15, 23, 42, 0.84);
  border: 1.5px solid rgba(56, 189, 248, 0.7);
  color: #bae6fd;
  pointer-events: none;
}
.turn-float-ai {
  background: linear-gradient(135deg, #dc2626 0%, #ea580c 100%);
  border: 2px solid #fecaca;
  color: #ffffff;
  cursor: pointer;
  animation: aiTurnPulse 1.3s infinite;
}
.turn-float-ai:hover {
  filter: brightness(1.08);
}
.turn-float-round {
  background: linear-gradient(135deg, #16a34a 0%, #0d9488 100%);
  border: 2px solid #bbf7d0;
  color: #ffffff;
  cursor: pointer;
}
@keyframes aiTurnPulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.85), 0 8px 20px rgba(220, 38, 38, 0.45); }
  50% { box-shadow: 0 0 0 7px rgba(239, 68, 68, 0), 0 10px 26px rgba(239, 68, 68, 0.75); }
}
.btn-ai-pulse {
  animation: aiTurnPulse 1.35s infinite;
  border-color: #fca5a5 !important;
}
.canvas-toast {
  position: absolute;
  bottom: 40px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  background: rgba(127, 29, 29, 0.96);
  border: 2px solid #fca5a5;
  color: #fef2f2;
  padding: 9px 16px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.65);
  pointer-events: none;
}

@media (max-width: 900px) {
  .workspace { flex-direction: column; }
  .sidebar { width: 100%; max-width: 100%; height: 46vh; border-left: none; border-top: 1px solid var(--border); }
  .setup-grid { grid-template-columns: 1fr; }
}
`;
