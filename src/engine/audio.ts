import type { CharacterId, HitWeight } from '../types';

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const MASTER_GAIN = 0.34;
const NOISE_DURATION_SEC = 0.5;
const MIN_GAIN = 0.0001;

/**
 * Pure Web Audio API procedural neon-action SFX synthesizer.
 * Zero external audio assets; lazily unlocked on first user gesture.
 */
export class NeonAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private disposed = false;

  unlock(): void {
    if (this.disposed) {
      return;
    }

    try {
      if (this.ctx === null) {
        const AudioCtx =
          window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
        if (!AudioCtx) {
          return;
        }

        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-12, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, ctx.currentTime);
        compressor.release.setValueAtTime(0.12, ctx.currentTime);

        const master = ctx.createGain();
        master.gain.setValueAtTime(MASTER_GAIN, ctx.currentTime);

        compressor.connect(master);
        master.connect(ctx.destination);

        this.ctx = ctx;
        this.compressor = compressor;
        this.noiseBuffer = this.createNoiseBuffer(ctx);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // Safe no-op if Web Audio API is blocked or unavailable
    }
  }

  playDash(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // High-tech air-zip filtered noise sweep
    this.triggerNoiseSweep(ctx, t, 0.12, 'bandpass', 900, 3400, 2.2, 0.36, 0.008);
    // Subtle kinetic synth zip
    this.triggerTone(ctx, t, 0.09, 'triangle', 260, 620, 0.16, 0.005);
  }

  playSlashSwing(comboStep: number, isCounter: boolean): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;

    if (isCounter) {
      this.triggerNoiseSweep(ctx, t, 0.12, 'bandpass', 4000, 1250, 2.0, 0.34, 0.005);
      this.triggerTone(ctx, t, 0.15, 'sine', 1046.5, 1174.7, 0.18, 0.004);
      this.triggerTone(ctx, t + 0.012, 0.14, 'triangle', 1568, 1568, 0.12, 0.004);
      return;
    }

    if (comboStep >= 4) {
      // Deep finisher surge
      this.triggerNoiseSweep(ctx, t, 0.17, 'bandpass', 1900, 420, 1.3, 0.42, 0.01);
      this.triggerTone(ctx, t, 0.16, 'triangle', 320, 95, 0.24, 0.008);
      this.triggerTone(ctx, t, 0.12, 'sine', 1350, 640, 0.11, 0.006);
    } else if (comboStep === 3) {
      // Fuller mid-whoosh
      this.triggerNoiseSweep(ctx, t, 0.125, 'bandpass', 2400, 650, 1.6, 0.36, 0.006);
      this.triggerTone(ctx, t, 0.11, 'triangle', 420, 145, 0.19, 0.005);
    } else {
      // Crisp, agile 1-2 slash whoosh
      const startFreq = comboStep === 2 ? 3100 : 2650;
      const endFreq = comboStep === 2 ? 980 : 840;
      const toneStart = comboStep === 2 ? 600 : 520;
      this.triggerNoiseSweep(ctx, t, 0.095, 'bandpass', startFreq, endFreq, 1.9, 0.3, 0.005);
      this.triggerTone(ctx, t, 0.08, 'triangle', toneStart, 195, 0.13, 0.004);
    }
  }

  playHit(weight: HitWeight): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;

    // Universal tight sub-bass pitch-drop thump (110Hz -> 42Hz) scaled cleanly by weight
    const subDur =
      weight === 1
        ? 0.085
        : weight === 2
          ? 0.13
          : weight === 3
            ? 0.24
            : weight === 4
              ? 0.19
              : 0.34;
    const subGain =
      weight === 1
        ? 0.36
        : weight === 2
          ? 0.56
          : weight === 3
            ? 0.82
            : weight === 4
              ? 0.72
              : 0.9;
    const subEndFreq = weight === 5 ? 34 : 42;
    this.triggerTone(ctx, t, subDur, 'sine', 110, subEndFreq, subGain, 0.002);

    switch (weight) {
      case 1: {
        // 1-2 hit: razor-sharp metallic neon snap + crisp slice ("snick-tsh!")
        this.triggerTone(ctx, t, 0.022, 'triangle', 2600, 420, 0.34, 0.0015);
        this.triggerTone(ctx, t, 0.036, 'sine', 3400, 1950, 0.18, 0.0015);
        this.triggerNoiseSweep(ctx, t, 0.065, 'bandpass', 4800, 2100, 2.6, 0.48, 0.0015);
        this.triggerTone(ctx, t, 0.052, 'triangle', 1260, 280, 0.32, 0.002);
        break;
      }
      case 2: {
        // 3 hit: heavier mid-chest punch + sharper metallic slice
        this.triggerTone(ctx, t, 0.11, 'sine', 220, 65, 0.52, 0.002);
        this.triggerFilteredTone(ctx, t, 0.11, 'sawtooth', 230, 72, 'lowpass', 880, 1.3, 0.34, 0.002);
        this.triggerTone(ctx, t, 0.026, 'triangle', 2800, 460, 0.36, 0.0015);
        this.triggerNoiseSweep(ctx, t, 0.105, 'bandpass', 3800, 1300, 1.9, 0.52, 0.002);
        this.triggerTone(ctx, t, 0.085, 'triangle', 1520, 520, 0.3, 0.002);
        break;
      }
      case 3: {
        // 4 hit Finisher: heavy low-mid slam + resonant neon metallic crash
        this.triggerTone(ctx, t, 0.2, 'sine', 175, 48, 0.62, 0.002);
        this.triggerFilteredTone(ctx, t, 0.2, 'sawtooth', 240, 52, 'lowpass', 1100, 1.5, 0.44, 0.002);
        this.triggerTone(ctx, t, 0.032, 'triangle', 3000, 360, 0.4, 0.0015);
        this.triggerNoiseSweep(ctx, t, 0.22, 'bandpass', 3200, 760, 1.1, 0.58, 0.002);
        // Resonant metallic crash partials
        this.triggerFilteredTone(ctx, t, 0.26, 'sawtooth', 960, 720, 'bandpass', 1900, 4.2, 0.28, 0.002);
        this.triggerFilteredTone(ctx, t, 0.24, 'triangle', 1440, 1140, 'highpass', 1000, 1.0, 0.26, 0.002);
        break;
      }
      case 4: {
        // Dodge Counter: electric high-clarity chime + heavy tactile impact
        this.triggerTone(ctx, t, 0.17, 'sine', 195, 54, 0.56, 0.002);
        this.triggerFilteredTone(ctx, t, 0.16, 'sawtooth', 260, 60, 'lowpass', 1200, 1.4, 0.38, 0.002);
        this.triggerTone(ctx, t, 0.028, 'triangle', 3200, 520, 0.36, 0.0015);
        this.triggerNoiseSweep(ctx, t, 0.125, 'bandpass', 5000, 1650, 2.0, 0.48, 0.002);
        // Electric high-clarity chime triad
        this.triggerTone(ctx, t, 0.28, 'sine', 1318.5, 1318.5, 0.28, 0.0025);
        this.triggerTone(ctx, t + 0.01, 0.26, 'triangle', 1975.5, 1975.5, 0.21, 0.0025);
        this.triggerTone(ctx, t + 0.02, 0.24, 'sine', 2637.0, 2637.0, 0.17, 0.0025);
        break;
      }
      case 5: {
        // Kill blow: seismic overload bass crack + metallic shatter + rising glitch zap
        this.triggerTone(ctx, t, 0.28, 'sine', 160, 36, 0.68, 0.002);
        this.triggerFilteredTone(ctx, t, 0.22, 'sawtooth', 300, 48, 'lowpass', 1600, 1.5, 0.5, 0.002);
        this.triggerTone(ctx, t, 0.036, 'triangle', 3400, 320, 0.44, 0.0015);
        this.triggerNoiseSweep(ctx, t, 0.2, 'bandpass', 3600, 540, 1.0, 0.62, 0.002);
        this.triggerFilteredTone(ctx, t, 0.26, 'triangle', 1680, 1260, 'highpass', 1100, 1.0, 0.24, 0.002);
        // Rising stepped neon glitch zap
        this.triggerGlitchZap(ctx, t + 0.022);
        break;
      }
    }
  }

  playTelegraphFlash(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Unmistakable high-clarity neon warning ping with sharp lead-in
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, t);
    osc.frequency.exponentialRampToValueAtTime(1760, t + 0.024);

    gain.gain.setValueAtTime(MIN_GAIN, t);
    gain.gain.linearRampToValueAtTime(0.32, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, t + 0.165);

    osc.connect(gain);
    gain.connect(this.compressor!);
    osc.start(t);
    osc.stop(t + 0.175);

    // Crisp upper harmonic sheen
    this.triggerTone(ctx, t + 0.01, 0.13, 'triangle', 2637, 2637, 0.14, 0.003);
  }

  playPerfectDodge(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Deep time-slow bass drop ("bwooom—")
    this.triggerTone(ctx, t, 0.58, 'sine', 135, 36, 0.72, 0.015);
    this.triggerFilteredTone(ctx, t, 0.46, 'sawtooth', 270, 72, 'lowpass', 820, 1.8, 0.22, 0.015);

    // Crisp crystalline shimmer cascade
    this.triggerTone(ctx, t, 0.38, 'sine', 1568.0, 1568.0, 0.15, 0.006);
    this.triggerTone(ctx, t + 0.022, 0.4, 'sine', 2093.0, 2093.0, 0.14, 0.006);
    this.triggerTone(ctx, t + 0.048, 0.42, 'sine', 3136.0, 3136.0, 0.11, 0.006);
    this.triggerNoiseSweep(ctx, t, 0.16, 'highpass', 5400, 3200, 1.0, 0.16, 0.008);
  }

  playEnemyDying(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const freqs = [740, 1180, 520, 1480, 390, 1860];
    let offset = 0;

    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      const dur = 0.036;
      const type: OscillatorType = i % 2 === 0 ? 'square' : 'sawtooth';
      this.triggerFilteredTone(ctx, t + offset, dur, type, f, f * 0.88, 'bandpass', f * 1.3, 3.0, 0.2, 0.002);
      if (i % 2 === 0) {
        this.triggerNoiseSweep(ctx, t + offset, 0.02, 'highpass', 3000, 2400, 1.0, 0.16, 0.002);
      }
      offset += 0.052 - i * 0.004;
    }
  }

  playEnemyBurst(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Shatter pop core + air burst
    this.triggerTone(ctx, t, 0.13, 'sine', 240, 55, 0.54, 0.002);
    this.triggerNoiseSweep(ctx, t, 0.15, 'highpass', 2600, 1600, 1.0, 0.4, 0.003);

    // Crystalline data-shard tinkles
    const shardFreqs = [2217, 3136, 2793, 3729, 4435];
    for (let i = 0; i < shardFreqs.length; i++) {
      const delay = i * 0.022;
      const f = shardFreqs[i];
      this.triggerTone(ctx, t + delay, 0.15, 'sine', f, f * 1.03, 0.13, 0.003);
    }
  }

  playPlayerHit(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Dull low impact thud
    this.triggerFilteredTone(ctx, t, 0.17, 'triangle', 132, 44, 'lowpass', 320, 1.0, 0.55, 0.003);
    this.triggerNoiseSweep(ctx, t, 0.095, 'lowpass', 460, 160, 1.0, 0.36, 0.003);
  }

  playSkillLaunch(enhanced: boolean): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    if (enhanced) {
      // Supercharged upward electric surge + ascending neon harmonic chime
      this.triggerNoiseSweep(ctx, t, 0.24, 'bandpass', 620, 4200, 1.9, 0.44, 0.008);
      this.triggerFilteredTone(ctx, t, 0.22, 'sawtooth', 210, 1080, 'bandpass', 1400, 1.8, 0.28, 0.006);
      this.triggerTone(ctx, t, 0.19, 'triangle', 260, 1180, 0.24, 0.005);
      // Shimmering ascending chime triad
      this.triggerTone(ctx, t, 0.26, 'sine', 1046.5, 1046.5, 0.18, 0.004);
      this.triggerTone(ctx, t + 0.022, 0.28, 'sine', 1568.0, 1568.0, 0.16, 0.004);
      this.triggerTone(ctx, t + 0.044, 0.3, 'triangle', 2093.0, 2093.0, 0.14, 0.004);
    } else {
      // Crisp rising upward electric slash sweep
      this.triggerNoiseSweep(ctx, t, 0.18, 'bandpass', 720, 3200, 2.0, 0.36, 0.006);
      this.triggerTone(ctx, t, 0.17, 'triangle', 240, 920, 0.24, 0.005);
      this.triggerTone(ctx, t + 0.015, 0.12, 'sine', 1100, 1760, 0.14, 0.004);
    }
  }

  playShockwave(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Heavy deep neon ground-slam sub boom
    this.triggerTone(ctx, t, 0.42, 'sine', 165, 32, 0.84, 0.003);
    // Resonant low-mid impact punch
    this.triggerFilteredTone(ctx, t, 0.26, 'sawtooth', 260, 48, 'lowpass', 1200, 1.5, 0.36, 0.003);
    // Expanding shockwave air burst
    this.triggerNoiseSweep(ctx, t, 0.3, 'bandpass', 2400, 280, 1.1, 0.5, 0.003);
    // Crystalline neon ring overtones
    this.triggerTone(ctx, t + 0.008, 0.44, 'sine', 1318.5, 1280, 0.18, 0.005);
    this.triggerTone(ctx, t + 0.018, 0.4, 'triangle', 1975.5, 1920, 0.13, 0.005);
    this.triggerTone(ctx, t + 0.03, 0.36, 'sine', 2637.0, 2560, 0.1, 0.005);
  }

  playSwap(charId: CharacterId): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    if (charId === 0) {
      // BLUE: crisp high-tech zip + bright crystalline cyan dual-ping
      this.triggerNoiseSweep(ctx, t, 0.11, 'bandpass', 1200, 4200, 2.2, 0.34, 0.004);
      this.triggerTone(ctx, t, 0.16, 'sine', 1174.7, 1174.7, 0.2, 0.003);
      this.triggerTone(ctx, t + 0.025, 0.18, 'triangle', 1760.0, 1760.0, 0.16, 0.003);
    } else if (charId === 1) {
      // PURPLE: bold tag-in zip + deep resonant chime + chest thump
      this.triggerNoiseSweep(ctx, t, 0.13, 'bandpass', 720, 2500, 1.8, 0.36, 0.005);
      this.triggerTone(ctx, t, 0.095, 'sine', 142, 62, 0.34, 0.002);
      this.triggerTone(ctx, t, 0.22, 'triangle', 440.0, 440.0, 0.22, 0.003);
      this.triggerTone(ctx, t + 0.02, 0.22, 'sine', 659.25, 659.25, 0.18, 0.003);
      this.triggerTone(ctx, t + 0.04, 0.2, 'sine', 880.0, 880.0, 0.14, 0.003);
    } else {
      // RED: sharp dual-pistol metallic slide-rack + crisp crimson neon chime
      this.triggerNoiseSweep(ctx, t, 0.028, 'bandpass', 3800, 2200, 2.6, 0.34, 0.0015);
      this.triggerTone(ctx, t, 0.022, 'triangle', 2400, 900, 0.24, 0.0015);
      this.triggerNoiseSweep(ctx, t + 0.048, 0.032, 'bandpass', 4600, 2600, 2.8, 0.38, 0.0015);
      this.triggerTone(ctx, t + 0.048, 0.026, 'triangle', 3200, 1400, 0.24, 0.0015);
      this.triggerTone(ctx, t + 0.05, 0.17, 'sine', 1975.5, 1975.5, 0.16, 0.003);
      this.triggerTone(ctx, t + 0.062, 0.15, 'triangle', 2960.0, 2960.0, 0.11, 0.003);
    }
  }

  playGunshot(isHeavy: boolean, isCounter: boolean): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    if (isHeavy) {
      // Heavy neon railgun-cannon discharge boom + sharp metallic ring
      this.triggerTone(ctx, t, 0.36, 'sine', 155, 34, 0.86, 0.002);
      this.triggerFilteredTone(ctx, t, 0.22, 'sawtooth', 520, 72, 'lowpass', 2200, 1.6, 0.44, 0.002);
      this.triggerNoiseSweep(ctx, t, 0.21, 'bandpass', 3800, 420, 1.0, 0.56, 0.002);
      this.triggerTone(ctx, t, 0.03, 'triangle', 3600, 620, 0.38, 0.0015);
      // Sharp metallic railgun ring
      this.triggerTone(ctx, t + 0.006, 0.3, 'triangle', 2200, 1820, 0.22, 0.002);
      this.triggerTone(ctx, t + 0.012, 0.26, 'sine', 3136, 2960, 0.14, 0.002);
      if (isCounter) {
        this.triggerTone(ctx, t + 0.008, 0.24, 'sine', 2637.0, 2637.0, 0.16, 0.002);
      }
      return;
    }

    // Crisp, compact neon laser-pistol pop/snap (clean at rapid 12-shot cadence)
    this.triggerTone(ctx, t, 0.048, 'triangle', 820, 170, 0.3, 0.0015);
    this.triggerNoiseSweep(ctx, t, 0.036, 'bandpass', 4200, 1600, 2.0, 0.34, 0.001);
    this.triggerTone(ctx, t, 0.042, 'sine', 150, 62, 0.24, 0.0015);
    if (isCounter) {
      this.triggerTone(ctx, t, 0.075, 'sine', 1864.7, 2217.5, 0.16, 0.002);
    }
  }

  playParryClang(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Heavy tight sub-bass parry impact punch
    this.triggerTone(ctx, t, 0.21, 'sine', 135, 44, 0.78, 0.002);
    // Razor metallic contact transient + bright spark noise
    this.triggerTone(ctx, t, 0.026, 'triangle', 4200, 680, 0.44, 0.0015);
    this.triggerNoiseSweep(ctx, t, 0.13, 'bandpass', 4600, 1400, 1.8, 0.5, 0.0015);
    // Unmistakable ringing metallic neon CLANG harmonics
    this.triggerTone(ctx, t, 0.38, 'triangle', 1480, 1455, 0.3, 0.002);
    this.triggerTone(ctx, t + 0.005, 0.42, 'sine', 2349, 2320, 0.24, 0.002);
    this.triggerFilteredTone(ctx, t, 0.34, 'sawtooth', 1975.5, 1950, 'bandpass', 3120, 5.0, 0.22, 0.002);
    this.triggerTone(ctx, t + 0.01, 0.28, 'sine', 3729, 3690, 0.14, 0.002);
  }

  playStun(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Crystalline resonant stun chime
    this.triggerTone(ctx, t, 0.42, 'sine', 1046.5, 1020, 0.24, 0.004);
    this.triggerTone(ctx, t + 0.018, 0.45, 'triangle', 1568.0, 1540, 0.2, 0.004);
    this.triggerTone(ctx, t + 0.036, 0.48, 'sine', 2093.0, 2060, 0.16, 0.004);
    this.triggerTone(ctx, t + 0.055, 0.38, 'sine', 3136.0, 3100, 0.11, 0.004);
    this.triggerNoiseSweep(ctx, t, 0.14, 'highpass', 4800, 2600, 1.0, 0.18, 0.005);
  }

  playMegaSmash(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Massive deep sub-bass drop
    this.triggerTone(ctx, t, 0.46, 'sine', 145, 28, 0.92, 0.002);
    // Heavy saturated mid-bass crunch
    this.triggerFilteredTone(ctx, t, 0.28, 'sawtooth', 260, 44, 'lowpass', 1500, 1.6, 0.52, 0.002);
    // Neon shatter crash noise + razor transient
    this.triggerTone(ctx, t, 0.036, 'triangle', 3800, 340, 0.48, 0.0015);
    this.triggerNoiseSweep(ctx, t, 0.28, 'bandpass', 3600, 480, 1.0, 0.62, 0.002);
    // Resonant metallic neon shatter ring
    this.triggerFilteredTone(ctx, t + 0.006, 0.36, 'sawtooth', 1240, 920, 'bandpass', 2200, 4.0, 0.26, 0.002);
    this.triggerTone(ctx, t + 0.012, 0.4, 'triangle', 1975.5, 1880, 0.2, 0.003);
    this.triggerTone(ctx, t + 0.02, 0.34, 'sine', 2960.0, 2840, 0.14, 0.003);
  }

  playChargeShot(chargeRatio: number): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const r = chargeRatio < 0 ? 0 : chargeRatio > 1 ? 1 : chargeRatio;
    const t = ctx.currentTime;
    // Scaled heavy neon rail-cannon blast
    const subDur = 0.22 + r * 0.24;
    const subGain = 0.55 + r * 0.38;
    const subEnd = 46 - r * 16;
    this.triggerTone(ctx, t, subDur, 'sine', 155 + r * 25, subEnd, subGain, 0.002);
    this.triggerFilteredTone(
      ctx,
      t,
      0.16 + r * 0.14,
      'sawtooth',
      460 + r * 260,
      64,
      'lowpass',
      1600 + r * 1400,
      1.6,
      0.34 + r * 0.2,
      0.002,
    );
    this.triggerNoiseSweep(
      ctx,
      t,
      0.14 + r * 0.14,
      'bandpass',
      3400 + r * 1200,
      460,
      1.1,
      0.42 + r * 0.2,
      0.0015,
    );
    this.triggerTone(ctx, t + 0.005, 0.2 + r * 0.22, 'triangle', 1900 + r * 600, 1400, 0.16 + r * 0.12, 0.002);
    if (r >= 0.7) {
      this.triggerTone(ctx, t + 0.012, 0.3, 'sine', 3136, 2960, 0.16, 0.002);
    }
  }

  playDefeat(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    // Dramatic low synth power-down drop
    this.triggerTone(ctx, t, 0.72, 'sine', 160, 32, 0.75, 0.012);
    this.triggerFilteredTone(ctx, t, 0.65, 'sawtooth', 240, 44, 'lowpass', 900, 1.8, 0.32, 0.015);
    this.triggerNoiseSweep(ctx, t, 0.45, 'lowpass', 1200, 140, 1.0, 0.3, 0.015);
    this.triggerTone(ctx, t + 0.08, 0.5, 'triangle', 320, 68, 0.2, 0.01);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    const ctx = this.ctx;
    this.ctx = null;
    this.compressor = null;
    this.noiseBuffer = null;

    if (ctx !== null && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
    }
  }

  private getReadyContext(): AudioContext | null {
    if (this.disposed || this.ctx === null || this.compressor === null) {
      return null;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
      return null;
    }
    if (this.ctx.state !== 'running') {
      return null;
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * NOISE_DURATION_SEC));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private triggerTone(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    peakGain: number,
    attack: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        startTime + duration,
      );
    }

    gain.gain.setValueAtTime(MIN_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + duration);

    osc.connect(gain);
    gain.connect(this.compressor!);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private triggerFilteredTone(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    filterType: BiquadFilterType,
    filterFreq: number,
    filterQ: number,
    peakGain: number,
    attack: number,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        startTime + duration,
      );
    }

    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, startTime);
    filter.Q.setValueAtTime(filterQ, startTime);

    gain.gain.setValueAtTime(MIN_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor!);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private triggerNoiseSweep(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    filterQ: number,
    peakGain: number,
    attack: number,
  ): void {
    if (this.noiseBuffer === null) {
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, endFreq),
        startTime + duration,
      );
    }
    filter.Q.setValueAtTime(filterQ, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(MIN_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor!);

    src.start(startTime, 0, Math.min(duration + 0.02, NOISE_DURATION_SEC));
  }

  private triggerGlitchZap(ctx: AudioContext, startTime: number): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(460, startTime);
    osc.frequency.setValueAtTime(880, startTime + 0.04);
    osc.frequency.setValueAtTime(1480, startTime + 0.085);
    osc.frequency.exponentialRampToValueAtTime(2480, startTime + 0.19);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, startTime);
    filter.frequency.exponentialRampToValueAtTime(3200, startTime + 0.19);
    filter.Q.setValueAtTime(2.6, startTime);

    gain.gain.setValueAtTime(MIN_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(0.24, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + 0.2);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor!);

    osc.start(startTime);
    osc.stop(startTime + 0.21);
  }
}
