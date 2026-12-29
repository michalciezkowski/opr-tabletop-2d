import type { TerrainTheme } from './types.ts';

const patternCache = new Map<string, CanvasPattern | null>();

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates and caches a lightweight procedural 128x128 tile pattern
 * tailored to each of the 6 thematic tabletops.
 */
export function getTableSurfacePattern(
  ctx: CanvasRenderingContext2D,
  theme: TerrainTheme = 'balanced',
): CanvasPattern | string {
  const key = theme || 'balanced';
  if (patternCache.has(key)) {
    return patternCache.get(key) ?? '#131c2b';
  }
  if (typeof document === 'undefined') return '#131c2b';

  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  if (!tctx) return '#131c2b';

  const rng = seededRand(key.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 17));

  if (key === 'verdun') {
    // Muddy trench earth with subtle dark puddles & grit
    tctx.fillStyle = '#1f1a15';
    tctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 180; i++) {
      tctx.fillStyle = rng() > 0.5 ? 'rgba(66, 51, 36, 0.35)' : 'rgba(15, 11, 8, 0.35)';
      tctx.fillRect(rng() * 128, rng() * 128, 2 + rng() * 5, 2 + rng() * 4);
    }
    for (let i = 0; i < 5; i++) {
      tctx.beginPath();
      tctx.ellipse(rng() * 128, rng() * 128, 8 + rng() * 12, 4 + rng() * 6, rng() * Math.PI, 0, Math.PI * 2);
      tctx.fillStyle = 'rgba(30, 41, 59, 0.28)';
      tctx.fill();
    }
  } else if (key === 'space_hulk') {
    // Dark steel deck plating with industrial grating & rivets
    tctx.fillStyle = '#0f1722';
    tctx.fillRect(0, 0, 128, 128);
    tctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    tctx.lineWidth = 1;
    for (let p = 0; p <= 128; p += 32) {
      tctx.beginPath();
      tctx.moveTo(p, 0);
      tctx.lineTo(p, 128);
      tctx.moveTo(0, p);
      tctx.lineTo(128, p);
      tctx.stroke();
    }
    tctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
    for (let d = -128; d < 256; d += 12) {
      tctx.beginPath();
      tctx.moveTo(d, 0);
      tctx.lineTo(d + 128, 128);
      tctx.stroke();
    }
    tctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    for (let x = 4; x < 128; x += 32) {
      for (let y = 4; y < 128; y += 32) {
        tctx.fillRect(x, y, 2, 2);
        tctx.fillRect(x + 22, y + 22, 2, 2);
      }
    }
  } else if (key === 'jungle') {
    // Rich mossy jungle floor
    tctx.fillStyle = '#122118';
    tctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 200; i++) {
      tctx.fillStyle =
        rng() > 0.65
          ? 'rgba(34, 84, 52, 0.35)'
          : rng() > 0.3
            ? 'rgba(26, 46, 25, 0.38)'
            : 'rgba(63, 48, 30, 0.28)';
      tctx.beginPath();
      tctx.arc(rng() * 128, rng() * 128, 1.5 + rng() * 3.5, 0, Math.PI * 2);
      tctx.fill();
    }
  } else if (key === 'military_base') {
    // Concrete airfield slabs with expansion joints
    tctx.fillStyle = '#18202c';
    tctx.fillRect(0, 0, 128, 128);
    tctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
    tctx.lineWidth = 1;
    tctx.strokeRect(0.5, 0.5, 63, 63);
    tctx.strokeRect(64.5, 64.5, 63, 63);
    tctx.strokeRect(64.5, 0.5, 63, 63);
    tctx.strokeRect(0.5, 64.5, 63, 63);
    for (let i = 0; i < 120; i++) {
      tctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      tctx.fillRect(rng() * 128, rng() * 128, 2, 2);
    }
  } else if (key === 'city') {
    // Dark urban asphalt with subtle aggregate & rubble dust
    tctx.fillStyle = '#171b24';
    tctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 240; i++) {
      tctx.fillStyle = rng() > 0.5 ? 'rgba(148, 163, 184, 0.07)' : 'rgba(2, 6, 23, 0.25)';
      tctx.fillRect(rng() * 128, rng() * 128, 1.5 + rng() * 2, 1.5 + rng() * 2);
    }
  } else {
    // Balanced: dark slate tactical battlemat with subtle dust grain
    tctx.fillStyle = '#131c2b';
    tctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 180; i++) {
      tctx.fillStyle = rng() > 0.5 ? 'rgba(148, 163, 184, 0.05)' : 'rgba(2, 6, 23, 0.18)';
      tctx.fillRect(rng() * 128, rng() * 128, 2 + rng() * 3, 2 + rng() * 3);
    }
  }

  const pattern = ctx.createPattern(tile, 'repeat');
  patternCache.set(key, pattern);
  return pattern ?? '#131c2b';
}
