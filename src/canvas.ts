import {
  checkUnitCoherency,
  distPoints,
  evaluateModelLOS,
  evaluateUnitLOS,
  terrainHasTrait,
} from './geometry.ts';
import {
  getEffectiveMaxMove,
  getTransportUsedSlots,
  getUnitCentroid,
  getUnitMaxMovedDistance,
} from './engine.ts';
import {
  TERRAIN_META,
  getCornerBoxSize,
  getDiagonalMaxS,
  sampleDeploymentPoint,
} from './terrain.ts';
import type { TabletopState, TerrainPiece, Vec2 } from './types.ts';

export interface ViewportTransform {
  scale: number; // pixels per inch
  offsetX: number;
  offsetY: number;
}

export interface CanvasOverlayState {
  measureStart: Vec2 | null;
  measureEnd: Vec2 | null;
  aiPath: Vec2[];
  hoverWorld: Vec2 | null;
  disembarkOrigin?: Vec2 | null;
}

export function computeViewport(
  canvasW: number,
  canvasH: number,
  tableW: number,
  tableH: number,
  zoom = 1,
  panX = 0,
  panY = 0,
): ViewportTransform {
  const pad = 28;
  const baseScale = Math.min((canvasW - pad * 2) / tableW, (canvasH - pad * 2) / tableH);
  const scale = Math.max(4, baseScale * zoom);
  const drawW = tableW * scale;
  const drawH = tableH * scale;
  return {
    scale,
    offsetX: (canvasW - drawW) / 2 + panX,
    offsetY: (canvasH - drawH) / 2 + panY,
  };
}

export function screenToWorld(sx: number, sy: number, vp: ViewportTransform): Vec2 {
  return {
    x: (sx - vp.offsetX) / vp.scale,
    y: (sy - vp.offsetY) / vp.scale,
  };
}

export function worldToScreen(pt: Vec2, vp: ViewportTransform): Vec2 {
  return {
    x: vp.offsetX + pt.x * vp.scale,
    y: vp.offsetY + pt.y * vp.scale,
  };
}

function drawTerrainPiece(
  ctx: CanvasRenderingContext2D,
  terrain: TerrainPiece,
  vp: ViewportTransform,
  isSelected: boolean,
): void {
  const meta = TERRAIN_META[terrain.kind];
  const c = worldToScreen({ x: terrain.x, y: terrain.y }, vp);
  const pw = terrain.w * vp.scale;
  const ph = terrain.h * vp.scale;
  const isCircle = terrain.shape === 'circle';
  const rPx = Math.max(8, ((terrain.w + terrain.h) / 4) * vp.scale);

  ctx.save();
  ctx.translate(c.x, c.y);
  if (!isCircle) {
    ctx.rotate((terrain.angle * Math.PI) / 180);
  }

  const defineShapePath = () => {
    ctx.beginPath();
    if (isCircle) {
      ctx.arc(0, 0, rPx, 0, Math.PI * 2);
    } else {
      ctx.rect(-pw / 2, -ph / 2, pw, ph);
    }
  };

  // Fill
  defineShapePath();
  ctx.fillStyle = meta.fill;
  ctx.fill();

  // Diagonal hatch pattern for clarity
  ctx.save();
  defineShapePath();
  ctx.clip();
  ctx.strokeStyle =
    terrain.kind === 'blocking'
      ? 'rgba(226, 232, 240, 0.16)'
      : terrain.kind === 'cover'
        ? 'rgba(251, 191, 36, 0.22)'
        : terrain.kind === 'difficult'
          ? 'rgba(74, 222, 128, 0.22)'
          : 'rgba(248, 113, 113, 0.28)';
  ctx.lineWidth = 1;
  const step = Math.max(8, vp.scale * 0.75);
  const span = isCircle ? rPx * 2.2 : pw + ph;
  const halfH = isCircle ? rPx : ph / 2;
  for (let d = -span; d < span; d += step) {
    ctx.beginPath();
    ctx.moveTo(d, -halfH);
    ctx.lineTo(d + halfH * 2, halfH);
    ctx.stroke();
  }
  ctx.restore();

  // Border
  defineShapePath();
  ctx.strokeStyle = isSelected ? '#38bdf8' : meta.stroke;
  ctx.lineWidth = isSelected ? 3 : 1.75;
  if (terrain.kind === 'difficult' || terrain.kind === 'dangerous' || terrainHasTrait(terrain, 'cover_inside')) {
    ctx.setLineDash([5, 4]);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Compact trait icons + name label
  const icons: string[] = [];
  if (terrainHasTrait(terrain, 'sight_blocking')) icons.push('🧱');
  if (terrainHasTrait(terrain, 'dense')) icons.push('🌫️');
  if (terrainHasTrait(terrain, 'cover_inside')) icons.push('🪖');
  else if (terrainHasTrait(terrain, 'cover')) icons.push('🛡️');
  if (terrainHasTrait(terrain, 'difficult')) icons.push('🌲');
  if (terrainHasTrait(terrain, 'dangerous')) icons.push('☢️');
  if (terrainHasTrait(terrain, 'unstable')) icons.push('🏚️');
  const prefix = icons.length > 0 ? icons.join('') : meta.badge;

  ctx.fillStyle = '#f8fafc';
  ctx.font = `600 ${Math.max(9.5, Math.min(12.5, vp.scale * 0.62))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${prefix} ${terrain.name}`, 0, 0);

  ctx.restore();
}

