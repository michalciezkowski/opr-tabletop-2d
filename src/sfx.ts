// Zero-dependency procedural Web Audio SFX synthesizer for OPR Tabletop 2D/2.5D.
// Generates crisp, subtle tactical sound effects with 0 KB external audio assets.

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
  const now = ctx.currentTime;

  if (style === 'salvo') {
    const count = Math.max(1, Math.min(5, shots));
    for (let i = 0; i < count; i++) {
      const t = now + i * 0.065;
      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuffer(ctx, 0.07);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100 + i * 90, t);
      filter.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(t);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.055);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.09, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(og).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.06);
    }
    return;
  }

  if (style === 'flamer') {
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.52);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(980, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.5);
    filter.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
    return;
  }

  if (style === 'beam') {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.28);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);
    return;
  }

  if (style === 'blast') {
    // Launch thump
    const launch = ctx.createOscillator();
    launch.type = 'sine';
    launch.frequency.setValueAtTime(160, now);
    launch.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0.12, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    launch.connect(lg).connect(ctx.destination);
    launch.start(now);
    launch.stop(now + 0.16);

    // Delayed boom on impact
    const boomT = now + 0.36;
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.45);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(360, boomT);
    filter.frequency.exponentialRampToValueAtTime(70, boomT + 0.42);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.18, boomT);
    bg.gain.exponentialRampToValueAtTime(0.001, boomT + 0.44);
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
  g.gain.setValueAtTime(0.09, now);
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
  ng.gain.setValueAtTime(0.08, now);
  ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  noise.connect(hf).connect(ng).connect(ctx.destination);
  noise.start(now);
}

export function playExplosionSfx(isVehicle: boolean): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const dur = isVehicle ? 0.65 : 0.28;

  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, dur);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(isVehicle ? 440 : 620, now);
  filter.frequency.exponentialRampToValueAtTime(55, now + dur);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(isVehicle ? 0.22 : 0.11, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start(now);
}
