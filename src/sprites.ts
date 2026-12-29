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
 * Automatically infers a miniature silhouette archetype from OPR unit stats, rules, and name.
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
 * Renders a stylized 2.5D vector miniature standing on top of its base at (cx, topY),
 * oriented according to `facingRad`.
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

  const armorMain = isPlayer
    ? isDone
      ? '#3b6ea5'
      : '#60a5fa'
    : isDone
      ? '#a8444e'
      : '#f87171';
  const armorDark = isPlayer ? '#1e3a8a' : '#7f1d1d';
  const armorTrim = isPlayer ? '#dbeafe' : '#fee2e2';
  const metal = '#cbd5e1';
  const metalDark = '#475569';
  const gold = '#fbbf24';

  const hasRanged = unit.weapons.some((w) => w.range > 0);
  const s = Math.max(8, rx); // unit scale in pixels

  ctx.save();

  // === 1. TANK / APC / TRANSPORT ===
  if (kind === 'tank') {
    ctx.translate(cx, topY - s * 0.12);
    ctx.rotate(facing);

    // Armored hull + tracks
    const hw = s * 0.92;
    const hh = s * 0.68;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-hw, -hh - s * 0.12, hw * 2, s * 0.24);
    ctx.fillRect(-hw, hh - s * 0.12, hw * 2, s * 0.24);

    // Hull body
    ctx.fillStyle = armorDark;
    ctx.strokeStyle = armorTrim;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-hw * 0.88, -hh * 0.82, hw * 1.76, hh * 1.64, 4);
    ctx.fill();
    ctx.stroke();

    // Front glacis plate highlight
    ctx.fillStyle = armorMain;
    ctx.fillRect(hw * 0.15, -hh * 0.65, hw * 0.62, hh * 1.3);

    // Turret + cannon barrel pointing along +X (facing)
    ctx.fillStyle = metalDark;
    ctx.fillRect(0, -s * 0.1, hw * 1.15, s * 0.2);
    ctx.fillStyle = metal;
    ctx.fillRect(hw * 0.85, -s * 0.12, s * 0.22, s * 0.24);

    ctx.beginPath();
    ctx.arc(-s * 0.08, 0, s * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = armorMain;
    ctx.fill();
    ctx.strokeStyle = armorTrim;
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.restore();
    return;
  }

  // === 2. BIKER / SPEEDER / CAVALRY ===
  if (kind === 'biker') {
    ctx.translate(cx, topY - s * 0.18);
    ctx.rotate(facing);

    // Bike chassis
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-s * 0.85, -s * 0.22, s * 1.7, s * 0.44);
    ctx.fillStyle = armorMain;
    ctx.strokeStyle = armorTrim;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-s * 0.65, -s * 0.26, s * 1.35, s * 0.52, 4);
    ctx.fill();
    ctx.stroke();

    // Twin front guns / headlight
    ctx.fillStyle = metal;
    ctx.fillRect(s * 0.55, -s * 0.24, s * 0.42, s * 0.11);
    ctx.fillRect(s * 0.55, s * 0.13, s * 0.42, s * 0.11);

    // Rider torso & helmet
    ctx.beginPath();
    ctx.arc(-s * 0.12, 0, s * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = armorDark;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-s * 0.05, 0, s * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = armorTrim;
    ctx.fill();

    ctx.restore();
    return;
  }

  // === 3. WALKER / MECH / EXO-SUIT ===
  if (kind === 'walker') {
    const hoverY = topY - s * 0.58;
    // Legs anchored on base
    ctx.strokeStyle = metalDark;
    ctx.lineWidth = Math.max(3, s * 0.24);
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.28, topY);
    ctx.lineTo(cx - s * 0.24, hoverY + s * 0.15);
    ctx.moveTo(cx + s * 0.28, topY);
    ctx.lineTo(cx + s * 0.24, hoverY + s * 0.15);
    ctx.stroke();

    // Upper torso rotated slightly toward facing
    const fx = Math.cos(facing);
    const fy = Math.sin(facing);

    // Wide armored shoulders
    ctx.fillStyle = armorDark;
    ctx.strokeStyle = armorTrim;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(cx - s * 0.58, hoverY - s * 0.34, s * 1.16, s * 0.68, 5);
    ctx.fill();
    ctx.stroke();

    // Cockpit visor
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(cx + fx * s * 0.2 - s * 0.18, hoverY + fy * s * 0.1 - s * 0.1, s * 0.36, s * 0.18);

    // Heavy weapon arm pointing along facing
    ctx.strokeStyle = metal;
    ctx.lineWidth = Math.max(3, s * 0.2);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.38, hoverY);
    ctx.lineTo(cx + s * 0.38 + fx * s * 0.72, hoverY + fy * s * 0.72);
    ctx.stroke();

    // Melee claw/blade on left arm
    ctx.strokeStyle = gold;
    ctx.lineWidth = Math.max(2, s * 0.14);
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.38, hoverY);
    ctx.lineTo(cx - s * 0.38 + fx * s * 0.52, hoverY + fy * s * 0.52);
    ctx.stroke();

    ctx.restore();
    return;
  }

  // === 4. FLYING / HERO / HEAVY INFANTRY / INFANTRY (Standing 2.5D figure) ===
  const isFlying = kind === 'flying';
  const isHero = kind === 'hero';
  const isHeavy = kind === 'heavy_infantry';

  // Hover elevation for Flying units (casts shadow on base!)
  const liftY = isFlying ? s * 0.68 : 0;
  if (isFlying) {
    ctx.beginPath();
    ctx.ellipse(cx, topY, rx * 0.55, ry * 0.45, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.fill();
  }

  const footY = topY - liftY;
  const bodyH = s * (isHero ? 0.92 : isHeavy ? 0.85 : 0.72);
  const bodyW = s * (isHeavy ? 0.58 : isHero ? 0.5 : 0.44);
  const chestY = footY - bodyH * 0.58;
  const headY = footY - bodyH * 0.95;
  const fx = Math.cos(facing);
  const fy = Math.sin(facing);

  // Flying wings / jump pack silhouette behind torso
  if (isFlying) {
    ctx.fillStyle = armorTrim;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(cx, chestY);
    ctx.lineTo(cx - s * 0.95, chestY - s * 0.45);
    ctx.lineTo(cx - s * 0.65, chestY + s * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, chestY);
    ctx.lineTo(cx + s * 0.95, chestY - s * 0.45);
    ctx.lineTo(cx + s * 0.65, chestY + s * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Hero flowing cape behind torso
  if (isHero) {
    ctx.fillStyle = isPlayer ? '#1d4ed8' : '#991b1b';
    ctx.beginPath();
    ctx.moveTo(cx - bodyW * 0.75, chestY - s * 0.1);
    ctx.lineTo(cx + bodyW * 0.75, chestY - s * 0.1);
    ctx.lineTo(cx + bodyW * 1.15 - fx * s * 0.25, footY + s * 0.08);
    ctx.lineTo(cx - bodyW * 1.15 - fx * s * 0.25, footY + s * 0.08);
    ctx.closePath();
    ctx.fill();
  }

  // Torso / armor body
  ctx.fillStyle = armorMain;
  ctx.strokeStyle = armorDark;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cx - bodyW, footY - bodyH * 0.82, bodyW * 2, bodyH * 0.82, 4);
  ctx.fill();
  ctx.stroke();

  // Pauldrons (shoulder pads)
  const padR = s * (isHeavy ? 0.24 : 0.18);
  ctx.fillStyle = armorDark;
  ctx.beginPath();
  ctx.arc(cx - bodyW * 0.92, chestY - s * 0.05, padR, 0, Math.PI * 2);
  ctx.arc(cx + bodyW * 0.92, chestY - s * 0.05, padR, 0, Math.PI * 2);
  ctx.fill();

  // Helmet / head
  const headR = s * (isHero ? 0.28 : 0.24);
  ctx.beginPath();
  ctx.arc(cx, headY, headR, 0, Math.PI * 2);
  ctx.fillStyle = isHero ? gold : armorTrim;
  ctx.fill();
  ctx.strokeStyle = armorDark;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Visor / direction dot on helmet
  ctx.beginPath();
  ctx.arc(cx + fx * headR * 0.45, headY + fy * headR * 0.35, Math.max(1.5, headR * 0.32), 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // Weapon oriented along `facing`
  const wOriginX = cx + (fx >= 0 ? bodyW * 0.65 : -bodyW * 0.65);
  const wOriginY = chestY + s * 0.06;
  ctx.lineCap = 'round';
  if (hasRanged && !isHero) {
    // Rifle / heavy gun barrel
    ctx.strokeStyle = metalDark;
    ctx.lineWidth = Math.max(2.4, s * (isHeavy ? 0.2 : 0.15));
    ctx.beginPath();
    ctx.moveTo(wOriginX, wOriginY);
    ctx.lineTo(wOriginX + fx * s * 0.85, wOriginY + fy * s * 0.85);
    ctx.stroke();
    ctx.strokeStyle = metal;
    ctx.lineWidth = Math.max(1.2, s * 0.08);
    ctx.beginPath();
    ctx.moveTo(wOriginX + fx * s * 0.35, wOriginY + fy * s * 0.35);
    ctx.lineTo(wOriginX + fx * s * 0.9, wOriginY + fy * s * 0.9);
    ctx.stroke();
  } else {
    // Energy sword / melee weapon
    ctx.strokeStyle = isHero ? '#38bdf8' : metal;
    ctx.lineWidth = Math.max(2.2, s * 0.14);
    ctx.beginPath();
    ctx.moveTo(wOriginX, wOriginY);
    ctx.lineTo(wOriginX + fx * s * 0.95, wOriginY + fy * s * 0.95);
    ctx.stroke();
  }

  ctx.restore();
}