function drawDeploymentZones(
  ctx: CanvasRenderingContext2D,
  state: TabletopState,
  tx: number,
  ty: number,
  tw: number,
  th: number,
  vp: ViewportTransform,
): void {
  const layout = state.deploymentLayout ?? 'top_bottom';
  const aiFill = 'rgba(239, 68, 68, 0.08)';
  const plFill = 'rgba(59, 130, 246, 0.08)';

  ctx.save();
  if (layout === 'left_right') {
    const dw = Math.min(12, state.tableWidth * 0.25) * vp.scale;
    ctx.fillStyle = aiFill;
    ctx.fillRect(tx, ty, dw, th);
    ctx.fillStyle = plFill;
    ctx.fillRect(tx + tw - dw, ty, dw, th);
  } else if (layout === 'corners') {
    const box = getCornerBoxSize(state.tableWidth, state.tableHeight);
    const qw = box.w * vp.scale;
    const qh = box.h * vp.scale;
    // AI: two adjacent TOP corners; Player: two adjacent BOTTOM corners (>= 24" gap)
    ctx.fillStyle = aiFill;
    ctx.fillRect(tx, ty, qw, qh);
    ctx.fillRect(tx + tw - qw, ty, qw, qh);
    ctx.fillStyle = plFill;
    ctx.fillRect(tx, ty + th - qh, qw, qh);
    ctx.fillRect(tx + tw - qw, ty + th - qh, qw, qh);
  } else if (layout === 'diagonal') {
    const sMax = getDiagonalMaxS(state.tableWidth, state.tableHeight);
    ctx.fillStyle = aiFill;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + tw * sMax, ty);
    ctx.lineTo(tx, ty + th * sMax);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = plFill;
    ctx.beginPath();
    ctx.moveTo(tx + tw, ty + th);
    ctx.lineTo(tx + tw * (1 - sMax), ty + th);
    ctx.lineTo(tx + tw, ty + th * (1 - sMax));
    ctx.closePath();
    ctx.fill();
  } else {
    const deployH = Math.min(12, state.tableHeight * 0.25) * vp.scale;
    ctx.fillStyle = aiFill;
    ctx.fillRect(tx, ty, tw, deployH);
    ctx.fillStyle = plFill;
    ctx.fillRect(tx, ty + th - deployH, tw, deployH);
  }
  ctx.restore();
}

