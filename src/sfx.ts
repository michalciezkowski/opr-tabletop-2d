// Zero-dependency procedural Web Audio SFX synthesizer for OPR Tabletop 2D/2.5D.
// Generates rich, distinct combat, movement, transport & objective sound effects with 0 KB external audio assets.

export type WeaponSfxStyle = 'salvo' | 'flamer' | 'beam' | 'blast' | 'melee';
export type MoveSfxProfile = 'fly' | 'tank' | 'walker' | 'bike' | 'cavalry' | 'slow' | 'infantry';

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

// Pre-unlock AudioContext on first user gesture so the very first sound always plays cleanly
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
  const now = ctx.currentTime + 0.01;

  if (style === 'salvo') {
    // Extended (+50%) crisp bolter / rifle / autocannon burst
    const count = Math.max(2, Math.min(6, Math.round(shots)));
    const spacing = count >= 5 ? 0.102 : 0.122;
    for (let i = 0; i < count; i++) {
      const t = now + i * spacing;

      const crack = ctx.createBufferSource();
      crack.buffer = createNoiseBuffer(ctx, 0.15);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600 + (i % 3) * 190, t);
      bp.Q.value = 0.95;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.32, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.145);
      crack.connect(bp).connect(cg).connect(ctx.destination);
      crack.start(t);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(290 + (i % 2) * 28, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.12);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(980, t);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.28, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.125);
      osc.connect(lp).connect(og).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    }
    return;
  }

  if (style === 'flamer') {
    // Extended (+50%) two-layer roaring flame / acid jet (~1.05s)
    const roar = ctx.createBufferSource();
    roar.buffer = createNoiseBuffer(ctx, 1.05);
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'bandpass';
    roarFilter.frequency.setValueAtTime(300, now);
    roarFilter.frequency.linearRampToValueAtTime(820, now + 0.24);
    roarFilter.frequency.exponentialRampToValueAtTime(190, now + 1.02);
    roarFilter.Q.value = 0.65;
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.001, now);
    rg.gain.linearRampToValueAtTime(0.34, now + 0.1);
    rg.gain.setValueAtTime(0.3, now + 0.56);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 1.04);
    roar.connect(roarFilter).connect(rg).connect(ctx.destination);
    roar.start(now);

    const hiss = ctx.createBufferSource();
    hiss.buffer = createNoiseBuffer(ctx, 0.88);
    const hissFilter = ctx.createBiquadFilter();
    hissFilter.type = 'highpass';
    hissFilter.frequency.setValueAtTime(1500, now);
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.001, now);
    hg.gain.linearRampToValueAtTime(0.18, now + 0.08);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.86);
    hiss.connect(hissFilter).connect(hg).connect(ctx.destination);
    hiss.start(now);
    return;
  }

  if (style === 'beam') {
    // Extended (+50%) sci-fi laser / plasma / railgun / psychic bolt zap
    const count = Math.max(1, Math.min(3, Math.round(shots)));
    for (let i = 0; i < count; i++) {
      const t = now + i * 0.17;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1680, t);
      osc.frequency.exponentialRampToValueAtTime(210, t + 0.42);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3600, t);
      filter.frequency.exponentialRampToValueAtTime(520, t + 0.42);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);

      const sub = ctx.createOscillator();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(840, t);
      sub.frequency.exponentialRampToValueAtTime(125, t + 0.36);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.2, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      sub.connect(sg).connect(ctx.destination);
      sub.start(t);
      sub.stop(t + 0.39);
    }
    return;
  }

  if (style === 'blast') {
    // Extended (+50%) heavy cannon / rocket launch + whistle + deep impact detonation (~1.25s)
    const launch = ctx.createOscillator();
    launch.type = 'triangle';
    launch.frequency.setValueAtTime(220, now);
    launch.frequency.exponentialRampToValueAtTime(44, now + 0.25);
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0.32, now);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    launch.connect(lg).connect(ctx.destination);
    launch.start(now);
    launch.stop(now + 0.27);

    const whoosh = ctx.createBufferSource();
    whoosh.buffer = createNoiseBuffer(ctx, 0.42);
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(1020, now);
    wf.frequency.exponentialRampToValueAtTime(300, now + 0.4);
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.2, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.41);
    whoosh.connect(wf).connect(wg).connect(ctx.destination);
    whoosh.start(now);

    const boomT = now + 0.44;
    const subBoom = ctx.createOscillator();
    subBoom.type = 'sine';
    subBoom.frequency.setValueAtTime(120, boomT);
    subBoom.frequency.exponentialRampToValueAtTime(28, boomT + 0.58);
    const sbg = ctx.createGain();
    sbg.gain.setValueAtTime(0.35, boomT);
    sbg.gain.exponentialRampToValueAtTime(0.001, boomT + 0.6);
    subBoom.connect(sbg).connect(ctx.destination);
    subBoom.start(boomT);
    subBoom.stop(boomT + 0.62);

    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.78);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(720, boomT);
    filter.frequency.exponentialRampToValueAtTime(70, boomT + 0.75);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.36, boomT);
    bg.gain.exponentialRampToValueAtTime(0.001, boomT + 0.77);
    noise.connect(filter).connect(bg).connect(ctx.destination);
    noise.start(boomT);
    return;
  }

  // Extended (+50%) melee slash + steel clash (~0.38s)
  for (let i = 0; i < 2; i++) {
    const t = now + i * 0.12;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(i === 0 ? 1520 : 1180, t);
    osc.frequency.exponentialRampToValueAtTime(300, t + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(i === 0 ? 0.2 : 0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.26);

    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 0.18);
    const hf = ctx.createBiquadFilter();
    hf.type = 'highpass';
    hf.frequency.value = 1750;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.16, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    noise.connect(hf).connect(ng).connect(ctx.destination);
    noise.start(t);
  }
}

