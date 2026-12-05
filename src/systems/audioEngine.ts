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
  private breezeGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private townHumGain: GainNode | null = null;
  private nextBirdTime = 0;
  private initialized = false;
  private enabled = true;
  private volume = 0.35;
  private engineVolume = 1.0;
  private environmentVolume = 1.0;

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

      // Shared procedural noise buffer for tire scrub, driving wind, breeze & river flow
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

      // Ambient countryside leaf/hill breeze loop
      const breezeNoise = ctx.createBufferSource();
      breezeNoise.buffer = noiseBuffer;
      breezeNoise.loop = true;
      const breezeFilter = ctx.createBiquadFilter();
      breezeFilter.type = 'bandpass';
      breezeFilter.frequency.value = 540;
      breezeFilter.Q.value = 0.7;
      const breezeGain = ctx.createGain();
      breezeGain.gain.value = 0;
      breezeNoise.connect(breezeFilter);
      breezeFilter.connect(breezeGain);
      breezeGain.connect(masterGain);
      breezeNoise.start();

      // Ambient river & pond water murmur loop (attenuated by distance to river/ponds)
      const waterNoise = ctx.createBufferSource();
      waterNoise.buffer = noiseBuffer;
      waterNoise.loop = true;
      const waterFilter = ctx.createBiquadFilter();
      waterFilter.type = 'bandpass';
      waterFilter.frequency.value = 880;
      waterFilter.Q.value = 0.9;
      const waterGain = ctx.createGain();
      waterGain.gain.value = 0;
      waterNoise.connect(waterFilter);
      waterFilter.connect(waterGain);
      waterGain.connect(masterGain);
      waterNoise.start();

      // Quiet distant Jorhat town murmur loop
      const townNoise = ctx.createBufferSource();
      townNoise.buffer = noiseBuffer;
      townNoise.loop = true;
      const townFilter = ctx.createBiquadFilter();
      townFilter.type = 'lowpass';
      townFilter.frequency.value = 260;
      townFilter.Q.value = 0.7;
      const townHumGain = ctx.createGain();
      townHumGain.gain.value = 0;
      townNoise.connect(townFilter);
      townFilter.connect(townHumGain);
      townHumGain.connect(masterGain);
      townNoise.start();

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
      this.breezeGain = breezeGain;
      this.waterGain = waterGain;
      this.townHumGain = townHumGain;
      this.nextBirdTime = ctx.currentTime + 1.8;
      this.initialized = true;
    } catch {
      // Audio unavailable
    }
  }

  private triggerBirdChirp(now: number) {
    if (!this.ctx || !this.masterGain) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const baseHz = 2100 + Math.random() * 1150;
      const endHz = baseHz * (Math.random() > 0.45 ? 1.18 : 0.82);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseHz, now);
      osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.085);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.022 * this.environmentVolume, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.13);

      // Occasional double-note Assam magpie robin call
      if (Math.random() > 0.42) {
        const osc2 = this.ctx.createOscillator();
        const gain2 = this.ctx.createGain();
        const t2 = now + 0.14;
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(baseHz * 1.12, t2);
        osc2.frequency.exponentialRampToValueAtTime(baseHz * 1.32, t2 + 0.08);
        gain2.gain.setValueAtTime(0.0001, t2);
        gain2.gain.linearRampToValueAtTime(0.018, t2 + 0.015);
        gain2.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.11);
        osc2.connect(gain2);
        gain2.connect(this.masterGain);
        osc2.start(t2);
        osc2.stop(t2 + 0.13);
      }
    } catch {
      // Ignore audio scheduling failure
    }
  }

  public setConfig(
    enabled: boolean,
    volume: number,
    engineVolume = this.engineVolume,
    environmentVolume = this.environmentVolume,
  ) {
    this.enabled = enabled;
    this.volume = volume;
    this.engineVolume = Math.max(0, Math.min(1, engineVolume));
    this.environmentVolume = Math.max(0, Math.min(1, environmentVolume));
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
    regionName = '',
    distToWater = 999,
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
      active ? (0.14 + throttle * 0.20 + rpmNorm * 0.14) * this.engineVolume : 0.0,
      now,
      0.055,
    );

    const brakeScrub = isBraking && speedKmh > 35 ? 0.14 : 0;
    const screech = active
      ? Math.max(0, Math.min(1, Math.max((driftFactor - 0.18) * 1.4, brakeScrub)))
      : 0;
    this.tireGain.gain.setTargetAtTime(screech * 0.24 * this.environmentVolume, now, 0.04);
    this.tireFilter.frequency.setTargetAtTime(1080 + screech * 620, now, 0.05);

    const windAmt =
      active && speedKmh > 25 ? Math.pow(speedRatio, 1.35) * 0.14 * this.environmentVolume : 0;
    this.windGain.gain.setTargetAtTime(windAmt, now, 0.08);
    this.windFilter.frequency.setTargetAtTime(280 + speedRatio * 780, now, 0.08);

    // Subtle regional living-world ambience (breeze, nearby river/pond murmur, quiet town hum & birdsong)
    const quietAtten = Math.max(0.18, 1 - speedKmh / 115);
    const breezeSwell = 0.68 + 0.32 * Math.sin(now * 0.42);
    if (this.breezeGain) {
      const targetBreeze = active ? 0.022 * quietAtten * breezeSwell * this.environmentVolume : 0;
      this.breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.25);
    }

    if (this.waterGain) {
      const waterProx = Math.max(0, Math.min(1, 1 - distToWater / 72));
      const targetWater = active
        ? waterProx * waterProx * 0.068 * Math.max(0.25, 1 - speedKmh / 130) * this.environmentVolume
        : 0;
      this.waterGain.gain.setTargetAtTime(targetWater, now, 0.2);
    }

    if (this.townHumGain) {
      const isTown = regionName === 'Jorhat Town';
      const targetTown =
        active && isTown ? 0.024 * Math.max(0, 1 - speedKmh / 75) * this.environmentVolume : 0;
      this.townHumGain.gain.setTargetAtTime(targetTown, now, 0.25);
    }

    if (
      active &&
      this.enabled &&
      this.environmentVolume > 0.02 &&
      speedKmh < 65 &&
      regionName !== 'Jorhat Town' &&
      now >= this.nextBirdTime
    ) {
      this.triggerBirdChirp(now);
      const isNature =
        regionName === 'Assam Countryside' ||
        regionName === 'Upper Assam Tea Gardens' ||
        regionName === 'Kopili Riverside' ||
        regionName === 'Meghalaya Foothills';
      this.nextBirdTime = now + (isNature ? 2.2 + Math.random() * 3.4 : 4.2 + Math.random() * 4.5);
    }
  }

  public dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.initialized = false;
    }
  }
}
