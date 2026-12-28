// Procedural Web Audio API DSP Engine — Zero external MP3s

// Ascending C-major / A-minor lush pentatonic frequencies across 3 octaves
const PENTATONIC_HZ = [
  261.63, 293.66, 329.63, 392.0, 440.0,
  523.25, 587.33, 659.25, 783.99, 880.0,
  1046.5, 1174.66, 1318.51, 1567.98, 1760.0,
];

export class SkyStackAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private feverGain: GainNode | null = null;
  private feverOscA: OscillatorNode | null = null;
  private feverOscB: OscillatorNode | null = null;
  private muted = false;
  private unlocked = false;
  private suspendedByVisibility = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.025);
    }
  }

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended' && !this.suspendedByVisibility) {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;

      // Soft limiter/compressor so stacked harmonics stay crisp & warm
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;

      this.masterGain.connect(comp);
      comp.connect(this.ctx.destination);

      // Procedural stereo impulse-response reverb bus
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this.createImpulseResponse(this.ctx, 1.9, 2.7);
      const reverbFilter = this.ctx.createBiquadFilter();
      reverbFilter.type = 'lowpass';
      reverbFilter.frequency.value = 4200;

      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.34;
      this.reverbSend.connect(convolver);
      convolver.connect(reverbFilter);
      reverbFilter.connect(this.masterGain);

      // Subtle continuous Fever shimmer pad (faded in during Fever Mode)
      this.feverGain = this.ctx.createGain();
      this.feverGain.gain.value = 0;

      const padFilter = this.ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 1400;

      this.feverOscA = this.ctx.createOscillator();
      this.feverOscA.type = 'triangle';
      this.feverOscA.frequency.value = 261.63;

      this.feverOscB = this.ctx.createOscillator();
      this.feverOscB.type = 'sine';
      this.feverOscB.frequency.value = 392.0;

      this.feverOscA.connect(padFilter);
      this.feverOscB.connect(padFilter);
      padFilter.connect(this.feverGain);
      this.feverGain.connect(this.reverbSend);
      this.feverGain.connect(this.masterGain);
      this.feverOscA.start();
      this.feverOscB.start();

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    } catch {
      // Fail gracefully on locked/unsupported audio environments
    }
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (!this.ctx) return;
    this.suspendedByVisibility = hidden;
    if (hidden) {
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setFeverActive(active: boolean, streak = 5): void {
    if (!this.ctx || !this.feverGain || !this.feverOscA || !this.feverOscB) return;
    const now = this.ctx.currentTime;
    const target = active ? 0.085 : 0;
    this.feverGain.gain.cancelScheduledValues(now);
    this.feverGain.gain.setTargetAtTime(target, now, active ? 0.18 : 0.25);

    if (active) {
      const idx = Math.min(PENTATONIC_HZ.length - 5, Math.max(0, (streak - 5) % 5));
      this.feverOscA.frequency.setTargetAtTime(PENTATONIC_HZ[idx], now, 0.2);
      this.feverOscB.frequency.setTargetAtTime(PENTATONIC_HZ[idx + 3] * 0.5, now, 0.2);
    }
  }

  private createImpulseResponse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.65;
      }
    }
    return impulse;
  }

  private connectPanned(node: AudioNode, panValue: number, sendToReverb = true): void {
    if (!this.ctx || !this.masterGain) return;
    const clampedPan = Math.max(-0.85, Math.min(0.85, panValue));
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = clampedPan;
      node.connect(panner);
      panner.connect(this.masterGain);
      if (sendToReverb && this.reverbSend) panner.connect(this.reverbSend);
    } else {
      node.connect(this.masterGain);
      if (sendToReverb && this.reverbSend) node.connect(this.reverbSend);
    }
  }

  /** Crisp ceramic/wood drop & slice transient */
  public playSliceClick(pan = 0, overlapRatio = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Short filtered noise burst for tactile snap
    const len = Math.floor(this.ctx.sampleRate * 0.045);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.2));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100 + overlapRatio * 1400, now);
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    src.connect(filter);
    filter.connect(gain);
    this.connectPanned(gain, pan, false);
    src.start(now);

    // Subtle wooden/ceramic body thump
    const body = this.ctx.createOscillator();
    body.type = 'triangle';
    const baseHz = 135 + overlapRatio * 75;
    body.frequency.setValueAtTime(baseHz * 1.4, now);
    body.frequency.exponentialRampToValueAtTime(baseHz * 0.55, now + 0.07);

    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.2, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    body.connect(bGain);
    this.connectPanned(bGain, pan, false);
    body.start(now);
    body.stop(now + 0.09);
  }

  /** Ascending pentatonic marimba/Rhodes harmonic chime */
  public playPerfectChime(streak: number, pan = 0, fever = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const idx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, streak - 1));
    const freq = PENTATONIC_HZ[idx];

    // Fundamental warm Rhodes/marimba sine
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    // Crisp harmonic overtone (4:1 / 2:1 bell shimmer)
    const harm = this.ctx.createOscillator();
    harm.type = 'triangle';
    harm.frequency.setValueAtTime(freq * (fever ? 3.0 : 2.0), now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (fever ? 0.85 : 0.58));

    const hGain = this.ctx.createGain();
    hGain.gain.setValueAtTime(0.001, now);
    hGain.gain.linearRampToValueAtTime(fever ? 0.14 : 0.09, now + 0.006);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    harm.connect(hGain);
    hGain.connect(gain);

    this.connectPanned(gain, pan, true);
    osc.start(now);
    harm.start(now);
    osc.stop(now + 0.9);
    harm.stop(now + 0.3);

    // On 3+ streak, add lush harmonic fifth flourish
    if (streak >= 3) {
      const fifth = this.ctx.createOscillator();
      fifth.type = 'sine';
      fifth.frequency.setValueAtTime(freq * 1.498, now + 0.04);
      const fGain = this.ctx.createGain();
      fGain.gain.setValueAtTime(0.001, now + 0.04);
      fGain.gain.linearRampToValueAtTime(0.14, now + 0.055);
      fGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
      fifth.connect(fGain);
      this.connectPanned(fGain, -pan * 0.5, true);
      fifth.start(now + 0.04);
      fifth.stop(now + 0.72);
    }
  }

  /** Booming celebratory milestone swell every 10 floors */
  public playMilestoneSwell(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Warm sub-bass swell
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(65.41, now);
    sub.frequency.exponentialRampToValueAtTime(98.0, now + 0.45);
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.001, now);
    sGain.gain.linearRampToValueAtTime(0.32, now + 0.06);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    sub.connect(sGain);
    this.connectPanned(sGain, 0, true);
    sub.start(now);
    sub.stop(now + 1.1);

    // Rising major arpeggio shimmer
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((hz, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.055;
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(hz, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
      o.connect(g);
      this.connectPanned(g, (i - 1.5) * 0.3, true);
      o.start(t);
      o.stop(t + 0.85);
    });
  }

  /** Shield save sound when Fever 1-miss shield absorbs a mistake */
  public playShieldBreak(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [880, 659.25, 523.25];
    notes.forEach((hz, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.045;
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(hz, t);
      o.frequency.exponentialRampToValueAtTime(hz * 0.72, t + 0.18);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.connect(g);
      this.connectPanned(g, 0, true);
      o.start(t);
      o.stop(t + 0.28);
    });
  }

  /** Soft descending thud on Game Over */
  public playGameOver(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.setFeverActive(false);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(196, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.55);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    osc.connect(gain);
    this.connectPanned(gain, 0, true);
    osc.start(now);
    osc.stop(now + 0.66);
  }

  public dispose(): void {
    try {
      this.feverOscA?.stop();
      this.feverOscB?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.masterGain = null;
    this.reverbSend = null;
    this.feverGain = null;
    this.feverOscA = null;
    this.feverOscB = null;
    this.unlocked = false;
  }
}
