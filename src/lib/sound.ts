/**
 * 1:1 Source-Level Replica of teki.gg's `Ruido` Web Audio Synthesizer (`module 33310`, `"street"` theme):
 * - Master Bus: 35Hz Highpass -> DynamicsCompressor(-12dB, knee 8, ratio 4) -> Soft-Clip WaveShaper -> Master Gain
 * - Deterministic 2s White / 7-Pole Pink / Brown noise buffers + Seeded Stereo Room Reverb IR (`decay: 0.55s, LP 2400Hz`)
 * - Tactile cues: `hover`, `tap`, `toggle`, `copied`, `knock`, `whirl` (dizzy), `open`, `close`, `land`, `notch` (TOC)
 */

class RuidoSoundEngine {
  private ctx: AudioContext | null = null;
  private masterIn: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private whiteBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;
  private brownBuf: AudioBuffer | null = null;

  private enabled = true;
  private listeners = new Set<(enabled: boolean) => void>();
  private lastCueTime = new Map<string, number>();

  private musicTimer: number | null = null;
  private musicGain: GainNode | null = null;
  private musicPlaying = false;
  private stepIdx = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('sound');
        if (saved === 'off') this.enabled = false;
      } catch {
        // ignore storage errors
      }
    }
  }

  private mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Exact Master Bus (`Y` in `10zaff52c0ds8.js`)
      const input = ctx.createGain();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 35;
      hp.Q.value = 0.5;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 8;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;

      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(2048);
      for (let i = 0; i < 2048; i++) {
        const x = (i / 2047) * 2 - 1;
        const ax = Math.abs(x);
        curve[i] = ax <= 0.75 ? x : Math.sign(x) * (0.75 + 0.25 * Math.tanh((ax - 0.75) / 0.25));
      }
      shaper.curve = curve;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.42;

      input.connect(hp);
      hp.connect(comp);
      comp.connect(shaper);
      shaper.connect(masterGain);
      masterGain.connect(ctx.destination);
      this.masterIn = input;

      // Seeded stereo room reverb (`eM`: decay 0.55s, predelay 12ms, LP 2400Hz, mix 0.14)
      const sr = ctx.sampleRate;
      const irLen = Math.floor(sr * 0.58);
      const ir = ctx.createBuffer(2, irLen, sr);
      const rng = this.mulberry32(7);
      const preSamples = Math.floor(sr * 0.012);
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        for (let i = preSamples; i < irLen; i++) {
          const t = (i - preSamples) / (irLen - preSamples);
          data[i] = (rng() * 2 - 1) * Math.pow(1 - t, 2.8) * 0.45;
        }
      }
      const convolver = ctx.createConvolver();
      convolver.buffer = ir;
      const revTone = ctx.createBiquadFilter();
      revTone.type = 'lowpass';
      revTone.frequency.value = 2400;
      revTone.Q.value = 0.5;
      const revMix = ctx.createGain();
      revMix.gain.value = 0.14;

      const revSend = ctx.createGain();
      revSend.connect(convolver);
      convolver.connect(revTone);
      revTone.connect(revMix);
      revMix.connect(input);
      this.reverbSend = revSend;

      // Pre-baked 2s white / 7-pole pink / brown noise buffers (`R`)
      const nLen = sr * 2;
      this.whiteBuf = ctx.createBuffer(1, nLen, sr);
      this.pinkBuf = ctx.createBuffer(1, nLen, sr);
      this.brownBuf = ctx.createBuffer(1, nLen, sr);
      const wArr = this.whiteBuf.getChannelData(0);
      const pArr = this.pinkBuf.getChannelData(0);
      const bArr = this.brownBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      let lastB = 0;
      for (let i = 0; i < nLen; i++) {
        const white = rng() * 2 - 1;
        wArr[i] = white;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        pArr[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
        lastB = (lastB + 0.02 * white) / 1.02;
        bArr[i] = lastB * 3.5;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private canTrigger(cue: string, minInterval: number): boolean {
    if (!this.enabled) return false;
    const now = performance.now() * 0.001;
    const prev = this.lastCueTime.get(cue) ?? -99;
    if (now - prev < minInterval) return false;
    this.lastCueTime.set(cue, now);
    return true;
  }

  private route(node: AudioNode, ctx: AudioContext, room = 0.35, pan = 0) {
    if (!this.masterIn) return;
    let out: AudioNode = node;
    if (Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.5, Math.min(0.5, pan));
      node.connect(p);
      out = p;
    }
    out.connect(this.masterIn);
    if (room > 0 && this.reverbSend) {
      const send = ctx.createGain();
      send.gain.value = room;
      out.connect(send);
      send.connect(this.reverbSend);
    }
  }

  /** Primitive E: Pitch-drop sine thump (1.6*freq -> freq) */
  private thump(ctx: AudioContext, freq: number, decay: number, peak: number, delay = 0, room = 0.3, pan = 0) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.6, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq), t + 0.018);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.0015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g);
    this.route(g, ctx, room, pan);
    osc.start(t);
    osc.stop(t + decay + 0.01);
  }

  /** Primitive C/S/I: Filtered noise click, pink whoosh, or brown thud */
  private noise(
    ctx: AudioContext,
    kind: 'white' | 'pink' | 'brown',
    filterType: BiquadFilterType,
    f0: number,
    f1: number,
    Q: number,
    attack: number,
    decay: number,
    peak: number,
    delay = 0,
    room = 0.3,
    pan = 0
  ) {
    const buf = kind === 'pink' ? this.pinkBuf : kind === 'brown' ? this.brownBuf : this.whiteBuf;
    if (!buf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.Q.value = Q;
    flt.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + attack + decay);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);

    src.connect(flt);
    flt.connect(g);
    this.route(g, ctx, room, pan);
    src.start(t, Math.random() * 1.2);
    src.stop(t + attack + decay + 0.02);
  }

  /** Primitive A: Modal partials chime/wood/metal */
  private modal(
    ctx: AudioContext,
    baseFreq: number,
    partials: [number, number][],
    decay: number,
    peak: number,
    delay = 0,
    room = 0.4,
    pan = 0
  ) {
    const t = ctx.currentTime + delay;
    for (const [ratio, amp] of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratio, t);
      const d = decay / Math.pow(ratio, 0.55);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * amp, t + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      osc.connect(g);
      this.route(g, ctx, room, pan);
      osc.start(t);
      osc.stop(t + d + 0.01);
    }
  }

  public isEnabled() {
    return this.enabled;
  }

  public setEnabled(val: boolean) {
    this.enabled = val;
    try {
      window.localStorage.setItem('sound', val ? 'on' : 'off');
    } catch {
      // ignore
    }
    if (!val) this.stopMusicPreview();
    this.listeners.forEach((fn) => fn(val));
  }

  public toggle(): boolean {
    const next = !this.enabled;
    this.setEnabled(next);
    if (next) this.playToggle();
    return next;
  }

  public subscribe(fn: (enabled: boolean) => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** `hover` cue (`room: 0.5, minInterval: 0.09`) */
  public playHover(pitchHint = 960, pan = 0) {
    if (!this.canTrigger('hover', 0.085)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const jitter = 1 + (Math.random() * 2 - 1) * 0.012;
    const freq = Math.max(580, Math.min(1250, pitchHint * 1.15)) * jitter;
    this.modal(ctx, freq, [[1, 1], [2.62, 0.12]], 0.07, 0.055, 0, 0.5, pan);
    this.thump(ctx, 290 * jitter, 0.028, 0.085, 0, 0.4, pan);
  }

  /** `tap` cue */
  public playTap(pan = 0) {
    if (!this.canTrigger('tap', 0.03)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const j = 1 + (Math.random() * 2 - 1) * 0.04;
    this.noise(ctx, 'white', 'bandpass', 1500 * j, 1500 * j, 1.6, 0.001, 0.012, 0.24, 0, 0.35, pan);
    this.thump(ctx, 200 * j, 0.026, 0.18, 0, 0.3, pan);
  }

  /** `toggle` cue */
  public playToggle() {
    if (!this.canTrigger('toggle', 0.04)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.noise(ctx, 'white', 'bandpass', 1700, 1700, 1.4, 0.0008, 0.012, 0.18, 0, 0.3);
    this.thump(ctx, 210, 0.026, 0.16, 0, 0.25);
    this.noise(ctx, 'white', 'bandpass', 2300, 2300, 1.4, 0.0008, 0.009, 0.12, 0.045, 0.3);
  }

  /** `copied` cue */
  public playCopy() {
    if (!this.canTrigger('copied', 0.06)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.noise(ctx, 'pink', 'bandpass', 1700, 900, 1.4, 0.02, 0.09, 0.16, 0, 0.35);
    this.noise(ctx, 'pink', 'bandpass', 900, 900, 1.2, 0.001, 0.03, 0.32, 0.075, 0.35);
    this.thump(ctx, 170, 0.035, 0.16, 0.075, 0.3);
  }

  /** `knock` cue for mascot taps */
  public playKnock(xNorm = 0) {
    if (!this.canTrigger('knock', 0.03)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const pan = 0.3 * xNorm;
    const j = 1 + (Math.random() * 2 - 1) * 0.012;
    this.modal(ctx, 440 * j, [[1, 1], [1.47, 0.62]], 0.07, 0.085, 0, 0.6, pan);
    this.thump(ctx, 330 * j, 0.018, 0.09, 0, 0.4, pan);
  }

  /** `whirl` cue for mascot 360° dizzy spin */
  public playDizzy() {
    if (!this.canTrigger('whirl', 0.15)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.noise(ctx, 'pink', 'bandpass', 420, 900, 0.9, 0.12, 0.85, 0.32, 0, 0.55);
    this.modal(ctx, 440, [[1, 1], [1.47, 0.5]], 0.14, 0.06, 0.04, 0.5);
  }

  /** `open` cue (Work View launch) */
  public playTransition() {
    if (!this.canTrigger('open', 0.15)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.noise(ctx, 'brown', 'lowpass', 140, 140, 0.7, 0.001, 0.1, 0.42, 0, 0.4);
    this.noise(ctx, 'pink', 'bandpass', 200, 760, 1.4, 0.34, 0.85, 0.24, 0, 0.45);
  }

  /** `close` + `land` cues (Work View dismiss) */
  public playClose() {
    if (!this.canTrigger('close', 0.15)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.noise(ctx, 'pink', 'bandpass', 720, 200, 1.4, 0.2, 0.6, 0.18, 0, 0.45);
    this.noise(ctx, 'brown', 'lowpass', 150, 150, 0.7, 0.001, 0.08, 0.36, 0.5, 0.35);
  }

  /** `notch` cue for Work TOC active section transitions (`pentatonic semitones`) */
  public playNotch(rowIndex: number) {
    if (!this.canTrigger('notch', 0.05)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const semi = [-9, -7, -5, -2, 0, 3, 5, 7, 10, 12][Math.max(0, Math.min(9, 9 - rowIndex))];
    const mult = Math.pow(2, semi / 12);
    this.thump(ctx, 300 * mult, 0.022, 0.15, 0, 0.25, 0.2);
    this.modal(ctx, 587.33 * mult, [[1, 1], [2.57, 0.18], [4.2, 0.05]], 0.05, 0.075, 0, 0.35, 0.2);
  }

  public startMusicPreview() {
    if (!this.enabled || this.musicPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterIn) return;
    this.musicPlaying = true;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.15, ctx.currentTime + 0.45);
    master.connect(this.masterIn);
    this.musicGain = master;

    const arp = [
      349.23, 440.0, 523.25, 659.25,
      392.0, 493.88, 587.33, 659.25,
      329.63, 392.0, 493.88, 587.33,
      220.0, 329.63, 440.0, 523.25,
    ];

    const step = () => {
      if (!this.musicPlaying || !this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(arp[this.stepIdx % arp.length], now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.22);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.27);
      this.stepIdx++;
    };
    step();
    this.musicTimer = window.setInterval(step, 215);
  }

  public stopMusicPreview() {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.musicGain && this.ctx) {
      const g = this.musicGain;
      try {
        g.gain.cancelScheduledValues(this.ctx.currentTime);
        g.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.28);
        window.setTimeout(() => {
          try {
            g.disconnect();
          } catch {
            // ignore
          }
        }, 300);
      } catch {
        // ignore
      }
      this.musicGain = null;
    }
  }
}

export const soundEngine = new RuidoSoundEngine();
