export class EngineAudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscFifth: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private harmonicGain: GainNode | null = null;
  private exhaustFormant: BiquadFilterNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private initialized = false;
  private enabled = true;
  private volume = 0.35;

  public start() {
    if (this.initialized || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.enabled ? this.volume * 0.45 : 0;
      masterGain.connect(ctx.destination);

      // Engine synth chain: sub pulse + primary saw + fifth resonance + throttle-reactive upper harmonic
      const exhaustFormant = ctx.createBiquadFilter();
      exhaustFormant.type = 'peaking';
      exhaustFormant.frequency.value = 340;
      exhaustFormant.Q.value = 1.6;
      exhaustFormant.gain.value = 3.5;

      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 260;
      engineFilter.Q.value = 2.1;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;

      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 28;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.55;

      const oscPrimary = ctx.createOscillator();
      oscPrimary.type = 'sawtooth';
      oscPrimary.frequency.value = 55;
      const primaryGain = ctx.createGain();
      primaryGain.gain.value = 0.65;

      const oscFifth = ctx.createOscillator();
      oscFifth.type = 'sawtooth';
      oscFifth.frequency.value = 82.5;
      const fifthGain = ctx.createGain();
      fifthGain.gain.value = 0.32;

      const oscHarmonic = ctx.createOscillator();
      oscHarmonic.type = 'triangle';
      oscHarmonic.frequency.value = 110;
      const harmonicGain = ctx.createGain();
      harmonicGain.gain.value = 0.25;

      oscSub.connect(subGain);
      subGain.connect(exhaustFormant);
      oscPrimary.connect(primaryGain);
      primaryGain.connect(exhaustFormant);
      oscFifth.connect(fifthGain);
      fifthGain.connect(exhaustFormant);
      oscHarmonic.connect(harmonicGain);
      harmonicGain.connect(exhaustFormant);

      exhaustFormant.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(masterGain);

      oscSub.start();
      oscPrimary.start();
      oscFifth.start();
      oscHarmonic.start();

      // Shared procedural noise buffer for tire scrub and high-speed wind/road rush
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const tireNoise = ctx.createBufferSource();
      tireNoise.buffer = noiseBuffer;
      tireNoise.loop = true;

      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1350;
      tireFilter.Q.value = 4.2;

      const tireGain = ctx.createGain();
      tireGain.gain.value = 0;

      tireNoise.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(masterGain);
      tireNoise.start();

      const windNoise = ctx.createBufferSource();
      windNoise.buffer = noiseBuffer;
      windNoise.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 0.8;

      const windGain = ctx.createGain();
      windGain.gain.value = 0;

      windNoise.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(masterGain);
      windNoise.start();

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.oscSub = oscSub;
      this.oscPrimary = oscPrimary;
      this.oscFifth = oscFifth;
      this.oscHarmonic = oscHarmonic;
      this.harmonicGain = harmonicGain;
      this.exhaustFormant = exhaustFormant;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;
      this.tireGain = tireGain;
      this.tireFilter = tireFilter;
      this.windGain = windGain;
      this.windFilter = windFilter;
      this.initialized = true;
    } catch {
      // Audio unavailable
    }
  }

  public setConfig(enabled: boolean, volume: number) {
    this.enabled = enabled;
    this.volume = volume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        enabled ? Math.max(0, Math.min(1, volume)) * 0.45 : 0,
        this.ctx.currentTime,
        0.05,
      );
    }
  }

  public update(
    rpm: number,
    throttle: number,
    driftFactor: number,
    speedKmh: number,
    isBraking: boolean,
    active: boolean,
  ) {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.oscSub ||
      !this.oscPrimary ||
      !this.oscFifth ||
      !this.oscHarmonic ||
      !this.harmonicGain ||
      !this.exhaustFormant ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.tireGain ||
      !this.tireFilter ||
      !this.windGain ||
      !this.windFilter
    ) {
      return;
    }
    if (this.ctx.state === 'suspended' && active && this.enabled) {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const rpmNorm = Math.max(0, Math.min(1, (rpm - 900) / 7000));
    const speedRatio = Math.max(0, Math.min(1, speedKmh / 240));
    const baseFreq = 36 + rpmNorm * 150;

    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.oscFifth.frequency.setTargetAtTime(baseFreq * 1.498, now, 0.035);
    this.oscHarmonic.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.035);

    this.harmonicGain.gain.setTargetAtTime(0.18 + throttle * 0.28 + rpmNorm * 0.12, now, 0.05);
    this.exhaustFormant.frequency.setTargetAtTime(280 + rpmNorm * 480, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(
      175 + rpmNorm * 980 + throttle * 520,
      now,
      0.045,
    );
    this.engineGain.gain.setTargetAtTime(
      active ? 0.14 + throttle * 0.20 + rpmNorm * 0.14 : 0.0,
      now,
      0.055,
    );

    const brakeScrub = isBraking && speedKmh > 35 ? 0.14 : 0;
    const screech = active
      ? Math.max(0, Math.min(1, Math.max((driftFactor - 0.18) * 1.4, brakeScrub)))
      : 0;
    this.tireGain.gain.setTargetAtTime(screech * 0.24, now, 0.04);
    this.tireFilter.frequency.setTargetAtTime(1080 + screech * 620, now, 0.05);

    const windAmt = active && speedKmh > 25 ? Math.pow(speedRatio, 1.35) * 0.14 : 0;
    this.windGain.gain.setTargetAtTime(windAmt, now, 0.08);
    this.windFilter.frequency.setTargetAtTime(280 + speedRatio * 780, now, 0.08);
  }

  public dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.initialized = false;
    }
  }
}
