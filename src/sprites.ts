import { unitHasRule } from './parser.ts';
import type { ModelToken, TabletopUnit } from './types.ts';

export type MiniatureKind =
  | 'tank'
  | 'walker'
  | 'biker'
  | 'flying'
  | 'hero'
  | 'heavy_infantry'
  | 'infantry';

/**
 * Automatically infers a tactical role archetype from OPR unit stats, rules, and name.
 */
export function classifyMiniatureKind(unit: TabletopUnit, model: ModelToken): MiniatureKind {
  const n = unit.name.toLowerCase();
  if (
    unit.transportCapacity !== null ||
    /\b(tank|apc|truck|vehicle|battlewagon|land raider|rhino|chimera|gunship|barge)\b/i.test(n) ||
    (model.maxWounds >= 9 && !unitHasRule(unit, /\bHero\b/i) && !/\b(walker|mech|titan|suit)\b/i.test(n))
  ) {
    return 'tank';
  }
  if (
    /\b(walker|exo-suit|dreadnought|mech|titan|oni|suit|golem|giant|monster)\b/i.test(n) ||
    (model.maxWounds >= 6 && unit.models.length <= 3 && !unitHasRule(unit, /\bHero\b/i))
  ) {
    return 'walker';
  }
  if (/\b(biker|bike|cavalry|rider|speeder|jetbike|steed|hound|buggy)\b/i.test(n)) {
    return 'biker';
  }
  if (unitHasRule(unit, /\bFlying\b/i)) {
    return 'flying';
  }
  if (model.label === 'H' || (unit.models.length === 1 && unitHasRule(unit, /\bHero\b/i))) {
    return 'hero';
  }
  if (model.maxWounds >= 3) {
    return 'heavy_infantry';
  }
  return 'infantry';
}

export function getDefaultFacing(unit: TabletopUnit): number {
  return unit.side === 'player' ? -Math.PI / 2 : Math.PI / 2;
}

/**
 * Renders Style A: Premium 3D Tactical Acrylic Token on top of the tilted base,
 * featuring a beveled metallic highlight, crisp role emblem, and a directional facing chevron.
 */
