import { getAtlasImage } from './atlas.ts';
import type { TerrainTheme } from './types.ts';

const proceduralCache = new Map<string, CanvasPattern | null>();
const paintedMatCache = new Map<string, CanvasPattern | null>();
const materialPatternCache = new Map<string, CanvasPattern | null>();

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Returns a cached CanvasPattern for any tileable atlas material (e.g. roof_hulk, roof_concrete).
 */
export function getMaterialPattern(
  ctx: CanvasRenderingContext2D,
  atlasKey: string,
  onLoad?: () => void,
  scale = 0.5,
): CanvasPattern | null {
  const cacheKey = `${atlasKey}@${scale}`;
  if (materialPatternCache.has(cacheKey)) {
    return materialPatternCache.get(cacheKey) ?? null;
  }
  if (typeof document === 'undefined') return null;

  const img = getAtlasImage(atlasKey, onLoad);
  if (!img) return null;

  const size = Math.max(48, Math.round(img.naturalWidth * scale));
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  tctx.drawImage(img, 0, 0, size, size);

  const pattern = ctx.createPattern(tile, 'repeat');
  materialPatternCache.set(cacheKey, pattern);
  return pattern;
}

/**
 * Returns a painted grimdark battlemat pattern for each of the 6 thematic tabletops,
 * darkened slightly so miniatures, HP bars, and LOS lines retain crisp contrast.
 * Falls back to a lightweight procedural pattern while the atlas image finishes decoding.
 */
export function getTableSurfacePattern(
  ctx: CanvasRenderingContext2D,
  theme: TerrainTheme = 'balanced',
  onLoad?: () => void,
): CanvasPattern | string {
  const key = theme || 'balanced';
  if (typeof document === 'undefined') return '#131c2b';

  // 1) Painted battlemat from sprite atlas (preferred)
  if (paintedMatCache.has(key)) {
    return paintedMatCache.get(key) ?? '#131c2b';
  }
  const matImg = getAtlasImage(`mat_${key}`, onLoad);
  if (matImg) {
    const tile = document.createElement('canvas');
    tile.width = 224;
    tile.height = 224;
    const tctx = tile.getContext('2d');
    if (tctx) {
      tctx.drawImage(matImg, 0, 0, 224, 224);
      // Subtle dark glaze so unit bases, range rings & LOS overlays stay super readable
      tctx.fillStyle = 'rgba(6, 10, 18, 0.34)';
      tctx.fillRect(0, 0, 224, 224);
      const pattern = ctx.createPattern(tile, 'repeat');
      paintedMatCache.set(key, pattern);
      if (pattern) return pattern;
    }
  }

  // 2) Instant procedural fallback before image decode finishes
  if (proceduralCache.has(key)) {
    return proceduralCache.get(key) ?? '#131c2b';
  }

  const tile = document.createElement('canvas');
  tile.width = 128;
  tile.height = 128;
  const tctx = tile.getContext('2d');
  if (!tctx) return '#131c2b';

  const rng = seededRand(key.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 17));

  if (key === 'verdun') {
    tctx.fillStyle = '#1f1a15';
    tctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 120; i++) {
      tctx.fillStyle = rng() > 0.5 ? 'rgba(66, 51, 36, 0.35)' : 'rgba(15, 11, 8, 0.35)';
      tctx.fillRect(rng() * 128, rng() * 128, 2 + rng() * 5, 2 + rng() * 4);
    }
  } else if (key === 'space_hulk') {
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
  } else if (key === 'jungle') {
    tctx.fillStyle = '#122118';
    tctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 120; i++) {
      tctx.fillStyle = rng() > 0.5 ? 'rgba(34, 84, 52, 0.35)' : 'rgba(26, 46, 25, 0.38)';
      tctx.beginPath();
      tctx.arc(rng() * 128, rng() * 128, 1.5 + rng() * 3.5, 0, Math.PI * 2);
      tctx.fill();
    }
  } else if (key === 'military_base') {
    tctx.fillStyle = '#18202c';
    tctx.fillRect(0, 0, 128, 128);
    tctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
    tctx.strokeRect(0.5, 0.5, 63, 63);
    tctx.strokeRect(64.5, 64.5, 63, 63);
  } else if (key === 'city') {
    tctx.fillStyle = '#171b24';
    tctx.fillRect(0, 0, 128, 128);
  } else {
    tctx.fillStyle = '#131c2b';
    tctx.fillRect(0, 0, 128, 128);
  }

  const pattern = ctx.createPattern(tile, 'repeat');
  proceduralCache.set(key, pattern);
  return pattern ?? '#131c2b';
}
