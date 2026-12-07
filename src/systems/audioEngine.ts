type AudioRegionKind =
  | 'assam-countryside'
  | 'tea-gardens'
  | 'riverside'
  | 'northeast-mountains'
  | 'indian-highway'
  | 'indian-town';

function resolveAudioRegion(regionName: string): AudioRegionKind {
  const n = regionName.toLowerCase();
  if (n.includes('tea estate') || n.includes('tea garden')) return 'tea-gardens';
  if (n.includes('riverside') || n.includes('river bridge')) return 'riverside';
  if (n.includes('hill') || n.includes('foothill') || n.includes('mountain')) {
    return 'northeast-mountains';
  }
  if (n.includes('nh-37') || n.includes('expressway') || n.includes('highway')) {
    return 'indian-highway';
  }
  if (n.includes('jorhat') || n.includes('town') || n.includes('bazaar')) {
    return 'indian-town';
  }
  return 'assam-countryside';
}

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
  private breezeFilter: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private meadowGain: GainNode | null = null;
  private townHumGain: GainNode | null = null;
  private loopSources: AudioScheduledSourceNode[] = [];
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

      // Shared procedural noise buffer for tire scrub, driving wind & regional world ambience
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

      // 1. Region-adaptive canopy & ridge wind loop
      const breezeNoise = ctx.createBufferSource();
      breezeNoise.buffer = noiseBuffer;
      breezeNoise.loop = true;
      const breezeFilter = ctx.createBiquadFilter();
      breezeFilter.type = 'bandpass';
      breezeFilter.frequency.value = 560;
      breezeFilter.Q.value = 0.72;
      const breezeGain = ctx.createGain();
      breezeGain.gain.value = 0;
      breezeNoise.connect(breezeFilter);
      breezeFilter.connect(breezeGain);
      breezeGain.connect(masterGain);
      breezeNoise.start();

      // 2. River & pond water murmur loop (proximity + riverside baseline)
      const waterNoise = ctx.createBufferSource();
      waterNoise.buffer = noiseBuffer;
      waterNoise.loop = true;
      const waterFilter = ctx.createBiquadFilter();
      waterFilter.type = 'bandpass';
      waterFilter.frequency.value = 860;
      waterFilter.Q.value = 0.92;
      const waterGain = ctx.createGain();
      waterGain.gain.value = 0;
      waterNoise.connect(waterFilter);
      waterFilter.connect(waterGain);
      waterGain.connect(masterGain);
      waterNoise.start();

      // 3. Soft Assam countryside & tea-estate afternoon meadow shimmer
      const meadowNoise = ctx.createBufferSource();
      meadowNoise.buffer = noiseBuffer;
      meadowNoise.loop = true;
      const meadowFilter = ctx.createBiquadFilter();
      meadowFilter.type = 'bandpass';
      meadowFilter.frequency.value = 3550;
      meadowFilter.Q.value = 2.8;
      const meadowGain = ctx.createGain();
      meadowGain.gain.value = 0;
      meadowNoise.connect(meadowFilter);
      meadowFilter.connect(meadowGain);
      meadowGain.connect(masterGain);
      meadowNoise.start();

      // 4. Restrained Jorhat town background murmur
      const townNoise = ctx.createBufferSource();
      townNoise.buffer = noiseBuffer;
      townNoise.loop = true;
      const townFilter = ctx.createBiquadFilter();
      townFilter.type = 'lowpass';
      townFilter.frequency.value = 275;
      townFilter.Q.value = 0.72;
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
      this.breezeFilter = breezeFilter;
      this.waterGain = waterGain;
      this.meadowGain = meadowGain;
      this.townHumGain = townHumGain;
      this.loopSources = [
        oscSub,
        oscPrimary,
        oscFifth,
        oscHarmonic,
        tireNoise,
        windNoise,
        breezeNoise,
        waterNoise,
        meadowNoise,
        townNoise,
      ];
      this.nextBirdTime = ctx.currentTime + 2.0;
      this.initialized = true;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Audio unavailable
    }
  }

  private triggerBirdChirp(now: number, region: AudioRegionKind) {
    if (!this.ctx || !this.masterGain) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      let baseHz = 2150 + Math.random() * 900;
      let endHz = baseHz * (Math.random() > 0.45 ? 1.18 : 0.84);
      let dur = 0.11;
      let peakGain = 0.019;

      if (region === 'northeast-mountains') {
        // Slower, deeper Himalayan hill thrush whistle
        baseHz = 1380 + Math.random() * 520;
        endHz = baseHz * (Math.random() > 0.5 ? 1.12 : 0.88);
        dur = 0.18;
        peakGain = 0.016;
      } else if (region === 'tea-gardens') {
        baseHz = 2550 + Math.random() * 950;
        endHz = baseHz * (Math.random() > 0.4 ? 1.22 : 0.8);
        dur = 0.095;
        peakGain = 0.018;
      } else if (region === 'riverside') {
        baseHz = 2850 + Math.random() * 980;
        endHz = baseHz * 1.16;
        dur = 0.105;
        peakGain = 0.018;
      }

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseHz, now);
      osc.frequency.exponentialRampToValueAtTime(endHz, now + dur * 0.8);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain * this.environmentVolume, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);

      // Occasional double-note bird phrase in countryside, tea gardens, and mountains
      if (region !== 'riverside' && Math.random() > 0.42) {
        const osc2 = this.ctx.createOscillator();
        const gain2 = this.ctx.createGain();
        const t2 = now + dur + 0.04;
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(baseHz * 1.12, t2);
        osc2.frequency.exponentialRampToValueAtTime(baseHz * 1.28, t2 + dur * 0.72);
        gain2.gain.setValueAtTime(0.0001, t2);
        gain2.gain.linearRampToValueAtTime(peakGain * 0.82 * this.environmentVolume, t2 + 0.018);
        gain2.gain.exponentialRampToValueAtTime(0.0001, t2 + dur);
        osc2.connect(gain2);
        gain2.connect(this.masterGain);
        osc2.start(t2);
        osc2.stop(t2 + dur + 0.02);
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
    const rpmNorm = Math.max(0, Math.min(1, (rpm - 800) / 4400));
    const speedRatio = Math.max(0, Math.min(1, speedKmh / 135));
    const baseFreq = 29 + rpmNorm * 102;

    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.oscFifth.frequency.setTargetAtTime(baseFreq * 1.498, now, 0.035);
    this.oscHarmonic.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.035);

    this.harmonicGain.gain.setTargetAtTime(0.18 + throttle * 0.28 + rpmNorm * 0.12, now, 0.05);
    this.exhaustFormant.frequency.setTargetAtTime(230 + rpmNorm * 380, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(
      155 + rpmNorm * 820 + throttle * 460,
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

    // Subtle, smooth region-aware world ambience (always quieter than engine & road)
    const region = resolveAudioRegion(regionName);
    const quietAtten = Math.max(0.16, 1 - speedKmh / 110);
    const breezeSwell = 0.68 + 0.32 * Math.sin(now * 0.38);

    if (this.breezeGain && this.breezeFilter) {
      let breezeCenterHz = 560;
      let breezeLevel = 0.022;
      if (region === 'northeast-mountains') {
        breezeCenterHz = 385 + Math.sin(now * 0.31) * 55;
        breezeLevel = 0.030;
      } else if (region === 'tea-gardens') {
        breezeCenterHz = 630;
        breezeLevel = 0.023;
      } else if (region === 'riverside') {
        breezeCenterHz = 660;
        breezeLevel = 0.022;
      } else if (region === 'indian-highway') {
        breezeCenterHz = 440;
        breezeLevel = 0.014;
      } else if (region === 'indian-town') {
        breezeCenterHz = 510;
        breezeLevel = 0.008;
      }
      this.breezeFilter.frequency.setTargetAtTime(breezeCenterHz, now, 0.55);
      const targetBreeze = active
        ? breezeLevel * quietAtten * breezeSwell * this.environmentVolume
        : 0;
      this.breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.45);
    }

    if (this.waterGain) {
      const waterProx = Math.max(0, Math.min(1, 1 - distToWater / 82));
      const riverBaseline = region === 'riverside' ? 0.011 : 0;
      const waterRaw = Math.max(riverBaseline, waterProx * waterProx * 0.064);
      const targetWater = active
        ? waterRaw * Math.max(0.22, 1 - speedKmh / 125) * this.environmentVolume
        : 0;
      this.waterGain.gain.setTargetAtTime(targetWater, now, 0.35);
    }

    if (this.meadowGain) {
      const meadowWeight =
        region === 'assam-countryside' ? 1.0 : region === 'tea-gardens' ? 0.85 : 0.0;
      const meadowPulse = 0.78 + 0.22 * Math.sin(now * 0.55);
      const targetMeadow = active
        ? 0.009 * meadowWeight * meadowPulse * Math.max(0, 1 - speedKmh / 78) * this.environmentVolume
        : 0;
      this.meadowGain.gain.setTargetAtTime(targetMeadow, now, 0.55);
    }

    if (this.townHumGain) {
      const isTown = region === 'indian-town';
      const targetTown =
        active && isTown ? 0.021 * Math.max(0, 1 - speedKmh / 75) * this.environmentVolume : 0;
      this.townHumGain.gain.setTargetAtTime(targetTown, now, 0.45);
    }

    const birdsAllowed = region !== 'indian-town' && region !== 'indian-highway';
    if (
      active &&
      this.enabled &&
      this.environmentVolume > 0.02 &&
      speedKmh < 65 &&
      birdsAllowed &&
      now >= this.nextBirdTime
    ) {
      this.triggerBirdChirp(now, region);
      const intervalMin =
        region === 'northeast-mountains' ? 5.2 : region === 'riverside' ? 3.2 : 2.4;
      const intervalSpan =
        region === 'northeast-mountains' ? 4.0 : region === 'riverside' ? 3.6 : 3.2;
      this.nextBirdTime = now + intervalMin + Math.random() * intervalSpan;
    }
  }

  public dispose() {
    for (let i = 0; i < this.loopSources.length; i++) {
      try {
        this.loopSources[i].stop();
        this.loopSources[i].disconnect();
      } catch {
        // Already stopped
      }
    }
    this.loopSources = [];
    this.masterGain = null;
    this.oscSub = null;
    this.oscPrimary = null;
    this.oscFifth = null;
    this.oscHarmonic = null;
    this.harmonicGain = null;
    this.exhaustFormant = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.tireGain = null;
    this.tireFilter = null;
    this.windGain = null;
    this.windFilter = null;
    this.breezeGain = null;
    this.breezeFilter = null;
    this.waterGain = null;
    this.meadowGain = null;
    this.townHumGain = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.initialized = false;
    }
  }
}