export function drawMiniature25d(
  ctx: CanvasRenderingContext2D,
  unit: TabletopUnit,
  model: ModelToken,
  cx: number,
  topY: number,
  rx: number,
  ry: number,
): void {
  const kind = classifyMiniatureKind(unit, model);
  const facing = model.facing ?? getDefaultFacing(unit);
  const isPlayer = unit.side === 'player';
  const isDone = unit.activity === 'activated';
  const isHero = kind === 'hero';
  const hasRanged = unit.weapons.some((w) => w.range > 0);

  ctx.save();

  // 1) Glossy acrylic radial gradient & inner bevel ring on the base top
  const grad = ctx.createRadialGradient(
    cx - rx * 0.25,
    topY - ry * 0.35,
    rx * 0.1,
    cx,
    topY,
    rx * 1.05,
  );
  if (isPlayer) {
    grad.addColorStop(0, isDone ? '#3b6ea5' : '#60a5fa');
    grad.addColorStop(0.6, isDone ? '#1e3a5f' : '#2563eb');
    grad.addColorStop(1, '#172554');
  } else {
    grad.addColorStop(0, isDone ? '#a8444e' : '#f87171');
    grad.addColorStop(0.6, isDone ? '#5c1d24' : '#dc2626');
    grad.addColorStop(1, '#450a0a');
  }

  ctx.beginPath();
  ctx.ellipse(cx, topY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle inner metallic rim
  ctx.beginPath();
  ctx.ellipse(cx, topY, Math.max(4, rx - 2.4), Math.max(3, ry - 1.8), 0, 0, Math.PI * 2);
  ctx.strokeStyle = isHero
    ? 'rgba(251, 191, 36, 0.85)'
    : isPlayer
      ? 'rgba(191, 219, 254, 0.45)'
      : 'rgba(254, 202, 202, 0.45)';
  ctx.lineWidth = isHero ? 1.6 : 1;
  ctx.stroke();

  // 2) Directional Facing Chevron on the perimeter of the tilted ellipse
  const fx = Math.cos(facing);
  const fy = Math.sin(facing);
  const tipX = cx + fx * (rx + Math.max(4.5, rx * 0.32));
  const tipY = topY + fy * (ry + Math.max(3.5, ry * 0.32));
  const leftAng = facing - 0.38;
  const rightAng = facing + 0.38;
  const b1x = cx + Math.cos(leftAng) * (rx * 0.92);
  const b1y = topY + Math.sin(leftAng) * (ry * 0.92);
  const b2x = cx + Math.cos(rightAng) * (rx * 0.92);
  const b2y = topY + Math.sin(rightAng) * (ry * 0.92);

  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(b1x, b1y);
  ctx.lineTo(b2x, b2y);
  ctx.closePath();
  ctx.fillStyle = isHero ? '#fbbf24' : isPlayer ? '#7dd3fc' : '#fca5a5';
  ctx.fill();
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3) Crisp minimalist tactical role emblem centered slightly above base middle
  const iconY = topY - ry * 0.14;
  const r = Math.max(4.5, Math.min(rx * 0.42, 11));
  ctx.strokeStyle = isHero ? '#fde68a' : '#f8fafc';
  ctx.fillStyle = isHero ? '#fbbf24' : '#f8fafc';
  ctx.lineWidth = Math.max(1.3, r * 0.22);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'hero') {
    // Sharp 3-point commander crown
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.9, iconY + r * 0.45);
    ctx.lineTo(cx - r * 0.95, iconY - r * 0.4);
    ctx.lineTo(cx - r * 0.35, iconY + r * 0.05);
    ctx.lineTo(cx, iconY - r * 0.65);
    ctx.lineTo(cx + r * 0.35, iconY + r * 0.05);
    ctx.lineTo(cx + r * 0.95, iconY - r * 0.4);
    ctx.lineTo(cx + r * 0.9, iconY + r * 0.45);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'flying') {
    // Aviation / jump-pack wings
    ctx.beginPath();
    ctx.moveTo(cx - r * 1.15, iconY - r * 0.35);
    ctx.lineTo(cx - r * 0.2, iconY + r * 0.1);
    ctx.lineTo(cx, iconY - r * 0.15);
    ctx.lineTo(cx + r * 0.2, iconY + r * 0.1);
    ctx.lineTo(cx + r * 1.15, iconY - r * 0.35);
    ctx.moveTo(cx - r * 0.85, iconY + r * 0.2);
    ctx.lineTo(cx, iconY + r * 0.45);
    ctx.lineTo(cx + r * 0.85, iconY + r * 0.2);
    ctx.stroke();
  } else if (kind === 'tank') {
    // NATO-style armored hull oval + central turret dot
    ctx.beginPath();
    ctx.roundRect(cx - r * 1.05, iconY - r * 0.48, r * 2.1, r * 0.96, r * 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, iconY, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'walker') {
    // Sharp hexagon mech emblem
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      const px = cx + Math.cos(a) * r * 0.82;
      const py = iconY + Math.sin(a) * r * 0.72;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.38, iconY);
    ctx.lineTo(cx + r * 0.38, iconY);
    ctx.stroke();
  } else if (kind === 'biker') {
    // Twin forward speed chevrons
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.65, iconY - r * 0.45);
    ctx.lineTo(cx - r * 0.05, iconY);
    ctx.lineTo(cx - r * 0.65, iconY + r * 0.45);
    ctx.moveTo(cx + r * 0.05, iconY - r * 0.45);
    ctx.lineTo(cx + r * 0.65, iconY);
    ctx.lineTo(cx + r * 0.05, iconY + r * 0.45);
    ctx.stroke();
  } else if (kind === 'heavy_infantry') {
    // Heavy shield emblem
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.72, iconY - r * 0.55);
    ctx.lineTo(cx + r * 0.72, iconY - r * 0.55);
    ctx.lineTo(cx + r * 0.72, iconY + r * 0.05);
    ctx.lineTo(cx, iconY + r * 0.68);
    ctx.lineTo(cx - r * 0.72, iconY + r * 0.05);
    ctx.closePath();
    ctx.stroke();
  } else if (hasRanged) {
    // Ranged infantry crosshair
    ctx.beginPath();
    ctx.arc(cx, iconY, r * 0.56, 0, Math.PI * 2);
    ctx.moveTo(cx - r * 0.88, iconY);
    ctx.lineTo(cx - r * 0.3, iconY);
    ctx.moveTo(cx + r * 0.3, iconY);
    ctx.lineTo(cx + r * 0.88, iconY);
    ctx.moveTo(cx, iconY - r * 0.88);
    ctx.lineTo(cx, iconY - r * 0.3);
    ctx.moveTo(cx, iconY + r * 0.3);
    ctx.lineTo(cx, iconY + r * 0.88);
    ctx.stroke();
  } else {
    // Melee infantry crossed blades
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.68, iconY - r * 0.55);
    ctx.lineTo(cx + r * 0.68, iconY + r * 0.55);
    ctx.moveTo(cx + r * 0.68, iconY - r * 0.55);
    ctx.lineTo(cx - r * 0.68, iconY + r * 0.55);
    ctx.stroke();
  }

  ctx.restore();
}