export function playExplosionSfx(isVehicle: boolean): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  const dur = isVehicle ? 1.05 : 0.52;

  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, dur);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(isVehicle ? 600 : 800, now);
  filter.frequency.exponentialRampToValueAtTime(55, now + dur);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(isVehicle ? 0.36 : 0.24, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start(now);

  if (isVehicle) {
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(100, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.72);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.32, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
    sub.connect(sg).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.76);
  }
}

export function playMoveSfx(profile: MoveSfxProfile): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;

  if (profile === 'fly') {
    // Aerodynamic jet / wing turbine whoosh (~0.98s)
    const air = ctx.createBufferSource();
    air.buffer = createNoiseBuffer(ctx, 0.98);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(300, now);
    bp.frequency.linearRampToValueAtTime(1380, now + 0.42);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.96);
    bp.Q.value = 1.25;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.97);
    air.connect(bp).connect(g).connect(ctx.destination);
    air.start(now);

    const turbine = ctx.createOscillator();
    turbine.type = 'sine';
    turbine.frequency.setValueAtTime(220, now);
    turbine.frequency.linearRampToValueAtTime(520, now + 0.42);
    turbine.frequency.exponentialRampToValueAtTime(240, now + 0.94);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.001, now);
    tg.gain.linearRampToValueAtTime(0.11, now + 0.2);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    turbine.connect(tg).connect(ctx.destination);
    turbine.start(now);
    turbine.stop(now + 0.96);
    return;
  }

  if (profile === 'tank') {
    // Heavy diesel rumble + clanking tracks (~1.08s)
    const eng = ctx.createOscillator();
    eng.type = 'sawtooth';
    eng.frequency.setValueAtTime(52, now);
    eng.frequency.linearRampToValueAtTime(68, now + 0.35);
    eng.frequency.linearRampToValueAtTime(48, now + 1.05);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(210, now);
    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0.001, now);
    eg.gain.linearRampToValueAtTime(0.26, now + 0.14);
    eg.gain.setValueAtTime(0.22, now + 0.72);
    eg.gain.exponentialRampToValueAtTime(0.001, now + 1.07);
    eng.connect(lp).connect(eg).connect(ctx.destination);
    eng.start(now);
    eng.stop(now + 1.08);

    // Metallic track clanks
    for (let i = 0; i < 8; i++) {
      const t = now + i * 0.125;
      const clank = ctx.createBufferSource();
      clank.buffer = createNoiseBuffer(ctx, 0.08);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(580 + (i % 2) * 140, t);
      bp.Q.value = 1.6;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.14, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      clank.connect(bp).connect(cg).connect(ctx.destination);
      clank.start(t);
    }
    return;
  }

  if (profile === 'walker') {
    // 3 heavy hydraulic stomps (THUD... THUD... THUD) (~1.08s)
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.34;
      const stomp = ctx.createOscillator();
      stomp.type = 'sine';
      stomp.frequency.setValueAtTime(102, t);
      stomp.frequency.exponentialRampToValueAtTime(28, t + 0.24);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.34, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      stomp.connect(sg).connect(ctx.destination);
      stomp.start(t);
      stomp.stop(t + 0.27);

      // Hydraulic servo hiss
      const hiss = ctx.createBufferSource();
      hiss.buffer = createNoiseBuffer(ctx, 0.14);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1450, t + 0.06);
      hp.Q.value = 1.8;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.12, t + 0.06);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      hiss.connect(hp).connect(hg).connect(ctx.destination);
      hiss.start(t + 0.06);
    }
    return;
  }

  if (profile === 'bike') {
    // Motorcycle / quad / buggy engine rev (~0.95s)
    const rev = ctx.createOscillator();
    rev.type = 'sawtooth';
    rev.frequency.setValueAtTime(88, now);
    rev.frequency.exponentialRampToValueAtTime(245, now + 0.32);
    rev.frequency.exponentialRampToValueAtTime(125, now + 0.92);
    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(680, now);
    bp.frequency.linearRampToValueAtTime(1400, now + 0.32);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.92);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.001, now);
    rg.gain.linearRampToValueAtTime(0.24, now + 0.1);
    rg.gain.setValueAtTime(0.2, now + 0.52);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.94);
    rev.connect(bp).connect(rg).connect(ctx.destination);
    rev.start(now);
    rev.stop(now + 0.95);
    return;
  }

  if (profile === 'cavalry') {
    // 6-beat rhythmic gallop (ta-da-da, ta-da-da) (~0.95s)
    const beats = [0, 0.11, 0.22, 0.44, 0.55, 0.66];
    for (let i = 0; i < beats.length; i++) {
      const t = now + beats[i];
      const thud = ctx.createOscillator();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(145 + (i % 3) * 20, t);
      thud.frequency.exponentialRampToValueAtTime(52, t + 0.08);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.24, t);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      thud.connect(tg).connect(ctx.destination);
      thud.start(t);
      thud.stop(t + 0.09);

      const dirt = ctx.createBufferSource();
      dirt.buffer = createNoiseBuffer(ctx, 0.07);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(920, t);
      const dg = ctx.createGain();
      dg.gain.setValueAtTime(0.14, t);
      dg.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      dirt.connect(f).connect(dg).connect(ctx.destination);
      dirt.start(t);
    }
    return;
  }

  if (profile === 'slow') {
    // 3 slow, heavy shuffling footsteps (~1.08s)
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.34;
      const step = ctx.createBufferSource();
      step.buffer = createNoiseBuffer(ctx, 0.22);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      step.connect(lp).connect(g).connect(ctx.destination);
      step.start(t);

      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(84, t);
      sub.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.2, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      sub.connect(sg).connect(ctx.destination);
      sub.start(t);
      sub.stop(t + 0.18);
    }
    return;
  }

  // infantry: 5 brisk tactical boots on gravel (~0.84s)
  for (let i = 0; i < 5; i++) {
    const t = now + i * 0.15;
    const step = ctx.createBufferSource();
    step.buffer = createNoiseBuffer(ctx, 0.1);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(720 + (i % 2) * 140, t);
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    step.connect(bp).connect(g).connect(ctx.destination);
    step.start(t);
  }
}

