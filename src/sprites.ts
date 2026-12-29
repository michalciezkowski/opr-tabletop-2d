import type { ModelToken, TabletopUnit } from './types.ts';

export function getDefaultFacing(unit: TabletopUnit): number {
  return unit.side === 'player' ? -Math.PI / 2 : Math.PI / 2;
}

/**
 * Draws a clean, unobtrusive directional facing chevron on the rim of a 2.5D model base.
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
