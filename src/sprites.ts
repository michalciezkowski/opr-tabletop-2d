import { getAtlasImage } from './atlas.ts';
import { unitHasRule } from './parser.ts';
import type { ModelToken, TabletopUnit } from './types.ts';

export type MiniatureSpriteKey =
  | 'infantry_ranged'
  | 'infantry_melee'
  | 'heavy_infantry'
  | 'hero'
  | 'flying'
  | 'biker'
  | 'walker'
  | 'tank';

export function getDefaultFacing(unit: TabletopUnit): number {
  return unit.side === 'player' ? -Math.PI / 2 : Math.PI / 2;
}

/**
 * Automatically maps any ArmyForge unit/model to one of the 8 grimdark 2.5D standee sprites.
 */
export function classifyMiniatureSpriteKey(
  unit: TabletopUnit,
  model: ModelToken,
): MiniatureSpriteKey {
  const n = unit.name.toLowerCase();
  if (
    unit.transportCapacity !== null ||
    /\b(tank|apc|truck|vehicle|battlewagon|land raider|rhino|chimera|gunship|barge)\b/i.test(n) ||
    (model.maxWounds >= 9 &&
      !unitHasRule(unit, /\bHero\b/i) &&
      !/\b(walker|mech|titan|suit)\b/i.test(n))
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
  const hasRanged = unit.weapons.some((w) => w.range > 12 || (w.range > 0 && w.attacks >= 2));
  const hasOnlyShortOrMelee =
    !hasRanged &&
    unit.weapons.some((w) => w.range === 0 && (w.attacks >= 2 || /sword|axe|claw|blade|chainsword/i.test(w.name)));
  return hasOnlyShortOrMelee ? 'infantry_melee' : 'infantry_ranged';
}

/**
 * Draws a subtle directional facing chevron on the rim of a 2.5D model base.
 */
export function drawFacingChevron25d(
  ctx: CanvasRenderingContext2D,
  unit: TabletopUnit,
  model: ModelToken,
  cx: number,
  topY: number,
  rx: number,
  ry: number,
): void {
  const facing = model.facing ?? getDefaultFacing(unit);
  const fx = Math.cos(facing);
  const fy = Math.sin(facing);
  const tipX = cx + fx * (rx + Math.max(4, rx * 0.28));
  const tipY = topY + fy * (ry + Math.max(3, ry * 0.28));
  const spread = 0.34;
  const b1x = cx + Math.cos(facing - spread) * (rx * 0.94);
  const b1y = topY + Math.sin(facing - spread) * (ry * 0.94);
  const b2x = cx + Math.cos(facing + spread) * (rx * 0.94);
  const b2y = topY + Math.sin(facing + spread) * (ry * 0.94);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(b1x, b1y);
  ctx.lineTo(b2x, b2y);
  ctx.closePath();
  ctx.fillStyle = unit.side === 'player' ? '#7dd3fc' : '#fca5a5';
  ctx.fill();
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the painted 2.5D acrylic standee miniature standing on top of its faction base,
 * flipping horizontally according to `model.facing` and hovering when `Flying`.
 */
export function drawStandeeMiniature25d(
  ctx: CanvasRenderingContext2D,
  unit: TabletopUnit,
  model: ModelToken,
  cx: number,
  topY: number,
  rx: number,
  ry: number,
  onLoad?: () => void,
): boolean {
  const key = classifyMiniatureSpriteKey(unit, model);
  const img = getAtlasImage(key, onLoad);
  if (!img) return false;

  const facing = model.facing ?? getDefaultFacing(unit);
  const flipLeft = Math.cos(facing) < -0.15;
  const isFlying = key === 'flying';
  const isVehicle = key === 'tank' || key === 'biker';
  const isBig = key === 'walker' || key === 'tank';

  // Scale standee height cleanly relative to base radius
  const heightMult = isBig ? 2.55 : key === 'hero' ? 2.7 : isVehicle ? 2.25 : 2.45;
  const drawH = Math.max(22, rx * heightMult);
  const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const drawW = drawH * aspect;

  // Hover lift for Flying units with shadow on base
  const liftY = isFlying ? rx * 0.55 : 0;
  const footY = topY + ry * 0.3 - liftY;

  ctx.save();
  if (isFlying) {
    ctx.beginPath();
    ctx.ellipse(cx, topY, rx * 0.52, ry * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.fill();
  }

  if (unit.activity === 'activated') {
    ctx.globalAlpha = 0.72;
  }

  ctx.translate(cx, footY);
  if (flipLeft) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, -drawW / 2, -drawH, drawW, drawH);
  ctx.restore();
  return true;
}