export function playTransportSfx(embarking: boolean): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;

  // Hydraulic ramp hiss (~0.42s)
  const hiss = ctx.createBufferSource();
  hiss.buffer = createNoiseBuffer(ctx, 0.44);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(embarking ? 900 : 1700, now);
  bp.frequency.linearRampToValueAtTime(embarking ? 1850 : 750, now + 0.4);
  bp.Q.value = 1.4;
  const hg = ctx.createGain();
  hg.gain.setValueAtTime(0.001, now);
  hg.gain.linearRampToValueAtTime(0.2, now + 0.06);
  hg.gain.exponentialRampToValueAtTime(0.001, now + 0.43);
  hiss.connect(bp).connect(hg).connect(ctx.destination);
  hiss.start(now);

  // Heavy steel latch clunk at the end
  const clunkT = now + 0.36;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(embarking ? 170 : 130, clunkT);
  osc.frequency.exponentialRampToValueAtTime(48, clunkT + 0.16);
  const og = ctx.createGain();
  og.gain.setValueAtTime(0.28, clunkT);
  og.gain.exponentialRampToValueAtTime(0.001, clunkT + 0.17);
  osc.connect(og).connect(ctx.destination);
  osc.start(clunkT);
  osc.stop(clunkT + 0.18);
}

export function playObjectiveCaptureSfx(byPlayer: boolean): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  const notes = byPlayer ? [523.25, 783.99] : [392.0, 293.66]; // C5->G5 vs G4->D4
  notes.forEach((freq, idx) => {
    const t = now + idx * 0.17;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.2, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.38);
  });
}

export function playDangerSfx(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  const noise = ctx.createBufferSource();
  noise.buffer = createNoiseBuffer(ctx, 0.5);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1400, now);
  bp.frequency.exponentialRampToValueAtTime(320, now + 0.48);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.25, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.49);
  noise.connect(bp).connect(g).connect(ctx.destination);
  noise.start(now);
}
