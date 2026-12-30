// Zero-dependency procedural Web Audio SFX synthesizer for OPR Tabletop 2D/2.5D.
// Generates crisp, distinct tactical sound effects with 0 KB external audio assets.

export type WeaponSfxStyle = 'salvo' | 'flamer' | 'beam' | 'blast' | 'melee';

const SFX_STORAGE_KEY = 'opr_tabletop_sfx_muted_v1';
let audioCtx: AudioContext | null = null;
let sfxMuted = false;

try {
  if (typeof localStorage !== 'undefined') {
    sfxMuted = localStorage.getItem(SFX_STORAGE_KEY) === '1';
  }
} catch {
  sfxMuted = false;
}

export function isSfxMuted(): boolean {
  return sfxMuted;
}

export function toggleSfxMuted(): boolean {
  sfxMuted = !sfxMuted;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SFX_STORAGE_KEY, sfxMuted ? '1' : '0');
    }
  } catch {
    // ignore storage errors
  }
  return sfxMuted;
}

function getAudioCtx(): AudioContext | null {
  if (sfxMuted || typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// Pre-unlock AudioContext on first user gesture so the very first shot always plays cleanly
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (!sfxMuted) getAudioCtx();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

export function playWeaponSfx(style: WeaponSfxStyle, shots = 3): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.008;

  if (style === 'salvo') {
    // Crisp bolter / rifle / autocannon burst: punchy low thump + sharp muzzle crack
    const count = Math.max(1, Math.min(6, Math.round(shots)));
    const spacing = count >= 5 ? 0.068 : 0.082;
    for (let i = 0; i < count; i++) {
      const t = now + i * spacing;

      // Sharp high-mid muzzle crack
      const crack = ctx.createBufferSource();
      crack.buffer = createNoiseBuffer(ctx, 0.095);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650 + (i % 3) * 180, t);
      bp.Q.value = 1.05;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.26, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      crack.connect(bp).connect(cg).connect(ctx.destination);
      crack.start(t);

      // Punchy mechanical kick / barrel thump
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280 + (i % 2) * 25, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.075);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(920, t);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.22, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.connect(lp).connect(og).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.085);
    }
    return;
  }

  if (style === 'flamer') {
    // Two-layer roaring flame jet: deep combustion roar + bright ignition hiss
    const roar = ctx.createBufferSource();
    roar.buffer = createNoiseBuffer(ctx, 0.68);
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'bandpass';
    roarFilter.frequency.setValueAtTime(320, now);
    roarFilter.frequency.linearRampToValueAtTime(760, now + 0.16);
    roarFilter.frequency.exponentialRampToValueAtTime(210, now + 0.65);
    roarFilter.Q.value = 0.7;
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.001, now);
    rg.gain.linearRampToValueAtTime(0.28, now + 0.07);
    rg.gain.setValueAtTime(0.24, now + 0.34);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.67);
    roar.connect(roarFilter).connect(rg).connect(ctx.destination);
    roar.start(now);

    const hiss = ctx.createBufferSource();
    hiss.buffer = createNoiseBuffer(ctx, 0.56);
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'highpass';
    hissFilter.frequency.setValueAtTime(1600, now);
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.001, now);
    hg.gain.linearRampToValueAtTime(0.14, now + 0.05);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    hiss.connect(hissFilter).connect(hg).connect(ctx.destination);
    hiss.start(now);
    return;
  }

  if (style === 'beam') {
    // Distinct sci-fi laser / plasma / railgun / psychic bolt zap
    const count = Math.max(1, Math.min(3, Math.round(shots)));
    for (let i = 0; i < count; i++) {
      const t = now + i * 0.12;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1620, t);
      osc.frequency.exponentialRampToValueAtTime(230, t + 0.26);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3400, t);
      filter.frequency.exponentialRampToValueAtTime(600, t + 0.26);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.21, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.29);

      // Harmonic core for extra presence
      const sub = ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(810, t);
      sub.frequency.exponentialRampToValueAtTime(135, t + 0.22);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.15, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
      sub.connect(sg).connect(ctx.destination);
      sub.start(t);
      sub.stop(t + 0.24);
    }
    return;
  }

  if (style === 'blast') {
    // Heavy cannon / rocket launch thump + brief whistle + deep impact detonation
    const launch = ctx.createOscillator();
    launch.type = 'triangle';
    launch.frequency.setValueAtTime(210, now);
    launch.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0.26, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    launch.connect(lg).connect(ctx.destination);
    launch.start(now);
    launch.stop(now + 0.18);

    // Launch propellant whoosh
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = createNoiseBuffer(ctx, 0.26);
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(950, now);
    wf.frequency.exponentialRampToValueAtTime(340, now + 0.24);
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.16, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    whoosh.connect(wf).connect(wg).connect(ctx.destination);
    whoosh.start(now);

    // Delayed boom on impact
    const boomT = now + 0.34;
    const subBoom = ctx.createOscillator();
    subBoom.type = 'sine';
    subBoom.frequency.setValueAtTime(115, boomT);
    subBoom.frequency.exponentialRampToValueAtTime(32, boomT + 0.38);
    const sbg = ctx.createGain();
    sbg.gain.setValueAtTime(0.28, boomT);
    sbg.gain.exponentialRampToValueAtTime(0.001, boomT + 0.4);
    subBoom.connect(sbg).connect(ctx.destination);
    subBoom.start(boomT);
    subBoom.stop(boomT + 0.42);

    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.52);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, boomT);
    filter.frequency.exponentialRampToValueAtTime(80, boomT + 0.5);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.3, boomT);
    bg.gain.exponentialRampToValueAtTime(0.001, boomT + 0.51);
    noise.connect(filter).connect(bg).connect(ctx.destination);
    noise.start(boomT);
    return;
  }

  // melee slash clang
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1450, now);
  osc.frequency.exponentialRampToValueAtTime(340, now + 0.18);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.14, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
  osc.connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.2);

  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, 0.12);
  const hf = ctx.createBiquadFilter();
  hf.type = 'highpass';
  hf.frequency.value = 1800;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.12, now);
  ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  noise.connect(hf).connect(ng).connect(ctx.destination);
  noise.start(now);
}

export function playExplosionSfx(isVehicle: boolean): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.008;
  const dur = isVehicle ? 0.7 : 0.34;

  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, dur);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(isVehicle ? 560 : 760, now);
  filter.frequency.exponentialRampToValueAtTime(60, now + dur);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(isVehicle ? 0.3 : 0.18, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start(now);
}