export function renderTabletopCanvas(
  canvas: HTMLCanvasElement,
  state: TabletopState,
  vp: ViewportTransform,
  overlay: CanvasOverlayState,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Outer void background
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, w, h);

  const tx = vp.offsetX;
  const ty = vp.offsetY;
  const tw = state.tableWidth * vp.scale;
  const th = state.tableHeight * vp.scale;

  // Tabletop surface
  ctx.fillStyle = '#131c2b';
  ctx.fillRect(tx, ty, tw, th);

  // Deployment zones (respecting selected DeploymentLayout)
  drawDeploymentZones(ctx, state, tx, ty, tw, th, vp);

  // Grid (1" subtle, 6" major)
  for (let x = 0; x <= state.tableWidth; x++) {
    const px = tx + x * vp.scale;
    const isMajor = x % 6 === 0;
    ctx.strokeStyle = isMajor ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = isMajor ? 1 : 0.5;
    ctx.beginPath();
    ctx.moveTo(px, ty);
    ctx.lineTo(px, ty + th);
    ctx.stroke();

    if (isMajor && x > 0 && x < state.tableWidth) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.font = '10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${x}"`, px, ty - 4);
    }
  }
  for (let y = 0; y <= state.tableHeight; y++) {
    const py = ty + y * vp.scale;
    const isMajor = y % 6 === 0;
    ctx.strokeStyle = isMajor ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = isMajor ? 1 : 0.5;
    ctx.beginPath();
    ctx.moveTo(tx, py);
    ctx.lineTo(tx + tw, py);
    ctx.stroke();

    if (isMajor && y > 0 && y < state.tableHeight) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.font = '10px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${y}"`, tx - 5, py);
    }
  }

  // Table border
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(tx, ty, tw, th);

  // Terrains
  for (const terrain of state.terrains) {
    drawTerrainPiece(ctx, terrain, vp, state.selectedTerrainId === terrain.id);
  }

  // Objectives (with 3" capture aura)
  for (const obj of state.objectives) {
    const p = worldToScreen(obj, vp);
    const auraR = 3 * vp.scale;
    const color =
      obj.owner === 'player'
        ? '#3b82f6'
        : obj.owner === 'ai'
          ? '#ef4444'
          : '#f59e0b';

    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, auraR, 0, Math.PI * 2);
    ctx.fillStyle =
      obj.owner === 'player'
        ? 'rgba(59, 130, 246, 0.10)'
        : obj.owner === 'ai'
          ? 'rgba(239, 68, 68, 0.10)'
          : 'rgba(245, 158, 11, 0.08)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(9, 0.65 * vp.scale), 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${obj.id}`, p.x, p.y);
    ctx.restore();
  }

  // AI movement path preview
  if (overlay.aiPath.length >= 2) {
    ctx.save();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    const p0 = worldToScreen(overlay.aiPath[0], vp);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < overlay.aiPath.length; i++) {
      const pi = worldToScreen(overlay.aiPath[i], vp);
      ctx.lineTo(pi.x, pi.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Selected unit movement & weapon range circles
  const selectedUnit = state.units.find((u) => u.id === state.selectedUnitId);
  if (selectedUnit && selectedUnit.activity !== 'destroyed' && state.showRanges) {
    const alive = selectedUnit.models.filter((m) => m.alive);
    if (alive.length > 0) {
      const anchor = {
        x: alive.reduce((s, m) => s + m.startX, 0) / alive.length,
        y: alive.reduce((s, m) => s + m.startY, 0) / alive.length,
      };
      const ap = worldToScreen(anchor, vp);
      const advR = getEffectiveMaxMove(selectedUnit, 'advance', state.terrains) * vp.scale;
      const rushR = getEffectiveMaxMove(selectedUnit, 'rush', state.terrains) * vp.scale;

      ctx.save();
      ctx.setLineDash([6, 5]);
      // Advance ring
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, advR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Rush/Charge ring
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, rushR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.45)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Selected weapon range ring from current centroid
      const selectedWeapon =
        selectedUnit.weapons.find((w) => w.id === state.selectedWeaponId) ??
        selectedUnit.weapons.find((w) => w.range > 0);
      if (selectedWeapon && selectedWeapon.range > 0) {
        const curCenter = worldToScreen(getUnitCentroid(selectedUnit), vp);
        ctx.beginPath();
        ctx.arc(curCenter.x, curCenter.y, selectedWeapon.range * vp.scale, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // LOS rays between selected unit and target unit (ONLY opposite sides!)
  const targetUnit = state.units.find(
    (u) => u.id === state.targetUnitId && (!selectedUnit || u.side !== selectedUnit.side),
  );
  if (
    state.showLos &&
    selectedUnit &&
    targetUnit &&
    selectedUnit.id !== targetUnit.id &&
    selectedUnit.side !== targetUnit.side &&
    selectedUnit.activity !== 'destroyed' &&
    targetUnit.activity !== 'destroyed'
  ) {
    const selectedWeapon = selectedUnit.weapons.find((w) => w.id === state.selectedWeaponId);
    const los = evaluateUnitLOS(
      selectedUnit,
      targetUnit,
      state.terrains,
      selectedWeapon && selectedWeapon.range > 0 ? selectedWeapon.range : undefined,
      state.units,
    );
    ctx.save();
    for (const ray of los.rays) {
      const a = worldToScreen(ray.from, vp);
      const b = worldToScreen(ray.to, vp);
      ctx.strokeStyle =
        ray.status === 'clear'
          ? 'rgba(74, 222, 128, 0.85)'
          : ray.status === 'cover'
            ? 'rgba(250, 204, 21, 0.9)'
            : 'rgba(248, 113, 113, 0.7)';
      ctx.lineWidth = ray.status === 'blocked' ? 1.5 : 2;
      if (ray.status === 'blocked') ctx.setLineDash([4, 4]);
      else ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Distance + LOS badge at midpoint
    const c1 = worldToScreen(getUnitCentroid(selectedUnit), vp);
    const c2 = worldToScreen(getUnitCentroid(targetUnit), vp);
    const mx = (c1.x + c2.x) / 2;
    const my = (c1.y + c2.y) / 2;
    const statusText =
      los.status === 'clear'
        ? 'CLEAR'
        : los.status === 'cover'
          ? 'COVER +1'
          : 'BLOCKED';
    const badge = `${los.minDistance.toFixed(1)}" • ${statusText}`;
    ctx.font = 'bold 11px system-ui, sans-serif';
    const twBadge = ctx.measureText(badge).width + 14;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(mx - twBadge / 2, my - 11, twBadge, 22);
    ctx.strokeStyle =
      los.status === 'clear' ? '#4ade80' : los.status === 'cover' ? '#facc15' : '#f87171';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(mx - twBadge / 2, my - 11, twBadge, 22);
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, mx, my);
    ctx.restore();
  }

  // Draw Disembark 6" target zone ring when player is picking where to unload passengers
  if (overlay.disembarkOrigin) {
    const dp = worldToScreen(overlay.disembarkOrigin, vp);
    ctx.save();
    ctx.beginPath();
    ctx.arc(dp.x, dp.y, 6 * vp.scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🚪 Kliknij punkt wyładunku (maks. 6")', dp.x, dp.y - 6 * vp.scale - 8);
    ctx.restore();
  }

  // Draw fallen / dead models FIRST underneath living models (semi-transparent + crossed out, non-blocking)
  for (const unit of state.units) {
    for (const m of unit.models) {
      if (m.alive) continue;
      const mp = worldToScreen(m, vp);
      const rPx = Math.max(6, m.radius * vp.scale);
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, rPx, 0, Math.PI * 2);
      ctx.fillStyle = unit.side === 'player' ? '#1e3a8a' : '#7f1d1d';
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 2]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Red/white X mark over fallen model
      const xr = rPx * 0.58;
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mp.x - xr, mp.y - xr);
      ctx.lineTo(mp.x + xr, mp.y + xr);
      ctx.moveTo(mp.x + xr, mp.y - xr);
      ctx.lineTo(mp.x - xr, mp.y + xr);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Draw all living units & individual model bases (skip units embarked inside a Transport)
  for (const unit of state.units) {
    if (unit.activity === 'destroyed' || unit.embarkedInId) continue;
    const alive = unit.models.filter((m) => m.alive);
    if (alive.length === 0) continue;

    const isSelected = unit.id === state.selectedUnitId;
    const isTarget = Boolean(targetUnit && unit.id === targetUnit.id);
    const coherency = checkUnitCoherency(unit);

    // Subtle cohesion tether between models of selected unit
    if (isSelected && alive.length > 1) {
      const cent = worldToScreen(getUnitCentroid(unit), vp);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 1;
      for (const m of alive) {
        const mp = worldToScreen(m, vp);
        ctx.beginPath();
        ctx.moveTo(cent.x, cent.y);
        ctx.lineTo(mp.x, mp.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (const m of alive) {
      const mp = worldToScreen(m, vp);
      const rPx = Math.max(7, m.radius * vp.scale);
      const isBrokenCoherency = coherency.brokenModelIds.includes(m.id);
      const isSelectedModel = isSelected && state.selectedModelId === m.id;

      ctx.save();
      // Outer highlight ring
      if (isSelected || isTarget || isBrokenCoherency) {
        ctx.beginPath();
        ctx.arc(mp.x, mp.y, rPx + 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = isBrokenCoherency
          ? '#ef4444'
          : isTarget
            ? '#facc15'
            : isSelectedModel
              ? '#ffffff'
              : '#38bdf8';
        ctx.lineWidth = isSelectedModel || isBrokenCoherency ? 2.5 : 2;
        if (isBrokenCoherency) ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Model base circle
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, rPx, 0, Math.PI * 2);
      const baseFill =
        unit.side === 'player'
          ? unit.activity === 'activated'
            ? '#1e3a5f'
            : '#2563eb'
          : unit.activity === 'activated'
            ? '#5c1d24'
            : '#dc2626';
      ctx.fillStyle = baseFill;
      ctx.fill();
      ctx.strokeStyle = unit.morale === 'shaken' ? '#f59e0b' : '#e2e8f0';
      ctx.lineWidth = unit.morale === 'shaken' ? 2.2 : 1.3;
      ctx.stroke();

      // Label inside base
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(8, Math.min(11, rPx * 0.85))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.label, mp.x, mp.y);

      // Tough HP bar + high-contrast HP pill if maxWounds > 1
      if (m.maxWounds > 1) {
        const bw = Math.max(26, rPx * 2.2);
        const bh = 6;
        const bx = mp.x - bw / 2;
        const by = mp.y - rPx - 10;
        const curHp = Math.max(0, m.maxWounds - m.wounds);
        const hpRatio = curHp / m.maxWounds;
        ctx.fillStyle = '#020617';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
        ctx.fillRect(bx, by, bw * hpRatio, bh);

        const hpText = m.wounds > 0 ? `${curHp}/${m.maxWounds} HP (-${m.wounds})` : `${curHp}/${m.maxWounds}`;
        ctx.font = 'bold 10px system-ui, sans-serif';
        const pillW = ctx.measureText(hpText).width + 8;
        const pillY = mp.y + rPx + 2;
        ctx.fillStyle = m.wounds > 0 ? 'rgba(153, 27, 27, 0.92)' : 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(mp.x - pillW / 2, pillY, pillW, 14);
        ctx.strokeStyle = m.wounds > 0 ? '#f87171' : '#475569';
        ctx.lineWidth = 1;
        ctx.strokeRect(mp.x - pillW / 2, pillY, pillW, 14);
        ctx.fillStyle = m.wounds > 0 ? '#fef2f2' : '#cbd5e1';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hpText, mp.x, pillY + 7);
      }
      ctx.restore();
    }

    // Unit name plate above centroid
    const cent = worldToScreen(getUnitCentroid(unit), vp);
    const topY = Math.min(...alive.map((m) => worldToScreen(m, vp).y - Math.max(7, m.radius * vp.scale))) - 15;
    const moved = isSelected
      ? getUnitMaxMovedDistance(unit, state.terrains, state.tableWidth, state.tableHeight)
      : 0;
    const doneMark = unit.activity === 'activated' ? '✓ ' : '';
    const damagedModel = alive.find((m) => m.wounds > 0);
    let statusSuffix = `[${alive.length}/${unit.models.length}]`;
    if (unit.models.length === 1 && unit.models[0].maxWounds > 1) {
      const curHp = Math.max(0, unit.models[0].maxWounds - unit.models[0].wounds);
      statusSuffix = `HP ${curHp}/${unit.models[0].maxWounds}`;
    } else if (damagedModel) {
      statusSuffix = `[${alive.length}/${unit.models.length}] • -${damagedModel.wounds}HP`;
    }
    const transportBadge =
      unit.transportCapacity !== null
        ? ` 🚐${getTransportUsedSlots(unit, state.units)}/${unit.transportCapacity}`
        : '';
    const plateText =
      isSelected && moved > 0.1
        ? `${doneMark}${unit.name}${transportBadge} (${moved.toFixed(1)}")`
        : `${doneMark}${unit.name}${transportBadge} ${statusSuffix}`;
    ctx.save();
    ctx.font = '600 10.5px system-ui, sans-serif';
    const pw = ctx.measureText(plateText).width + 10;
    ctx.fillStyle = isSelected ? 'rgba(14, 165, 233, 0.92)' : 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(cent.x - pw / 2, topY - 8, pw, 16);
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(plateText, cent.x, topY);
    ctx.restore();
  }

  // Interactive ruler / LOS measure tool
  if (overlay.measureStart && overlay.measureEnd) {
    const a = worldToScreen(overlay.measureStart, vp);
    const b = worldToScreen(overlay.measureEnd, vp);
    const d = distPoints(overlay.measureStart, overlay.measureEnd);
    const losRay = evaluateModelLOS(
      { id: 'm1', x: overlay.measureStart.x, y: overlay.measureStart.y, radius: 0.1 },
      { id: 'm2', x: overlay.measureEnd.x, y: overlay.measureEnd.y, radius: 0.1 },
      state.terrains,
    );

    ctx.save();
    ctx.strokeStyle =
      losRay.status === 'clear' ? '#4ade80' : losRay.status === 'cover' ? '#facc15' : '#f87171';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const label = `${d.toFixed(1)}" (${losRay.status.toUpperCase()})`;
    ctx.font = 'bold 12px system-ui, sans-serif';
    const bw = ctx.measureText(label).width + 16;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(mx - bw / 2, my - 12, bw, 24);
    ctx.strokeStyle = '#38bdf8';
    ctx.strokeRect(mx - bw / 2, my - 12, bw, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my);
    ctx.restore();
  }
}

/**
 * Renders a compact live preview of the selected thematic table, deployment zones,
 * objectives, and sample unit positions on the Setup screen.
 */
export function renderSetupPreviewCanvas(
  canvas: HTMLCanvasElement,
  state: TabletopState,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, w, h);

  const vp = computeViewport(w, h, state.tableWidth, state.tableHeight, 1, 0, 0);
  const tx = vp.offsetX;
  const ty = vp.offsetY;
  const tw = state.tableWidth * vp.scale;
  const th = state.tableHeight * vp.scale;

  ctx.fillStyle = '#131c2b';
  ctx.fillRect(tx, ty, tw, th);

  drawDeploymentZones(ctx, state, tx, ty, tw, th, vp);

  // Subtle 12" grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 0.75;
  for (let x = 12; x < state.tableWidth; x += 12) {
    ctx.beginPath();
    ctx.moveTo(tx + x * vp.scale, ty);
    ctx.lineTo(tx + x * vp.scale, ty + th);
    ctx.stroke();
  }
  for (let y = 12; y < state.tableHeight; y += 12) {
    ctx.beginPath();
    ctx.moveTo(tx, ty + y * vp.scale);
    ctx.lineTo(tx + tw, ty + y * vp.scale);
    ctx.stroke();
  }

  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tx, ty, tw, th);

  // Terrains (compact — without full text labels to stay crisp at preview size)
  for (const t of state.terrains) {
    const meta = TERRAIN_META[t.kind];
    const c = worldToScreen({ x: t.x, y: t.y }, vp);
    const pw = t.w * vp.scale;
    const ph = t.h * vp.scale;
    const isCircle = t.shape === 'circle';
    const rPx = Math.max(3, ((t.w + t.h) / 4) * vp.scale);

    ctx.save();
    ctx.translate(c.x, c.y);
    if (!isCircle) ctx.rotate((t.angle * Math.PI) / 180);
    ctx.beginPath();
    if (isCircle) ctx.arc(0, 0, rPx, 0, Math.PI * 2);
    else ctx.rect(-pw / 2, -ph / 2, pw, ph);
    ctx.fillStyle = meta.fill;
    ctx.fill();
    ctx.strokeStyle = meta.stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  // Objectives
  for (const obj of state.objectives) {
    const p = worldToScreen(obj, vp);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(4, 0.7 * vp.scale), 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Sample deployed units (deterministic positions so preview doesn't jitter)
  const layout = state.deploymentLayout ?? 'top_bottom';
  for (const side of ['player', 'ai'] as const) {
    for (let i = 0; i < 4; i++) {
      const pt = sampleDeploymentPoint(side, layout, state.tableWidth, state.tableHeight, i, 4, () => 0.5);
      const sp = worldToScreen(pt, vp);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(4.5, 0.9 * vp.scale), 0, Math.PI * 2);
      ctx.fillStyle = side === 'player' ? '#2563eb' : '#dc2626';
      ctx.fill();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}
