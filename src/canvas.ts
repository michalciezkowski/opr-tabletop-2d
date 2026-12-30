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
import { getAtlasImage } from './atlas.ts';
import { getMaterialPattern, getTableSurfacePattern } from './textures.ts';
import { drawFacingChevron25d, drawStandeeMiniature25d } from './sprites.ts';
import type { ModelToken, TabletopState, TabletopUnit, TerrainPiece, Vec2, ViewMode } from './types.ts';

export interface ViewportTransform {
  scale: number; // pixels per inch along X
  scaleY: number; // pixels per inch along Y (scale * 0.72 in 2.5D, scale in 2D)
  offsetX: number;
  offsetY: number;
  is25d: boolean;
}

export interface VisualEffect {
  kind: 'tracer' | 'salvo' | 'flamer' | 'beam' | 'blast' | 'melee' | 'explosion' | 'floater';
  from: Vec2;
  to: Vec2;
  origins?: Vec2[];
  targets?: Vec2[];
  radiusIn?: number;
  isVehicle?: boolean;
  color: string;
  text?: string;
  createdAt: number;
  durationMs: number;
}

export interface BootcampOverlayHint {
  point: Vec2;
  radiusIn: number;
  color: string;
  label: string;
  kind: 'click_unit' | 'move_here' | 'click_enemy';
}

export interface CanvasOverlayState {
  measureStart: Vec2 | null;
  measureEnd: Vec2 | null;
  aiPath: Vec2[];
  hoverWorld: Vec2 | null;
  disembarkOrigin?: Vec2 | null;
  effects?: VisualEffect[];
  modelRenderOverrides?: Map<string, Vec2>;
  hitFlashUnitIds?: Map<string, number>;
  dyingModels?: Map<string, { startedAt: number; durationMs: number }>;
  bootcampHint?: BootcampOverlayHint | null;
  bootcampMode?: boolean;
}

export function computeViewport(
  canvasW: number,
  canvasH: number,
  tableW: number,
  tableH: number,
  zoom = 1,
  panX = 0,
  panY = 0,
  viewMode: ViewMode = '2d',
): ViewportTransform {
  const is25d = viewMode === '2.5d';
  const tilt = is25d ? 0.72 : 1;
  const padX = 28;
  const padTop = is25d ? 46 : 28;
  const padBottom = is25d ? 38 : 28;
  const baseScale = Math.min(
    (canvasW - padX * 2) / tableW,
    (canvasH - padTop - padBottom) / (tableH * tilt),
  );
  const scale = Math.max(4, baseScale * zoom);
  const scaleY = scale * tilt;
  const drawW = tableW * scale;
  const drawH = tableH * scaleY;
  return {
    scale,
    scaleY,
    offsetX: (canvasW - drawW) / 2 + panX,
    offsetY: (canvasH - drawH) / 2 + (is25d ? 8 : 0) + panY,
    is25d,
  };
}

export function screenToWorld(sx: number, sy: number, vp: ViewportTransform): Vec2 {
  return {
    x: (sx - vp.offsetX) / vp.scale,
    y: (sy - vp.offsetY) / vp.scaleY,
  };
}

export function worldToScreen(pt: Vec2, vp: ViewportTransform): Vec2 {
  return {
    x: vp.offsetX + pt.x * vp.scale,
    y: vp.offsetY + pt.y * vp.scaleY,
  };
}

function getTerrainHeightInches(t: TerrainPiece): number {
  if (terrainHasTrait(t, 'sight_blocking') || terrainHasTrait(t, 'impassable')) {
    return t.shape === 'circle' ? 2.2 : 2.6;
  }
  if (terrainHasTrait(t, 'dense')) return 2.1;
  if (terrainHasTrait(t, 'cover_inside')) return -0.5; // recessed trench / crater
  if (terrainHasTrait(t, 'cover')) {
    // Low barricades / consoles get modest extrusion; large ruin footprints stay flat underneath walls
    return Math.min(t.w, t.h) <= 2.4 ? 0.85 : 0;
  }
  return 0;
}

function getTerrainScreenCorners(t: TerrainPiece, vp: ViewportTransform): Vec2[] {
  const rad = (t.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = t.w / 2;
  const hh = t.h / 2;
  const local: Vec2[] = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  return local.map((lp) =>
    worldToScreen(
      {
        x: t.x + lp.x * cos - lp.y * sin,
        y: t.y + lp.x * sin + lp.y * cos,
      },
      vp,
    ),
  );
}

function getTerrainSortY(t: TerrainPiece): number {
  if (t.shape === 'circle') {
    return t.y + (t.w + t.h) / 4;
  }
  const rad = (t.angle * Math.PI) / 180;
  const halfExtentY = Math.abs((t.w / 2) * Math.sin(rad)) + Math.abs((t.h / 2) * Math.cos(rad));
  return t.y + halfExtentY;
}

function terrainOccludesAnyModel(
  t: TerrainPiece,
  hPx: number,
  vp: ViewportTransform,
  livingModels: Array<{ m: ModelToken; sp: Vec2 }>,
): boolean {
  if (hPx < 10 || livingModels.length === 0) return false;
  const sortY = getTerrainSortY(t);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  if (t.shape === 'circle') {
    const c = worldToScreen({ x: t.x, y: t.y }, vp);
    const rx = ((t.w + t.h) / 4) * vp.scale;
    const ry = ((t.w + t.h) / 4) * vp.scaleY;
    minX = c.x - rx;
    maxX = c.x + rx;
    minY = c.y - ry - hPx;
    maxY = c.y + ry;
  } else {
    const corners = getTerrainScreenCorners(t, vp);
    for (const p of corners) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y - hPx < minY) minY = p.y - hPx;
      if (p.y > maxY) maxY = p.y;
    }
  }

  for (const { m, sp } of livingModels) {
    if (m.y >= sortY - 0.05) continue; // model is in front of the terrain
    const pad = Math.max(8, m.radius * vp.scale);
    if (sp.x >= minX - pad && sp.x <= maxX + pad && sp.y >= minY - pad && sp.y <= maxY + pad * 0.4) {
      return true;
    }
  }
  return false;
}

function formatTerrainBadgeLabel(terrain: TerrainPiece): string {
  const meta = TERRAIN_META[terrain.kind];
  const icons: string[] = [];
  if (terrainHasTrait(terrain, 'sight_blocking')) icons.push('🧱');
  if (terrainHasTrait(terrain, 'dense')) icons.push('🌫️');
  if (terrainHasTrait(terrain, 'cover_inside')) {
    icons.push(/lej|krater|crater/i.test(terrain.name) ? '🕳️' : '🪖');
  } else if (terrainHasTrait(terrain, 'cover')) {
    icons.push('🛡️');
  }
  if (terrainHasTrait(terrain, 'difficult')) {
    if (/lej|krater|crater/i.test(terrain.name)) {
      if (!icons.includes('🕳️')) icons.push('🕳️');
    } else if (/gruz|rubble|skał|głaz/i.test(terrain.name)) {
      icons.push('🪨');
    } else if (/drut|kolczast|razorwire|bagn|bajor|minow/i.test(terrain.name)) {
      // Dangerous/swamp hazards already carry ☢️ — don't add a tree icon!
    } else {
      icons.push('🌲');
    }
  }
  if (terrainHasTrait(terrain, 'dangerous')) icons.push('☢️');
  if (terrainHasTrait(terrain, 'unstable')) icons.push('🏚️');
  const prefix = icons.length > 0 ? icons.join('') : meta.badge;
  return `${prefix} ${terrain.name}`;
}

function drawOrientedTerrainSprite25d(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  corners: Vec2[],
  naturalIsoDeg: number,
  widthFactor = 1.12,
  anchorY = 0.62,
): void {
  const cx = (corners[0].x + corners[2].x) / 2;
  const cy = (corners[0].y + corners[2].y) / 2;
  const lenW = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);
  const lenH = Math.hypot(corners[2].x - corners[1].x, corners[2].y - corners[1].y);
  const useW = lenW >= lenH;
  const v = useW
    ? { x: corners[1].x - corners[0].x, y: corners[1].y - corners[0].y }
    : { x: corners[2].x - corners[1].x, y: corners[2].y - corners[1].y };
  const longLen = Math.max(36, useW ? lenW : lenH);

  let screenAngle = Math.atan2(v.y, v.x);
  if (screenAngle > Math.PI / 2) screenAngle -= Math.PI;
  if (screenAngle < -Math.PI / 2) screenAngle += Math.PI;

  const natRad = (naturalIsoDeg * Math.PI) / 180;
  const diffNormal = screenAngle - natRad;
  const diffFlipped = screenAngle + natRad;
  const useFlip = naturalIsoDeg !== 0 && Math.abs(diffFlipped) < Math.abs(diffNormal);
  const rotRad = useFlip ? diffFlipped : diffNormal;

  const drawW = Math.max(44, longLen * widthFactor);
  const drawH = drawW * (img.naturalHeight / Math.max(1, img.naturalWidth));

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotRad);
  if (useFlip) ctx.scale(-1, 1);
  ctx.drawImage(img, -drawW / 2, -drawH * anchorY, drawW, drawH);
  ctx.restore();
}

function drawLabelPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  fontPx: number,
  isDangerous: boolean,
): void {
  ctx.save();
  ctx.font = `700 ${fontPx}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isDangerous) {
    const padX = 6;
    const padY = 3;
    const tw = ctx.measureText(text).width;
    const bw = tw + padX * 2;
    const bh = fontPx + padY * 2;
    const bx = cx - bw / 2;
    const by = cy - bh / 2;
    ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef2f2';
    ctx.fillText(text, cx, cy + 0.5);
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(text, cx, cy);
  }
  ctx.restore();
}

function drawDangerousBorder25d(
  ctx: CanvasRenderingContext2D,
  terrain: TerrainPiece,
  vp: ViewportTransform,
  isSelected: boolean,
  drawLabel = false,
): void {
  if (!terrainHasTrait(terrain, 'dangerous')) return;
  const isCircle = terrain.shape === 'circle';
  ctx.save();
  let labelX = 0;
  let labelY = 0;

  const tracePath = () => {
    if (isCircle) {
      const c = worldToScreen({ x: terrain.x, y: terrain.y }, vp);
      const rx = ((terrain.w + terrain.h) / 4) * vp.scale;
      const ry = ((terrain.w + terrain.h) / 4) * vp.scaleY;
      labelX = c.x;
      labelY = c.y + ry * 0.62;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
    } else {
      const corners = getTerrainScreenCorners(terrain, vp);
      labelX = (corners[0].x + corners[2].x) / 2;
      labelY = Math.max(...corners.map((p) => p.y)) - 8;
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y);
      ctx.closePath();
    }
  };

  // Subtle red warning wash inside multi-trait non-dangerous-kind terrain
  if (terrain.kind !== 'dangerous') {
    tracePath();
    ctx.fillStyle = 'rgba(220, 38, 38, 0.16)';
    ctx.fill();
  }

  // Outer red warning halo
  tracePath();
  ctx.strokeStyle = isSelected ? 'rgba(56, 189, 248, 0.5)' : 'rgba(239, 68, 68, 0.48)';
  ctx.lineWidth = isSelected ? 7.5 : 6.5;
  ctx.setLineDash([]);
  ctx.stroke();

  // Crisp bright red dashed perimeter
  tracePath();
  ctx.strokeStyle = isSelected ? '#38bdf8' : '#ff3b3b';
  ctx.lineWidth = isSelected ? 3.2 : 2.8;
  ctx.setLineDash([9, 5]);
  ctx.stroke();
  ctx.setLineDash([]);

  if (drawLabel) {
    const fontPx = Math.max(9.5, Math.min(12, vp.scale * 0.58));
    drawLabelPill(ctx, formatTerrainBadgeLabel(terrain), labelX, labelY, fontPx, true);
  }
  ctx.restore();
}

function drawTerrain25d(
  ctx: CanvasRenderingContext2D,
  terrain: TerrainPiece,
  vp: ViewportTransform,
  isSelected: boolean,
  semiTransparent: boolean,
  onImageLoad?: () => void,
): void {
  const meta = TERRAIN_META[terrain.kind];
  const hIn = getTerrainHeightInches(terrain);
  const hPx = Math.max(0, hIn * vp.scale * 0.72);
  const isCircle = terrain.shape === 'circle';
  const label = formatTerrainBadgeLabel(terrain);

  ctx.save();
  if (semiTransparent) {
    ctx.globalAlpha = 0.34;
  }

  // 1) Dense Forest (painted sprite atlas + dashed tactical footprint)
  if (terrainHasTrait(terrain, 'dense') && isCircle) {
    const c = worldToScreen({ x: terrain.x, y: terrain.y }, vp);
    const rx = ((terrain.w + terrain.h) / 4) * vp.scale;
    const ry = ((terrain.w + terrain.h) / 4) * vp.scaleY;

    // Ground tactical footprint ring
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 83, 45, 0.32)';
    ctx.fill();
    ctx.strokeStyle = isSelected ? '#38bdf8' : 'rgba(74, 222, 128, 0.75)';
    ctx.lineWidth = isSelected ? 3 : 1.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    const forestImg = getAtlasImage('terrain_forest', onImageLoad);
    if (forestImg) {
      const drawW = rx * 2.18;
      const drawH = drawW * (forestImg.naturalHeight / Math.max(1, forestImg.naturalWidth));
      ctx.drawImage(forestImg, c.x - drawW / 2, c.y + ry * 0.85 - drawH, drawW, drawH);
      ctx.fillStyle = '#f0fdf4';
      ctx.font = `600 ${Math.max(9.5, Math.min(12, vp.scale * 0.56))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, c.x, c.y + ry * 0.55);
      ctx.restore();
      return;
    }

    // Deterministic tree cluster inside footprint
    const seed = terrain.id.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7);
    const treeCount = 6;
    const trees: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i < treeCount; i++) {
      const ang = (i / treeCount) * Math.PI * 2 + (seed % 7) * 0.4;
      const dist = i === 0 ? 0.12 : 0.48 + ((seed + i * 13) % 10) * 0.02;
      trees.push({
        x: c.x + Math.cos(ang) * rx * dist,
        y: c.y + Math.sin(ang) * ry * dist,
        r: Math.max(8, rx * (i === 0 ? 0.42 : 0.32)),
      });
    }
    trees.sort((a, b) => a.y - b.y);
    for (const tr of trees) {
      // Shadow
      ctx.beginPath();
      ctx.ellipse(tr.x + 6, tr.y + 4, tr.r * 0.95, tr.r * 0.65, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
      ctx.fill();
      // Trunk
      ctx.fillStyle = '#5c4033';
      ctx.fillRect(tr.x - 2.5, tr.y - hPx * 0.55, 5, hPx * 0.55);
      // Lower canopy
      ctx.beginPath();
      ctx.ellipse(tr.x, tr.y - hPx * 0.55, tr.r, tr.r * 0.72, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#14532d';
      ctx.fill();
      // Upper sunlit canopy
      ctx.beginPath();
      ctx.ellipse(tr.x - 2, tr.y - hPx * 0.78, tr.r * 0.74, tr.r * 0.52, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#166534';
      ctx.fill();
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.fillStyle = '#f0fdf4';
    ctx.font = `600 ${Math.max(9.5, Math.min(12, vp.scale * 0.58))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, c.x, c.y - hPx * 0.8);
    ctx.restore();
    return;
  }

  // 2) Recessed Trench / Crater (cover_inside)
  if (hIn < 0) {
    if (isCircle) {
      const c = worldToScreen({ x: terrain.x, y: terrain.y }, vp);
      const rx = ((terrain.w + terrain.h) / 4) * vp.scale;
      const ry = ((terrain.w + terrain.h) / 4) * vp.scaleY;
      const craterImg = getAtlasImage('terrain_crater', onImageLoad);
      if (craterImg) {
        const drawW = rx * 2.15;
        const drawH = drawW * (craterImg.naturalHeight / Math.max(1, craterImg.naturalWidth));
        ctx.drawImage(craterImg, c.x - drawW / 2, c.y - drawH * 0.55, drawW, drawH);
      } else {
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(28, 22, 17, 0.82)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = isSelected ? '#38bdf8' : 'rgba(217, 119, 6, 0.65)';
      ctx.lineWidth = isSelected ? 3 : 1.4;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fef3c7';
      ctx.font = `600 ${Math.max(9, Math.min(11.5, vp.scale * 0.55))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, c.x, c.y + ry * 0.58);
    } else {
      const corners = getTerrainScreenCorners(terrain, vp);
      const tracePoly = (pts: Vec2[]) => {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
      };
      const cx = (corners[0].x + corners[2].x) / 2;
      const cy = (corners[0].y + corners[2].y) / 2;
      const trenchImg = getAtlasImage('strip_trench', onImageLoad);
      if (trenchImg) {
        const lenA = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);
        const lenB = Math.hypot(corners[2].x - corners[1].x, corners[2].y - corners[1].y);
        const isHoriz = lenA >= lenB;
        const p0 = isHoriz ? corners[0] : corners[1];
        const pLong = isHoriz ? corners[1] : corners[2];
        const pShort = isHoriz ? corners[3] : corners[0];
        const longLen = Math.max(1, isHoriz ? lenA : lenB);
        const shortLen = Math.max(1, isHoriz ? lenB : lenA);
        ctx.save();
        tracePoly(corners);
        ctx.clip();
        ctx.transform(
          (pLong.x - p0.x) / longLen,
          (pLong.y - p0.y) / longLen,
          (pShort.x - p0.x) / shortLen,
          (pShort.y - p0.y) / shortLen,
          p0.x,
          p0.y,
        );
        const tileW = Math.max(24, shortLen * 1.15);
        for (let x = 0; x < longLen + 1; x += tileW) {
          ctx.drawImage(trenchImg, x, 0, tileW + 1, shortLen);
        }
        ctx.restore();
      } else {
        // Fallback procedural parapet + duckboards
        tracePoly(corners);
        ctx.fillStyle = 'rgba(68, 51, 35, 0.88)';
        ctx.fill();
        const inner = corners.map((p) => ({
          x: cx + (p.x - cx) * 0.82,
          y: cy + (p.y - cy) * 0.72 + 2,
        }));
        tracePoly(inner);
        ctx.fillStyle = 'rgba(12, 9, 7, 0.88)';
        ctx.fill();
      }

      // Parapet tactical outline
      tracePoly(corners);
      ctx.strokeStyle = isSelected ? '#38bdf8' : 'rgba(217, 119, 6, 0.72)';
      ctx.lineWidth = isSelected ? 3 : 1.5;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fde68a';
      ctx.font = `600 ${Math.max(9, Math.min(11, vp.scale * 0.52))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, cy);
    }
    ctx.restore();
    return;
  }

  // 3) Extruded Circular Blocking (Jungle Rock Monolith vs Pillbox Bunker)
  if (isCircle && hPx > 0) {
    const c = worldToScreen({ x: terrain.x, y: terrain.y }, vp);
    const rx = ((terrain.w + terrain.h) / 4) * vp.scale;
    const ry = ((terrain.w + terrain.h) / 4) * vp.scaleY;

    const circleKey = /skał|monolit|rock|głaz/i.test(terrain.name) ? 'terrain_rock' : 'terrain_bunker';
    const bunkerImg = getAtlasImage(circleKey, onImageLoad);
    if (bunkerImg) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = isSelected ? '#38bdf8' : 'rgba(203, 213, 225, 0.45)';
      ctx.lineWidth = isSelected ? 3 : 1.2;
      if (semiTransparent) ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      const drawW = rx * 2.22;
      const drawH = drawW * (bunkerImg.naturalHeight / Math.max(1, bunkerImg.naturalWidth));
      ctx.drawImage(bunkerImg, c.x - drawW / 2, c.y + ry * 0.85 - drawH, drawW, drawH);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `600 ${Math.max(9.5, Math.min(12, vp.scale * 0.56))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, c.x, c.y + ry * 0.62);
      ctx.restore();
      return;
    }

    // Ground shadow
    ctx.beginPath();
    ctx.ellipse(c.x + hPx * 0.45, c.y + hPx * 0.3, rx * 1.05, ry * 1.05, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.fill();

    // Cylinder side wall
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(c.x - rx, c.y - hPx);
    ctx.ellipse(c.x, c.y - hPx, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    const grad = ctx.createLinearGradient(c.x - rx, c.y, c.x + rx, c.y);
    grad.addColorStop(0, '#334155');
    grad.addColorStop(0.5, '#475569');
    grad.addColorStop(1, '#1e293b');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Roof cap
    ctx.beginPath();
    ctx.ellipse(c.x, c.y - hPx, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#64748b';
    ctx.fill();
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#cbd5e1';
    ctx.lineWidth = isSelected ? 3 : 1.6;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = `600 ${Math.max(9.5, Math.min(12, vp.scale * 0.58))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, c.x, c.y - hPx);
    ctx.restore();
    return;
  }

  // 4) Extruded Rectangular Terrain (Buildings, Ruin Walls, Space Hulk Hull, Barricades)
  if (!isCircle && hPx > 0) {
    const base = getTerrainScreenCorners(terrain, vp);
    const roof = base.map((p) => ({ x: p.x, y: p.y - hPx }));
    const tracePoly = (pts: Vec2[]) => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
    };

    const isCoverLow = terrain.kind === 'cover';
    const isHull = /kadłub|hulk/i.test(terrain.name);
    const isFortressWall = /mur|fortec|bastion/i.test(terrain.name);
    const isNarrowWall = /ściana|mur/i.test(terrain.name) || Math.min(terrain.w, terrain.h) < 3.0;

    // Painted sprite for large standalone buildings / field bunkers and low barricades / consoles
    const spriteKey = isCoverLow
      ? /konsol|terminal|cogitator/i.test(terrain.name)
        ? 'terrain_console'
        : 'terrain_barricade'
      : !isHull && !isNarrowWall
        ? /bunkier|cytadela/i.test(terrain.name)
          ? 'terrain_field_bunker'
          : 'terrain_building'
        : null;
    const rectImg = spriteKey ? getAtlasImage(spriteKey, onImageLoad) : null;
    if (rectImg) {
      tracePoly(base);
      ctx.strokeStyle = isSelected ? '#38bdf8' : isCoverLow ? 'rgba(251, 191, 36, 0.55)' : 'rgba(203, 213, 225, 0.4)';
      ctx.lineWidth = isSelected ? 3 : 1.2;
      if (semiTransparent) ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      const minX = Math.min(...base.map((p) => p.x));
      const maxX = Math.max(...base.map((p) => p.x));
      const maxY = Math.max(...base.map((p) => p.y));
      const cx = (minX + maxX) / 2;
      const naturalIsoDeg =
        spriteKey === 'terrain_barricade'
          ? -22
          : spriteKey === 'terrain_console'
            ? 20
            : 0;
      drawOrientedTerrainSprite25d(
        ctx,
        rectImg,
        base,
        naturalIsoDeg,
        isCoverLow ? 1.14 : 1.16,
        isCoverLow ? 0.62 : 0.68,
      );

      ctx.fillStyle = '#f8fafc';
      ctx.font = `600 ${Math.max(9.5, Math.min(12, vp.scale * 0.55))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, maxY - 6);
      ctx.restore();
      return;
    }

    // Drop shadow on tabletop
    const shadowPts = base.map((p) => ({ x: p.x + hPx * 0.42, y: p.y + hPx * 0.28 }));
    tracePoly(shadowPts);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.fill();

    // Base footprint outline (especially helpful when semi-transparent!)
    if (semiTransparent) {
      ctx.save();
      ctx.globalAlpha = 0.75;
      tracePoly(base);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Painted wall & roof textures for extruded Space Hulk Hull, Fortress Walls & Ruin Walls
    const wallTexKey = isHull ? 'wall_hulk' : isFortressWall ? 'wall_fortress' : 'wall_ruin';
    const roofTexKey = isHull ? 'roof_hulk' : 'roof_concrete';
    const wallImg = !isCoverLow ? getAtlasImage(wallTexKey, onImageLoad) : null;
    const roofPat = !isCoverLow ? getMaterialPattern(ctx, roofTexKey, onImageLoad, 0.42) : null;

    // Visible front-facing side walls (draw edges whose outward normal points downward in screen Y)
    for (let i = 0; i < 4; i++) {
      const a = base[i];
      const b = base[(i + 1) % 4];
      const ra = roof[i];
      const rb = roof[(i + 1) % 4];
      if (a.x > b.x || Math.abs(a.x - b.x) < 1) {
        const isFront = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y);
        const traceSide = () => {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineTo(rb.x, rb.y);
          ctx.lineTo(ra.x, ra.y);
          ctx.closePath();
        };

        if (wallImg) {
          const pStart = a.x <= b.x ? a : b;
          const pEnd = a.x <= b.x ? b : a;
          const dx = pEnd.x - pStart.x;
          const dy = pEnd.y - pStart.y;
          const edgeLen = Math.max(1, Math.hypot(dx, dy));
          ctx.save();
          traceSide();
          ctx.clip();
          ctx.transform(dx / edgeLen, dy / edgeLen, 0, 1, pStart.x, pStart.y - hPx);
          const tileW = Math.max(22, hPx * 1.15);
          for (let x = 0; x < edgeLen + 1; x += tileW) {
            ctx.drawImage(wallImg, x, 0, tileW + 1, hPx);
          }
          // Subtle directional shading on side walls vs front-facing walls
          ctx.fillStyle = isFront ? 'rgba(2, 6, 23, 0.14)' : 'rgba(2, 6, 23, 0.36)';
          ctx.fillRect(0, 0, edgeLen + 2, hPx + 2);
          ctx.restore();
          traceSide();
          ctx.strokeStyle = isHull ? '#334155' : '#475569';
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          traceSide();
          ctx.fillStyle = isCoverLow
            ? isFront
              ? '#92400e'
              : '#78350f'
            : isHull
              ? isFront
                ? '#1e293b'
                : '#0f172a'
              : isFront
                ? '#334155'
                : '#1e293b';
          ctx.fill();
          ctx.strokeStyle = isCoverLow ? '#f59e0b' : '#475569';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }

    // Roof polygon filled with painted material pattern + subtle bevel outline
    tracePoly(roof);
    if (roofPat) {
      ctx.save();
      ctx.clip();
      ctx.translate(roof[0].x, roof[0].y);
      ctx.fillStyle = roofPat;
      ctx.fillRect(-600, -600, 1200, 1200);
      ctx.fillStyle = isHull ? 'rgba(15, 23, 42, 0.18)' : 'rgba(15, 23, 42, 0.12)';
      ctx.fillRect(-600, -600, 1200, 1200);
      ctx.restore();
    } else {
      ctx.fillStyle = isCoverLow ? 'rgba(217, 119, 6, 0.82)' : isHull ? '#334155' : '#475569';
      ctx.fill();
    }
    tracePoly(roof);
    ctx.strokeStyle = isSelected ? '#38bdf8' : isCoverLow ? '#fbbf24' : '#94a3b8';
    ctx.lineWidth = isSelected ? 3 : 1.5;
    ctx.stroke();

    const rcx = (roof[0].x + roof[2].x) / 2;
    const rcy = (roof[0].y + roof[2].y) / 2;

    // Label centered on roof
    ctx.fillStyle = '#f8fafc';
    ctx.font = `600 ${Math.max(9.5, Math.min(12, vp.scale * 0.56))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rcx, rcy);
    ctx.restore();
    return;
  }

  // 5) Flat terrain in 2.5D (ruin footprints, dangerous zones, rubble, swamps)
  const hasDangerous = terrainHasTrait(terrain, 'dangerous');
  if (isCircle) {
    const c = worldToScreen({ x: terrain.x, y: terrain.y }, vp);
    const rx = ((terrain.w + terrain.h) / 4) * vp.scale;
    const ry = ((terrain.w + terrain.h) / 4) * vp.scaleY;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
    if (hasDangerous) {
      const g = ctx.createRadialGradient(c.x, c.y, rx * 0.1, c.x, c.y, rx);
      g.addColorStop(0, 'rgba(239, 68, 68, 0.48)');
      g.addColorStop(0.7, 'rgba(185, 28, 28, 0.30)');
      g.addColorStop(1, 'rgba(127, 29, 29, 0.14)');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = meta.fill;
    }
    ctx.fill();
    if (!hasDangerous) {
      ctx.strokeStyle = isSelected ? '#38bdf8' : meta.stroke;
      ctx.lineWidth = isSelected ? 3 : 1.6;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (hasDangerous) {
      const dangerKey = /plazm|reaktor/i.test(terrain.name)
        ? 'terrain_plasma'
        : /bagn|bajor|toksycz|kwaśn/i.test(terrain.name)
          ? 'terrain_swamp'
          : 'terrain_wreck';
      const dangerImg = getAtlasImage(dangerKey, onImageLoad);
      if (dangerImg) {
        const drawW = rx * 2.02;
        const drawH = drawW * (dangerImg.naturalHeight / Math.max(1, dangerImg.naturalWidth));
        ctx.drawImage(dangerImg, c.x - drawW / 2, c.y + ry * 0.68 - drawH, drawW, drawH);
      }
      drawDangerousBorder25d(ctx, terrain, vp, isSelected, true);
    } else {
      const circleFlatKey = /wrak/i.test(terrain.name)
        ? 'terrain_wreck'
        : /zarośl|krzak|kłod/i.test(terrain.name)
          ? 'terrain_forest'
          : /głaz|skał/i.test(terrain.name)
            ? 'terrain_rock'
            : null;
      const circleFlatImg = circleFlatKey ? getAtlasImage(circleFlatKey, onImageLoad) : null;
      if (circleFlatImg) {
        const drawW = rx * 1.95;
        const drawH = drawW * (circleFlatImg.naturalHeight / Math.max(1, circleFlatImg.naturalWidth));
        ctx.drawImage(circleFlatImg, c.x - drawW / 2, c.y + ry * 0.66 - drawH, drawW, drawH);
      }
      drawLabelPill(ctx, label, c.x, c.y + ry * 0.62, Math.max(9.5, Math.min(12, vp.scale * 0.56)), false);
    }
  } else {
    const corners = getTerrainScreenCorners(terrain, vp);
    const traceFlat = () => {
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y);
      ctx.closePath();
    };
    const cx = (corners[0].x + corners[2].x) / 2;
    const cy = (corners[0].y + corners[2].y) / 2;
    const minX = Math.min(...corners.map((p) => p.x));
    const maxX = Math.max(...corners.map((p) => p.x));
    const minY = Math.min(...corners.map((p) => p.y));
    const maxY = Math.max(...corners.map((p) => p.y));

    const isRazorwire = /drut|kolczast|razorwire/i.test(terrain.name);
    const isMinefield = /minow|minefield/i.test(terrain.name);
    const isRubble = /gruz|rubble/i.test(terrain.name);
    const isRuinFloor = /ruin|bastion/i.test(terrain.name);

    const flatSpriteKey = isRazorwire
      ? 'terrain_razorwire'
      : isMinefield
        ? 'terrain_minefield'
        : isRubble
          ? 'terrain_rubble'
          : null;
    const flatSprite = flatSpriteKey ? getAtlasImage(flatSpriteKey, onImageLoad) : null;

    if (isRuinFloor) {
      const concretePat = getMaterialPattern(ctx, 'roof_concrete', onImageLoad, 0.36);
      traceFlat();
      if (concretePat) {
        ctx.save();
        ctx.clip();
        ctx.globalAlpha *= 0.58;
        ctx.translate(corners[0].x, corners[0].y);
        ctx.fillStyle = concretePat;
        ctx.fillRect(-500, -500, 1000, 1000);
        ctx.restore();
        traceFlat();
        ctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
        ctx.fill();
      } else {
        ctx.fillStyle = meta.fill;
        ctx.fill();
      }
    } else if (flatSprite) {
      traceFlat();
      ctx.fillStyle = hasDangerous ? 'rgba(220, 38, 38, 0.24)' : 'rgba(22, 163, 74, 0.16)';
      ctx.fill();
      if (isRazorwire) {
        drawOrientedTerrainSprite25d(ctx, flatSprite, corners, -28, 1.14, 0.54);
      } else {
        drawOrientedTerrainSprite25d(ctx, flatSprite, corners, 0, 1.1, 0.58);
      }
    } else {
      traceFlat();
      ctx.fillStyle = meta.fill;
      ctx.fill();

      // Hazard diagonal caution stripes inside Dangerous rectangles (fallback)
      if (hasDangerous) {
        ctx.save();
        traceFlat();
        ctx.clip();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.32)';
        ctx.lineWidth = 4;
        for (let sx = minX - (maxY - minY); sx < maxX + (maxY - minY); sx += 14) {
          ctx.beginPath();
          ctx.moveTo(sx, minY);
          ctx.lineTo(sx + (maxY - minY), maxY);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (hasDangerous) {
      drawDangerousBorder25d(ctx, terrain, vp, isSelected, true);
    } else {
      traceFlat();
      ctx.strokeStyle = isSelected ? '#38bdf8' : meta.stroke;
      ctx.lineWidth = isSelected ? 3 : 1.5;
      if (terrain.kind === 'difficult') ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      drawLabelPill(ctx, label, cx, flatSprite ? maxY - 6 : cy, Math.max(9.5, Math.min(12, vp.scale * 0.56)), false);
    }
  }
  ctx.restore();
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

  // Border (2D mode: make Dangerous trait unmistakably clear even on multi-trait terrain)
  const hasDangerous = terrainHasTrait(terrain, 'dangerous');
  if (hasDangerous) {
    if (terrain.kind !== 'dangerous') {
      defineShapePath();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
      ctx.fill();
    }
    defineShapePath();
    ctx.strokeStyle = isSelected ? 'rgba(56, 189, 248, 0.5)' : 'rgba(239, 68, 68, 0.48)';
    ctx.lineWidth = isSelected ? 7.5 : 6.5;
    ctx.setLineDash([]);
    ctx.stroke();

    defineShapePath();
    ctx.strokeStyle = isSelected ? '#38bdf8' : '#ff3b3b';
    ctx.lineWidth = isSelected ? 3.2 : 2.8;
    ctx.setLineDash([8, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    defineShapePath();
    ctx.strokeStyle = isSelected ? '#38bdf8' : meta.stroke;
    ctx.lineWidth = isSelected ? 3 : 1.75;
    if (terrain.kind === 'difficult' || terrainHasTrait(terrain, 'cover_inside')) {
      ctx.setLineDash([5, 4]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Compact trait icons + name label
  const icons: string[] = [];
  if (terrainHasTrait(terrain, 'sight_blocking')) icons.push('🧱');
  if (terrainHasTrait(terrain, 'dense')) icons.push('🌫️');
  if (terrainHasTrait(terrain, 'cover_inside')) icons.push('🪖');
  else if (terrainHasTrait(terrain, 'cover')) icons.push('🛡️');
  if (terrainHasTrait(terrain, 'difficult')) icons.push('🌲');
  if (hasDangerous) icons.push('☢️');
  if (terrainHasTrait(terrain, 'unstable')) icons.push('🏚️');
  const prefix = icons.length > 0 ? icons.join('') : meta.badge;

  drawLabelPill(
    ctx,
    `${prefix} ${terrain.name}`,
    0,
    0,
    Math.max(9.5, Math.min(12.5, vp.scale * 0.62)),
    hasDangerous,
  );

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
    const qh = box.h * vp.scaleY;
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
    const deployH = Math.min(12, state.tableHeight * 0.25) * vp.scaleY;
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

  let scheduledRedraw = false;
  const triggerRedrawOnLoad = () => {
    if (scheduledRedraw) return;
    scheduledRedraw = true;
    requestAnimationFrame(() => renderTabletopCanvas(canvas, state, vp, overlay));
  };

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Outer void background
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, w, h);

  const tx = vp.offsetX;
  const ty = vp.offsetY;
  const tw = state.tableWidth * vp.scale;
  const th = state.tableHeight * vp.scaleY;

  // 2.5D tabletop edge thickness + ambient shadow underneath table
  if (vp.is25d) {
    const slabH = Math.max(10, Math.min(18, vp.scale * 0.85));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(tx + 8, ty + th + slabH - 2, tw, 12);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(tx, ty + th, tw, slabH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx, ty + th, tw, slabH);
  }

  // Tabletop surface (painted battlemat texture in 2.5D, clean dark slate in 2D)
  // Anchor & scale pattern in tabletop world-space so the mat pans and zooms 1:1 with models and terrain
  ctx.save();
  ctx.translate(tx, ty);
  if (vp.is25d) {
    const tileZoomX = vp.scale / 18;
    const tileZoomY = vp.scaleY / 18;
    ctx.scale(tileZoomX, tileZoomY);
    ctx.fillStyle = getTableSurfacePattern(ctx, state.terrainTheme ?? 'balanced', triggerRedrawOnLoad);
    ctx.fillRect(0, 0, state.tableWidth * 18, state.tableHeight * 18);
  } else {
    ctx.fillStyle = '#131c2b';
    ctx.fillRect(0, 0, tw, th);
  }
  ctx.restore();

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
    const py = ty + y * vp.scaleY;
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

  // Terrains (in 2D draw all here; in 2.5D draw flat/recessed terrains clipped cleanly to table bounds, extruded in Y-sort!)
  const elevatedTerrains25d: TerrainPiece[] = [];
  ctx.save();
  ctx.beginPath();
  ctx.rect(tx, ty, tw, th);
  ctx.clip();
  for (const terrain of state.terrains) {
    if (!vp.is25d) {
      drawTerrainPiece(ctx, terrain, vp, state.selectedTerrainId === terrain.id);
    } else if (getTerrainHeightInches(terrain) > 0) {
      elevatedTerrains25d.push(terrain);
    } else {
      drawTerrain25d(ctx, terrain, vp, state.selectedTerrainId === terrain.id, false, triggerRedrawOnLoad);
      if (terrainHasTrait(terrain, 'dangerous') && getTerrainHeightInches(terrain) > 0) {
        drawDangerousBorder25d(ctx, terrain, vp, state.selectedTerrainId === terrain.id, true);
      }
    }
  }
  ctx.restore();

  // Objectives (with 3" capture aura + thematic painted 2.5D objective props)
  const themeObjectiveOrder: Record<string, string[]> = {
    space_hulk: ['obj_terminal', 'obj_plasma_core', 'obj_beacon', 'obj_medicae', 'obj_crate', 'obj_comms', 'obj_reliquary', 'obj_banner'],
    verdun: ['obj_crate', 'obj_comms', 'obj_medicae', 'obj_banner', 'obj_beacon', 'obj_terminal', 'obj_plasma_core', 'obj_reliquary'],
    jungle: ['obj_beacon', 'obj_reliquary', 'obj_crate', 'obj_comms', 'obj_medicae', 'obj_banner', 'obj_plasma_core', 'obj_terminal'],
    military_base: ['obj_comms', 'obj_crate', 'obj_terminal', 'obj_plasma_core', 'obj_medicae', 'obj_banner', 'obj_beacon', 'obj_reliquary'],
    city: ['obj_reliquary', 'obj_crate', 'obj_comms', 'obj_banner', 'obj_medicae', 'obj_terminal', 'obj_beacon', 'obj_plasma_core'],
    balanced: ['obj_reliquary', 'obj_comms', 'obj_crate', 'obj_plasma_core', 'obj_beacon', 'obj_banner', 'obj_terminal', 'obj_medicae'],
  };
  const objKeys = themeObjectiveOrder[state.terrainTheme ?? 'balanced'] ?? themeObjectiveOrder.balanced;

  for (const obj of state.objectives) {
    const p = worldToScreen(obj, vp);
    const auraRx = 3 * vp.scale;
    const auraRy = 3 * vp.scaleY;
    const color =
      obj.owner === 'player'
        ? '#3b82f6'
        : obj.owner === 'ai'
          ? '#ef4444'
          : '#f59e0b';

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, auraRx, auraRy, 0, 0, Math.PI * 2);
    ctx.fillStyle =
      obj.owner === 'player'
        ? 'rgba(59, 130, 246, 0.12)'
        : obj.owner === 'ai'
          ? 'rgba(239, 68, 68, 0.12)'
          : 'rgba(245, 158, 11, 0.09)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    const markerRx = Math.max(10, 0.72 * vp.scale);
    const markerRy = vp.is25d ? markerRx * 0.72 : markerRx;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, markerRx, markerRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    const objSprite = vp.is25d
      ? getAtlasImage(objKeys[(obj.id - 1) % objKeys.length], triggerRedrawOnLoad)
      : null;
    if (objSprite) {
      const drawH = Math.max(26, markerRx * 2.55);
      const drawW = drawH * (objSprite.naturalWidth / Math.max(1, objSprite.naturalHeight));
      ctx.drawImage(objSprite, p.x - drawW / 2, p.y + markerRy * 0.55 - drawH, drawW, drawH);

      // Compact ownership-colored number pill at the base rim
      const badgeY = p.y + markerRy * 0.85;
      ctx.beginPath();
      ctx.arc(p.x, badgeY, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = 'bold 10.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${obj.id}`, p.x, badgeY + 0.5);
    } else {
      ctx.fillStyle = color;
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${obj.id}`, p.x, p.y);
    }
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
      const advIn = getEffectiveMaxMove(selectedUnit, 'advance', state.terrains);
      const rushIn = getEffectiveMaxMove(selectedUnit, 'rush', state.terrains);

      ctx.save();
      const tutRings = Boolean(overlay.bootcampMode);
      const drawRingPill = (px: number, py: number, text: string, strokeColor: string) => {
        ctx.save();
        ctx.setLineDash([]);
        ctx.font = '800 11px system-ui, sans-serif';
        const pw = ctx.measureText(text).width + 14;
        const ph = 20;
        ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
        ctx.beginPath();
        ctx.roundRect(px - pw / 2, py - ph / 2, pw, ph, 999);
        ctx.fill();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, px, py + 0.5);
        ctx.restore();
      };

      ctx.setLineDash(tutRings ? [8, 4] : [6, 5]);
      // Advance ring
      ctx.beginPath();
      ctx.ellipse(ap.x, ap.y, advIn * vp.scale, advIn * vp.scaleY, 0, 0, Math.PI * 2);
      ctx.strokeStyle = tutRings ? 'rgba(74, 222, 128, 0.92)' : 'rgba(74, 222, 128, 0.55)';
      ctx.lineWidth = tutRings ? 2.6 : 1.5;
      ctx.stroke();
      if (tutRings) {
        drawRingPill(ap.x, ap.y - advIn * vp.scaleY, `🟢 ${advIn}" Advance (Ruch + Strzał)`, '#4ade80');
      }

      // Rush/Charge ring
      ctx.beginPath();
      ctx.ellipse(ap.x, ap.y, rushIn * vp.scale, rushIn * vp.scaleY, 0, 0, Math.PI * 2);
      ctx.strokeStyle = tutRings ? 'rgba(251, 146, 60, 0.88)' : 'rgba(251, 146, 60, 0.45)';
      ctx.lineWidth = tutRings ? 2.4 : 1.25;
      ctx.stroke();
      if (tutRings) {
        drawRingPill(ap.x, ap.y - rushIn * vp.scaleY, `🟠 ${rushIn}" Rush / Szarża`, '#fb923c');
      }

      // Selected weapon range ring from current centroid
      const selectedWeapon =
        selectedUnit.weapons.find((w) => w.id === state.selectedWeaponId) ??
        selectedUnit.weapons.find((w) => w.range > 0);
      if (selectedWeapon && selectedWeapon.range > 0) {
        const curCenter = worldToScreen(getUnitCentroid(selectedUnit), vp);
        ctx.beginPath();
        ctx.ellipse(
          curCenter.x,
          curCenter.y,
          selectedWeapon.range * vp.scale,
          selectedWeapon.range * vp.scaleY,
          0,
          0,
          Math.PI * 2,
        );
        ctx.strokeStyle = tutRings ? 'rgba(56, 189, 248, 0.85)' : 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = tutRings ? 2.4 : 1.3;
        ctx.stroke();
        if (tutRings) {
          drawRingPill(
            curCenter.x,
            curCenter.y - selectedWeapon.range * vp.scaleY + 14,
            `🔵 ${selectedWeapon.range}" Zasięg: ${selectedWeapon.name}`,
            '#38bdf8',
          );
        }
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
    ctx.ellipse(dp.x, dp.y, 6 * vp.scale, 6 * vp.scaleY, 0, 0, Math.PI * 2);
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
    ctx.fillText('🚪 Kliknij punkt wyładunku (maks. 6")', dp.x, dp.y - 6 * vp.scaleY - 8);
    ctx.restore();
  }

  // Draw fallen / dead models FIRST underneath living models (semi-transparent + crossed out, non-blocking)
  for (const unit of state.units) {
    for (const m of unit.models) {
      if (m.alive) continue;
      const mp = worldToScreen(m, vp);
      const rx = Math.max(6, m.radius * vp.scale);
      const ry = Math.max(5, m.radius * vp.scaleY);
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.ellipse(mp.x, mp.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = unit.side === 'player' ? '#1e3a8a' : '#7f1d1d';
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 2]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Red/white X mark over fallen model
      const xr = rx * 0.58;
      const yr = ry * 0.58;
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mp.x - xr, mp.y - yr);
      ctx.lineTo(mp.x + xr, mp.y + yr);
      ctx.moveTo(mp.x + xr, mp.y - yr);
      ctx.lineTo(mp.x - xr, mp.y + yr);
      ctx.stroke();
      ctx.restore();
    }
  }

  const renderNow = performance.now();
  const getModelWorldPos = (m: ModelToken): Vec2 => overlay.modelRenderOverrides?.get(m.id) ?? m;

  // Helper to draw a single living model base (supports both 2D circle and 2.5D tilted 3D base)
  const drawLivingModel = (
    unit: TabletopUnit,
    m: ModelToken,
    isSelected: boolean,
    isTarget: boolean,
    isBrokenCoherency: boolean,
  ) => {
    const pos = getModelWorldPos(m);
    const mpRaw = worldToScreen(pos, vp);
    const flashUntil = overlay.hitFlashUnitIds?.get(unit.id) ?? 0;
    const flashRemaining = flashUntil - renderNow;
    const isFlashing = flashRemaining > 0;
    const shakeX = isFlashing ? Math.sin(flashRemaining * 0.11) * 3.8 : 0;
    const shakeY = isFlashing ? Math.cos(flashRemaining * 0.16) * 2.0 : 0;
    const mp = { x: mpRaw.x + shakeX, y: mpRaw.y + shakeY };
    const rx = Math.max(7, m.radius * vp.scale);
    const ry = Math.max(5, m.radius * vp.scaleY);
    const isSelectedModel = isSelected && state.selectedModelId === m.id;
    const baseDepth = vp.is25d ? Math.max(4, Math.min(8, rx * 0.35)) : 0;

    ctx.save();
    // 2.5D drop shadow under base
    if (vp.is25d) {
      ctx.beginPath();
      ctx.ellipse(mp.x + 3, mp.y + 3.5, rx * 1.05, ry * 1.05, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
      ctx.fill();
    }

    // Outer highlight ring
    if (isSelected || isTarget || isBrokenCoherency) {
      ctx.beginPath();
      ctx.ellipse(mp.x, mp.y, rx + 3.5, ry + 3, 0, 0, Math.PI * 2);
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

    const baseFill =
      unit.side === 'player'
        ? unit.activity === 'activated'
          ? '#1e3a5f'
          : '#2563eb'
        : unit.activity === 'activated'
          ? '#5c1d24'
          : '#dc2626';

    // 2.5D cylindrical base rim
    if (vp.is25d) {
      ctx.beginPath();
      ctx.ellipse(mp.x, mp.y, rx, ry, 0, 0, Math.PI);
      ctx.lineTo(mp.x - rx, mp.y - baseDepth);
      ctx.ellipse(mp.x, mp.y - baseDepth, rx, ry, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fillStyle = unit.side === 'player' ? '#172554' : '#450a0a';
      ctx.fill();
    }

    // Model base top surface
    const topY = mp.y - baseDepth;
    ctx.beginPath();
    ctx.ellipse(mp.x, topY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = baseFill;
    ctx.fill();
    ctx.strokeStyle = unit.morale === 'shaken' ? '#f59e0b' : '#e2e8f0';
    ctx.lineWidth = unit.morale === 'shaken' ? 2.2 : 1.3;
    ctx.stroke();

    // Painted 2.5D standee miniature + subtle facing chevron (or clean circle label in 2D)
    if (vp.is25d) {
      drawFacingChevron25d(ctx, unit, m, mp.x, topY, rx, ry);
      const drewSprite = drawStandeeMiniature25d(
        ctx,
        unit,
        m,
        mp.x,
        topY,
        rx,
        ry,
        triggerRedrawOnLoad,
      );
      if (drewSprite) {
        const badgeW = Math.max(14, m.label.length * 6.5 + 6);
        const by = topY + ry * 0.32;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
        ctx.fillRect(mp.x - badgeW / 2, by, badgeW, 11);
        ctx.strokeStyle = unit.side === 'player' ? '#60a5fa' : '#f87171';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(mp.x - badgeW / 2, by, badgeW, 11);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 8.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.label, mp.x, by + 5.5);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.max(8, Math.min(11, rx * 0.85))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.label, mp.x, topY);
      }
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(8, Math.min(11, rx * 0.85))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.label, mp.x, topY);
    }

    // Tough HP bar + high-contrast HP pill if maxWounds > 1
    if (m.maxWounds > 1) {
      const bw = Math.max(26, rx * 2.2);
      const bh = 6;
      const bx = mp.x - bw / 2;
      const by = topY - ry - 10;
      const curHp = Math.max(0, m.maxWounds - m.wounds);
      const hpRatio = curHp / m.maxWounds;
      ctx.fillStyle = '#020617';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(bx, by, bw * hpRatio, bh);

      const hpText = m.wounds > 0 ? `${curHp}/${m.maxWounds} HP (-${m.wounds})` : `${curHp}/${m.maxWounds}`;
      ctx.font = 'bold 10px system-ui, sans-serif';
      const pillW = ctx.measureText(hpText).width + 8;
      const pillY = mp.y + ry + 2;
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

    // Hit-flash glow overlay when struck
    if (isFlashing) {
      const flashAlpha = Math.min(0.75, (flashRemaining / 340) * 0.75);
      ctx.beginPath();
      ctx.ellipse(
        mp.x,
        vp.is25d ? topY - rx * 0.95 : topY,
        rx * 1.15,
        vp.is25d ? rx * 1.25 : ry * 1.15,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = `rgba(254, 202, 202, ${flashAlpha.toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(248, 113, 113, ${Math.min(1, flashAlpha * 1.3).toFixed(3)})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  };

  // Persistent battlefield aftermath: blood splatters (organic) & scorch/oil craters (vehicles) where models fell
  const isVehicleUnit = (unit: TabletopUnit): boolean =>
    unit.transportCapacity !== null ||
    /\b(tank|apc|walker|truck|buggy|speeder|gunship|fighter|drop ?pod|crawler|dreadnought|battlesuit|mech)\b/i.test(
      unit.name,
    );

  const hashModelId = (id: string): number => {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h;
  };

  const yRatio = vp.scaleY / Math.max(0.001, vp.scale);

  const drawFallenDecal = (unit: TabletopUnit, m: ModelToken, alphaScale = 1) => {
    if (alphaScale <= 0.01) return;
    const sp = worldToScreen({ x: m.x, y: m.y }, vp);
    const rx = Math.max(7, m.radius * vp.scale);
    const ry = rx * yRatio;

    // Deterministic PRNG from model id so splatters never jitter between frames
    let h = hashModelId(m.id);
    const nextRand = () => {
      h ^= h << 13;
      h ^= h >>> 17;
      h ^= h << 5;
      return ((h >>> 0) % 1000) / 1000;
    };

    const isVehicle = isVehicleUnit(unit);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alphaScale));
    if (isVehicle) {
      // Scorch mark + oil spill + subtle glowing embers for destroyed vehicles/walkers
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx * 1.28, ry * 1.22, (nextRand() - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 4; i++) {
        const ang = nextRand() * Math.PI * 2;
        const dist = (0.35 + nextRand() * 0.7) * rx;
        const rSub = (0.28 + nextRand() * 0.36) * rx;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(28, 25, 23, 0.76)' : 'rgba(15, 23, 42, 0.65)';
        ctx.beginPath();
        ctx.ellipse(
          sp.x + Math.cos(ang) * dist,
          sp.y + Math.sin(ang) * dist * yRatio,
          rSub,
          rSub * yRatio,
          ang,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      // Small charred embers
      for (let i = 0; i < 5; i++) {
        const ang = nextRand() * Math.PI * 2;
        const dist = (0.15 + nextRand() * 0.75) * rx;
        const er = Math.max(1.2, rx * (0.07 + nextRand() * 0.08));
        ctx.fillStyle = i < 2 ? 'rgba(251, 146, 60, 0.75)' : 'rgba(239, 68, 68, 0.6)';
        ctx.beginPath();
        ctx.arc(sp.x + Math.cos(ang) * dist, sp.y + Math.sin(ang) * dist * yRatio, er, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Grimdark crimson blood splatter: irregular pool + coagulated core + radial droplets
      const baseAngle = nextRand() * Math.PI * 2;
      // Outer organic lobes
      for (let i = 0; i < 4; i++) {
        const ang = baseAngle + (i / 4) * Math.PI * 2 + (nextRand() - 0.5) * 0.7;
        const dist = (0.12 + nextRand() * 0.34) * rx;
        const lobeW = (0.55 + nextRand() * 0.48) * rx;
        const lobeH = (0.42 + nextRand() * 0.38) * ry;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(127, 29, 29, 0.82)' : 'rgba(153, 27, 27, 0.74)';
        ctx.beginPath();
        ctx.ellipse(
          sp.x + Math.cos(ang) * dist,
          sp.y + Math.sin(ang) * dist * yRatio,
          lobeW,
          lobeH,
          ang * 0.3,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      // Darker coagulated center
      ctx.fillStyle = 'rgba(69, 10, 10, 0.86)';
      ctx.beginPath();
      ctx.ellipse(sp.x, sp.y, rx * 0.52, ry * 0.46, baseAngle * 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Radial blood droplets / directional spray
      const drops = 7 + Math.floor(nextRand() * 4);
      for (let i = 0; i < drops; i++) {
        const ang = baseAngle + (nextRand() - 0.5) * Math.PI * 2;
        const dist = (0.68 + nextRand() * 0.95) * rx;
        const dr = Math.max(1.4, rx * (0.09 + nextRand() * 0.16));
        ctx.fillStyle = i % 3 === 0 ? 'rgba(185, 28, 28, 0.76)' : 'rgba(127, 29, 29, 0.78)';
        ctx.beginPath();
        ctx.ellipse(
          sp.x + Math.cos(ang) * dist,
          sp.y + Math.sin(ang) * dist * yRatio,
          dr * (1.1 + nextRand() * 0.5),
          dr * yRatio,
          ang,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      // Subtle wet sheen highlight
      ctx.fillStyle = 'rgba(248, 113, 113, 0.26)';
      ctx.beginPath();
      ctx.ellipse(sp.x - rx * 0.14, sp.y - ry * 0.12, rx * 0.2, ry * 0.12, -0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  const drawDyingModel = (unit: TabletopUnit, m: ModelToken, progress: number) => {
    const p = Math.max(0, Math.min(1, progress));
    const mp = worldToScreen({ x: m.x, y: m.y }, vp);
    const rx = Math.max(7, m.radius * vp.scale);
    const ry = rx * yRatio;
    const baseDepth = vp.is25d ? Math.max(3, Math.min(7, rx * 0.28)) : 0;
    const topY = mp.y - baseDepth;

    let h = hashModelId(m.id);
    const nextRand = () => {
      h ^= h << 13;
      h ^= h >>> 17;
      h ^= h << 5;
      return ((h >>> 0) % 1000) / 1000;
    };

    const isVehicle = isVehicleUnit(unit);
    const fallDir = nextRand() < 0.5 ? -1 : 1;

    // While waiting for projectile/AI move impact (progress < 0), render model standing normally so it falls ON impact!
    if (progress < 0) {
      ctx.save();
      const baseFill = unit.side === 'player' ? '#2563eb' : '#dc2626';
      ctx.beginPath();
      ctx.ellipse(mp.x, topY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = baseFill;
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      if (vp.is25d) {
        drawStandeeMiniature25d(ctx, unit, m, mp.x, topY, rx, ry, triggerRedrawOnLoad);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.max(8, Math.min(11, rx * 0.85))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.label, mp.x, topY);
      }
      ctx.restore();
      return;
    }

    ctx.save();
    if (isVehicle) {
      // VEHICLE / WALKER EXPLOSION (1.45s): violent shake -> tilting chassis + multi-stage fireball + rising smoke + debris sparks -> fade into crater
      const bodyFade = p < 0.58 ? 1 : Math.max(0, 1 - (p - 0.58) / 0.36);
      if (bodyFade > 0.02) {
        const shakeAmp = p < 0.35 ? (1 - p / 0.35) * 5.2 : 0;
        const jx = (Math.sin(p * 85) * 0.7 + Math.cos(p * 53) * 0.3) * shakeAmp;
        const jy = Math.cos(p * 71) * shakeAmp * 0.6;
        const tilt = fallDir * Math.min(1, Math.max(0, (p - 0.14) / 0.45)) * 0.42;

        ctx.save();
        ctx.globalAlpha = bodyFade;
        ctx.translate(mp.x + jx, topY + jy);
        ctx.rotate(tilt);
        if (vp.is25d) {
          drawStandeeMiniature25d(ctx, unit, m, 0, 0, rx, ry, triggerRedrawOnLoad);
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fillStyle = unit.side === 'player' ? '#1e3a5f' : '#7f1d1d';
          ctx.fill();
        }
        const flashA = p < 0.28 ? 0.85 * (1 - p / 0.28) : 0;
        if (flashA > 0.02) {
          ctx.fillStyle = `rgba(255, 237, 213, ${flashA.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, vp.is25d ? -rx * 0.7 : 0, rx * 1.2, rx * 1.0, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Shockwave ring (0.10 -> 0.62)
      if (p >= 0.1 && p <= 0.64) {
        const rp = (p - 0.1) / 0.54;
        ctx.strokeStyle = `rgba(251, 146, 60, ${((1 - rp) * 0.95).toFixed(3)})`;
        ctx.lineWidth = Math.max(2, (1 - rp) * 5);
        ctx.beginPath();
        ctx.ellipse(mp.x, mp.y, rx * (0.65 + rp * 2.3), ry * (0.65 + rp * 2.3), 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Expanding multi-layer fireball (0.08 -> 0.76)
      if (p >= 0.08 && p <= 0.76) {
        const fp = (p - 0.08) / 0.68;
        const grow = fp < 0.35 ? fp / 0.35 : 1 - (fp - 0.35) / 0.65;
        const fireR = rx * (0.55 + Math.sin(fp * Math.PI) * 1.5);
        const cy = topY - rx * (0.45 + fp * 0.45);
        const grad = ctx.createRadialGradient(mp.x, cy, fireR * 0.1, mp.x, cy, Math.max(4, fireR));
        grad.addColorStop(0, `rgba(254, 249, 195, ${(grow * 0.98).toFixed(3)})`);
        grad.addColorStop(0.42, `rgba(251, 146, 60, ${(grow * 0.92).toFixed(3)})`);
        grad.addColorStop(0.78, `rgba(220, 38, 38, ${(grow * 0.72).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(127, 29, 29, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(mp.x, cy, fireR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rising dark smoke puffs (0.20 -> 1.00)
      if (p >= 0.2) {
        const sp2 = (p - 0.2) / 0.8;
        for (let i = 0; i < 6; i++) {
          const ang = nextRand() * Math.PI * 2;
          const spread = (0.25 + nextRand() * 0.7) * rx;
          const lift = sp2 * rx * (1.3 + nextRand() * 1.15);
          const puffR = rx * (0.36 + sp2 * (0.5 + nextRand() * 0.32));
          const alpha = Math.sin(sp2 * Math.PI) * 0.68;
          ctx.fillStyle = i % 2 === 0 ? `rgba(24, 24, 27, ${alpha.toFixed(3)})` : `rgba(63, 63, 70, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(mp.x + Math.cos(ang) * spread * (0.5 + sp2 * 0.7), topY - rx * 0.35 - lift, puffR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Flying fiery debris sparks (0.12 -> 0.88)
      if (p >= 0.12 && p <= 0.88) {
        const dp = (p - 0.12) / 0.76;
        for (let i = 0; i < 10; i++) {
          const ang = nextRand() * Math.PI * 2;
          const speed = (1.1 + nextRand() * 1.6) * rx;
          const sx = mp.x + Math.cos(ang) * speed * dp;
          const arcY = -Math.sin(dp * Math.PI) * rx * (0.95 + nextRand() * 0.9);
          const sy = topY - rx * 0.3 + Math.sin(ang) * speed * dp * yRatio + arcY;
          ctx.fillStyle = `rgba(253, 186, 116, ${((1 - dp) * 0.98).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1.8, rx * 0.11 * (1 - dp * 0.35)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // ORGANIC MODEL FALL & BLEED (1.45s): hit jolt + crimson death ring -> topple sideways/onto back -> blood stains on body + arcing blood spray -> fade into blood puddle
      const bodyFade = p < 0.76 ? 1 : Math.max(0, 1 - (p - 0.76) / 0.24);

      // Crimson death shock ring so eye immediately spots every falling model (0.00 -> 0.42)
      if (p < 0.44) {
        const rp = p / 0.44;
        ctx.strokeStyle = `rgba(239, 68, 68, ${((1 - rp) * 0.95).toFixed(3)})`;
        ctx.lineWidth = Math.max(2, (1 - rp) * 4);
        ctx.beginPath();
        ctx.ellipse(mp.x, mp.y, rx * (0.85 + rp * 1.45), ry * (0.85 + rp * 1.45), 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Fading base disc underneath as miniature topples off it
      if (bodyFade > 0.02) {
        ctx.save();
        ctx.globalAlpha = bodyFade * 0.65;
        ctx.beginPath();
        ctx.ellipse(mp.x, topY, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = unit.side === 'player' ? '#1e3a5f' : '#7f1d1d';
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      // Ease-out topple angle (0 -> ±88°) with impact bounce at 0.54
      const fallT = Math.max(0, Math.min(1, (p - 0.08) / 0.46));
      const easeOut = 1 - Math.pow(1 - fallT, 3);
      const bounce = p > 0.54 && p < 0.68 ? Math.sin(((p - 0.54) / 0.14) * Math.PI) * 0.1 : 0;
      const rotRad = fallDir * (easeOut - bounce) * (Math.PI * 0.49);
      const joltY = p < 0.12 ? -Math.sin((p / 0.12) * Math.PI) * rx * 0.42 : 0;
      const dropY = easeOut * ry * 0.35;

      if (bodyFade > 0.02) {
        ctx.save();
        ctx.globalAlpha = bodyFade;
        ctx.translate(mp.x, topY + joltY + dropY);
        ctx.rotate(rotRad);
        if (vp.is25d) {
          drawStandeeMiniature25d(ctx, unit, m, 0, 0, rx, ry, triggerRedrawOnLoad);
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fillStyle = unit.side === 'player' ? '#1e3a5f' : '#7f1d1d';
          ctx.fill();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#fecaca';
          ctx.font = `bold ${Math.max(8, Math.min(11, rx * 0.85))}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✕', 0, 0);
        }

        // Bright crimson impact flash on hit (0.00 -> 0.24)
        if (p < 0.24) {
          const fa = (1 - p / 0.24) * 0.82;
          ctx.fillStyle = `rgba(248, 113, 113, ${fa.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, vp.is25d ? -rx * 0.85 : 0, rx * 1.0, rx * 1.05, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Growing crimson blood stains directly on the falling/fallen miniature (0.14 -> 1.0)
        if (p >= 0.14) {
          const stainGrow = Math.min(1, (p - 0.14) / 0.4);
          for (let i = 0; i < 4; i++) {
            const bx = (nextRand() - 0.5) * rx * 0.9;
            const by = vp.is25d ? -(0.3 + nextRand() * 1.0) * rx : (nextRand() - 0.5) * ry * 0.75;
            const br = rx * (0.24 + nextRand() * 0.24) * stainGrow;
            ctx.fillStyle = i % 2 === 0 ? 'rgba(153, 27, 27, 0.9)' : 'rgba(220, 38, 38, 0.82)';
            ctx.beginPath();
            ctx.ellipse(bx, by, br * 1.2, br * 0.9, nextRand() * Math.PI, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Arcing crimson blood spray droplets bursting out as model falls (0.05 -> 0.80)
      if (p >= 0.05 && p <= 0.82) {
        const sp2 = (p - 0.05) / 0.77;
        for (let i = 0; i < 10; i++) {
          const ang = (fallDir > 0 ? -0.35 : Math.PI + 0.35) + (nextRand() - 0.5) * 2.4;
          const dist = (0.75 + nextRand() * 1.45) * rx * sp2;
          const arcY = -Math.sin(sp2 * Math.PI) * rx * (0.75 + nextRand() * 0.75);
          const bx = mp.x + Math.cos(ang) * dist;
          const by = topY - rx * 0.5 * (1 - sp2) + Math.sin(ang) * dist * yRatio + arcY;
          const dr = Math.max(2, rx * (0.12 + nextRand() * 0.14) * (1 - sp2 * 0.2));
          ctx.fillStyle = `rgba(220, 38, 38, ${((1 - sp2 * 0.7) * 0.95).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(bx, by, dr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  };

  // Pre-collect living models + cohesion tethers + active death animations
  const livingModelsScreen: Array<{ m: ModelToken; sp: Vec2 }> = [];
  type RenderableItem = { sortY: number; draw: () => void };
  const depthQueue: RenderableItem[] = [];

  for (const unit of state.units) {
    if (unit.embarkedInId) continue;
    for (const m of unit.models) {
      if (!m.alive) {
        const dying = overlay.dyingModels?.get(m.id);
        if (dying) {
          const p = (renderNow - dying.startedAt) / Math.max(1, dying.durationMs);
          if (p < 1) {
            // Permanent blood/scorch decal fades in underneath as the model finishes falling/exploding
            const decalAlpha = Math.max(0, Math.min(1, (p - 0.32) / 0.58));
            drawFallenDecal(unit, m, decalAlpha);
            if (vp.is25d) {
              depthQueue.push({
                sortY: m.y + 0.05,
                draw: () => drawDyingModel(unit, m, p),
              });
            } else {
              drawDyingModel(unit, m, p);
            }
            continue;
          }
        }
        drawFallenDecal(unit, m, 1);
      }
    }
  }

  for (const unit of state.units) {
    if (unit.activity === 'destroyed' || unit.embarkedInId) continue;
    const alive = unit.models.filter((m) => m.alive);
    if (alive.length === 0) continue;

    const isSelected = unit.id === state.selectedUnitId;
    const isTarget = Boolean(targetUnit && unit.id === targetUnit.id);
    const coherency = checkUnitCoherency(unit);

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
      const pos = getModelWorldPos(m);
      const sp = worldToScreen(pos, vp);
      livingModelsScreen.push({ m, sp });
      const broken = coherency.brokenModelIds.includes(m.id);
      if (vp.is25d) {
        depthQueue.push({
          sortY: pos.y,
          draw: () => drawLivingModel(unit, m, isSelected, isTarget, broken),
        });
      } else {
        drawLivingModel(unit, m, isSelected, isTarget, broken);
      }
    }
  }

  // In 2.5D mode: Y-sort elevated terrains & living models together, with automatic wall transparency!
  if (vp.is25d) {
    for (const terrain of elevatedTerrains25d) {
      const hPx = getTerrainHeightInches(terrain) * vp.scale * 0.72;
      const occludes = terrainOccludesAnyModel(terrain, hPx, vp, livingModelsScreen);
      depthQueue.push({
        sortY: getTerrainSortY(terrain),
        draw: () => {
          drawTerrain25d(
            ctx,
            terrain,
            vp,
            state.selectedTerrainId === terrain.id,
            occludes,
            triggerRedrawOnLoad,
          );
          if (terrainHasTrait(terrain, 'dangerous')) {
            drawDangerousBorder25d(ctx, terrain, vp, state.selectedTerrainId === terrain.id, true);
          }
        },
      });
    }
    depthQueue.sort((a, b) => a.sortY - b.sortY);
    for (const item of depthQueue) {
      item.draw();
    }
  }

  // Draw unit name plates on top of all models & walls so labels stay crisp
  for (const unit of state.units) {
    if (unit.activity === 'destroyed' || unit.embarkedInId) continue;
    const alive = unit.models.filter((m) => m.alive);
    if (alive.length === 0) continue;
    const isSelected = unit.id === state.selectedUnitId;

    // Unit name plate above rendered centroid (tracks smooth AI movement!)
    const renderedPositions = alive.map((m) => getModelWorldPos(m));
    const renderCentroid = {
      x: renderedPositions.reduce((s, p) => s + p.x, 0) / renderedPositions.length,
      y: renderedPositions.reduce((s, p) => s + p.y, 0) / renderedPositions.length,
    };
    const cent = worldToScreen(renderCentroid, vp);
    const topY =
      Math.min(
        ...alive.map(
          (m) =>
            worldToScreen(getModelWorldPos(m), vp).y -
            (vp.is25d ? Math.max(26, m.radius * vp.scale * 2.45) : Math.max(7, m.radius * vp.scaleY)),
        ),
      ) - (vp.is25d ? 10 : 15);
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

  // Pulsing "OPR dla Opornych" Bootcamp target ring & callout directly on Canvas
  if (overlay.bootcampHint) {
    const hint = overlay.bootcampHint;
    const hp = worldToScreen(hint.point, vp);
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.0065);
    const rx = Math.max(16, hint.radiusIn * vp.scale) * (0.94 + pulse * 0.16);
    const ry = Math.max(12, hint.radiusIn * vp.scaleY) * (0.94 + pulse * 0.16);

    ctx.save();
    // Soft glowing fill
    ctx.beginPath();
    ctx.ellipse(hp.x, hp.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle =
      hint.kind === 'move_here'
        ? 'rgba(74, 222, 128, 0.22)'
        : hint.kind === 'click_enemy'
          ? 'rgba(248, 113, 113, 0.2)'
          : 'rgba(250, 204, 21, 0.22)';
    ctx.fill();

    // Bold pulsing ring
    ctx.strokeStyle = hint.color;
    ctx.lineWidth = 3;
    ctx.setLineDash(hint.kind === 'move_here' ? [7, 5] : []);
    ctx.stroke();
    ctx.setLineDash([]);

    // Floating callout pill above the target
    const pillY = hp.y - ry - (vp.is25d ? 26 : 16) - pulse * 5;
    ctx.font = '800 12px system-ui, sans-serif';
    const tw = ctx.measureText(hint.label).width + 18;
    const th = 24;
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.roundRect(hp.x - tw / 2, pillY - th / 2, tw, th, 999);
    ctx.fill();
    ctx.strokeStyle = hint.color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fefce8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hint.label, hp.x, pillY + 0.5);
    ctx.restore();
  }

  // Animated weapon-specific combat feedback (salvos, flamers, beams, blasts, melee slashes, explosions & floaters)
  if (overlay.effects && overlay.effects.length > 0) {
    const now = performance.now();
    const liftPx = vp.is25d ? Math.max(12, vp.scale * 0.8) : 0;

    for (const ef of overlay.effects) {
      const elapsed = now - ef.createdAt;
      if (elapsed < 0 || elapsed >= ef.durationMs) continue;
      const t = elapsed / ef.durationMs;
      const fade = t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86);

      if (ef.kind === 'salvo' || ef.kind === 'tracer') {
        const origins = ef.origins && ef.origins.length > 0 ? ef.origins : [ef.from];
        const targets = ef.targets && ef.targets.length > 0 ? ef.targets : [ef.to];
        const boltCount = Math.max(origins.length, Math.min(6, origins.length * 2));

        ctx.save();
        for (let i = 0; i < boltCount; i++) {
          const stagger = (i / Math.max(1, boltCount)) * 0.36;
          const bt = (t - stagger) / 0.64;
          if (bt < 0 || bt > 1) continue;
          const o = worldToScreen(origins[i % origins.length], vp);
          const dst = worldToScreen(targets[i % targets.length], vp);
          const ax = o.x;
          const ay = o.y - liftPx;
          const bx = dst.x;
          const by = dst.y - liftPx;

          // Muzzle flash at shooter
          if (bt < 0.25) {
            const mf = 1 - bt / 0.25;
            ctx.globalAlpha = mf * 0.9;
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.arc(ax, ay, 4 + mf * 5, 0, Math.PI * 2);
            ctx.fill();
          }

          // Glowing tracer streak traveling from shooter -> target
          const headT = Math.min(1, bt / 0.58);
          const tailT = Math.max(0, headT - 0.28);
          const hx = ax + (bx - ax) * headT;
          const hy = ay + (by - ay) * headT;
          const tx0 = ax + (bx - ax) * tailT;
          const ty0 = ay + (by - ay) * tailT;

          if (bt < 0.72) {
            const streakAlpha = bt < 0.58 ? 0.95 : Math.max(0, 1 - (bt - 0.58) / 0.14);
            ctx.globalAlpha = streakAlpha * 0.5;
            ctx.strokeStyle = ef.color;
            ctx.lineWidth = 6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(tx0, ty0);
            ctx.lineTo(hx, hy);
            ctx.stroke();

            ctx.globalAlpha = streakAlpha;
            ctx.strokeStyle = '#fef9c3';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(tx0, ty0);
            ctx.lineTo(hx, hy);
            ctx.stroke();
          }

          // Impact spark ring at target
          if (bt > 0.5) {
            const rt = (bt - 0.5) / 0.5;
            ctx.globalAlpha = Math.max(0, (1 - rt) * 0.85);
            ctx.strokeStyle = ef.color;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(bx, by, 4 + rt * 16, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      } else if (ef.kind === 'flamer') {
        const a = worldToScreen(ef.from, vp);
        const b = worldToScreen(ef.to, vp);
        const ax = a.x;
        const ay = a.y - liftPx;
        const bx = b.x;
        const by = b.y - liftPx;
        const ang = Math.atan2(by - ay, bx - ax);
        const dist = Math.max(24, Math.hypot(bx - ax, by - ay));
        const reach = Math.min(1, t / 0.35);

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        const coneLen = dist * reach;
        const coneHalfW = Math.max(18, coneLen * 0.24);
        const grad = ctx.createLinearGradient(0, 0, coneLen, 0);
        grad.addColorStop(0, 'rgba(254, 249, 195, 0.92)');
        grad.addColorStop(0.35, 'rgba(251, 146, 60, 0.78)');
        grad.addColorStop(0.8, 'rgba(239, 68, 68, 0.52)');
        grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.globalAlpha = fade;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(coneLen, -coneHalfW);
        ctx.quadraticCurveTo(coneLen * 1.12, 0, coneLen, coneHalfW);
        ctx.closePath();
        ctx.fill();

        // Swirling flame & ember tongues
        for (let i = 0; i < 12; i++) {
          const pFrac = ((i / 12 + t * 1.4) % 1) * reach;
          const px = pFrac * dist;
          const spread = Math.sin(i * 2.7 + t * 9) * coneHalfW * pFrac * 0.82;
          const rad = (5 + (i % 4) * 2.5) * (1 - pFrac * 0.35);
          ctx.globalAlpha = fade * (0.85 - pFrac * 0.5);
          ctx.fillStyle = i % 3 === 0 ? '#fef08a' : i % 3 === 1 ? '#fb923c' : '#ef4444';
          ctx.beginPath();
          ctx.arc(px, spread, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (ef.kind === 'beam') {
        const a = worldToScreen(ef.from, vp);
        const b = worldToScreen(ef.to, vp);
        const ax = a.x;
        const ay = a.y - liftPx;
        const bx = b.x;
        const by = b.y - liftPx;
        const pulse = 1 + Math.sin(t * Math.PI * 6) * 0.18;

        ctx.save();
        ctx.lineCap = 'round';
        // Wide outer plasma/laser aura
        ctx.globalAlpha = fade * 0.42;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 13 * pulse;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Mid glow
        ctx.globalAlpha = fade * 0.8;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 6 * pulse;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // White hot core
        ctx.globalAlpha = fade;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Muzzle & impact scorch rings
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ax, ay, 5.5 * fade, 0, Math.PI * 2);
        ctx.arc(bx, by, 7 * fade, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = fade * 0.85;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(bx, by, 8 + t * 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (ef.kind === 'blast') {
        const a = worldToScreen(ef.from, vp);
        const b = worldToScreen(ef.to, vp);
        const ax = a.x;
        const ay = a.y - liftPx;
        const bx = b.x;
        const by = b.y - liftPx;
        const dist = Math.hypot(bx - ax, by - ay);
        const arcH = Math.min(95, Math.max(26, dist * 0.28));

        ctx.save();
        if (t < 0.42) {
          // Parabolic shell flight with smoke trail
          const ft = t / 0.42;
          for (let s = 0; s < 5; s++) {
            const st = Math.max(0, ft - s * 0.06);
            const sx = ax + (bx - ax) * st;
            const sy = ay + (by - ay) * st - Math.sin(st * Math.PI) * arcH;
            ctx.globalAlpha = Math.max(0, (1 - s * 0.2) * 0.65);
            ctx.fillStyle = s === 0 ? '#fef08a' : '#94a3b8';
            ctx.beginPath();
            ctx.arc(sx, sy, s === 0 ? 5.5 : 3.5 + s * 0.8, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Expanding blast fireball + shockwave ring
          const et = (t - 0.42) / 0.58;
          const blastR = Math.max(24, (ef.radiusIn ?? 2.2) * vp.scale * 0.85);
          const curR = blastR * (0.25 + et * 0.95);
          const eFade = Math.max(0, 1 - et);

          const grad = ctx.createRadialGradient(bx, by, 2, bx, by, curR);
          grad.addColorStop(0, `rgba(254, 249, 195, ${(eFade * 0.92).toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(251, 146, 60, ${(eFade * 0.72).toFixed(3)})`);
          grad.addColorStop(0.8, `rgba(220, 38, 38, ${(eFade * 0.35).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(bx, by, curR, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = eFade * 0.9;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3 * eFade + 1;
          ctx.beginPath();
          ctx.arc(bx, by, curR * 1.08, 0, Math.PI * 2);
          ctx.stroke();

          // Flying shrapnel sparks
          for (let k = 0; k < 8; k++) {
            const ka = (k / 8) * Math.PI * 2 + 0.3;
            const kr = curR * (0.55 + et * 0.75);
            ctx.fillStyle = k % 2 === 0 ? '#fef08a' : '#fb923c';
            ctx.beginPath();
            ctx.arc(bx + Math.cos(ka) * kr, by + Math.sin(ka) * kr * 0.8, 2.5 * eFade + 0.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      } else if (ef.kind === 'explosion') {
        const b = worldToScreen(ef.to, vp);
        const cx = b.x;
        const cy = b.y - liftPx * 0.8;
        const maxR = ef.isVehicle ? Math.max(38, vp.scale * 2.4) : Math.max(18, vp.scale * 1.05);
        const curR = maxR * (0.2 + t * 0.95);
        const eFade = Math.max(0, 1 - t);

        ctx.save();
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, curR);
        grad.addColorStop(0, `rgba(255, 255, 255, ${(eFade * 0.95).toFixed(3)})`);
        grad.addColorStop(0.35, `rgba(251, 146, 60, ${(eFade * 0.82).toFixed(3)})`);
        grad.addColorStop(0.75, `rgba(185, 28, 28, ${(eFade * 0.45).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(30, 41, 59, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, curR, 0, Math.PI * 2);
        ctx.fill();

        if (ef.isVehicle) {
          ctx.globalAlpha = eFade * 0.9;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(cx, cy, curR * 1.15, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (ef.kind === 'melee') {
        const a = worldToScreen(ef.from, vp);
        const b = worldToScreen(ef.to, vp);
        const cx = b.x;
        const cy = b.y - liftPx;
        const baseAng = Math.atan2(b.y - a.y, b.x - a.x);
        const r = Math.max(16, vp.scale * 1.05) + t * 12;
        const sweep = Math.min(1, t / 0.45);

        ctx.save();
        // Dynamic sweeping curved slash arc
        const startA = baseAng - 1.15;
        const endA = startA + 2.3 * sweep;
        ctx.globalAlpha = fade * 0.55;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 10 * (1 - t * 0.4);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, r, startA, endA);
        ctx.stroke();

        ctx.globalAlpha = fade;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, startA + 0.15 * sweep, endA);
        ctx.stroke();

        // Cross-slash spark burst
        for (let k = 0; k < 6; k++) {
          const sa = baseAng - 0.9 + k * 0.36;
          const sr = 6 + t * 24;
          ctx.globalAlpha = fade * 0.9;
          ctx.fillStyle = k % 2 === 0 ? '#fef08a' : '#ffffff';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(sa) * sr, cy + Math.sin(sa) * sr, 2.6 * fade + 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (ef.kind === 'floater' && ef.text) {
        const b = worldToScreen(ef.to, vp);
        const lift = vp.is25d ? Math.max(26, vp.scale * 1.65) : 16;
        const y = b.y - lift - t * 34;
        const alpha = t < 0.72 ? 1 : Math.max(0, (1 - t) / 0.28);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '800 14px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
        ctx.strokeText(ef.text, b.x, y);
        ctx.fillStyle = ef.color;
        ctx.fillText(ef.text, b.x, y);
        ctx.restore();
      }
    }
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

  let scheduledRedraw = false;
  const triggerRedrawOnLoad = () => {
    if (scheduledRedraw) return;
    scheduledRedraw = true;
    requestAnimationFrame(() => renderTabletopCanvas(canvas, state, vp, overlay));
  };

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
