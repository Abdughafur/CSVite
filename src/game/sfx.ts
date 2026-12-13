// Procedural WebAudio sound. Every weapon has its own profile. No audio files.

import type { ImpactMaterial, SoundKind } from './weapons';

export class Sfx {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambBus: GainNode | null = null;
  private ambientNodes: Array<{ src: AudioBufferSourceNode; osc: OscillatorNode }> = [];
  enabled = true;
  private volumes = { master: 0.9, sfx: 0.9, ambient: 0.45 };
  private voices = 0;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;

    this.master = this.ctx.createGain();
    this.master.gain.value = this.volumes.master;
    this.master.connect(this.ctx.destination);

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.volumes.sfx;
    this.sfxBus.connect(this.master);

    this.ambBus = this.ctx.createGain();
    this.ambBus.gain.value = this.volumes.ambient;
    this.ambBus.connect(this.master);
  }

  setVolumes(v: { master: number; sfx: number; ambient: number }): void {
    this.volumes = v;
    if (this.master) this.master.gain.value = v.master;
    if (this.sfxBus) this.sfxBus.gain.value = v.sfx;
    if (this.ambBus) this.ambBus.gain.value = v.ambient;
  }

  private out(): AudioNode | null {
    if (!this.ctx || !this.sfxBus || !this.enabled) return null;
    return this.sfxBus;
  }

  /** One short noise voice with a filter sweep, optional stereo pan. */
  private burst(
    dur: number,
    cutoff: number,
    vol: number,
    q = 1,
    pan = 0,
    type: BiquadFilterType = 'lowpass',
    rate = 1,
  ): void {
    const dest = this.out();
    if (!this.ctx || !this.noise || !dest || this.voices > 22) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate;
    const filt = this.ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(cutoff, t);
    filt.frequency.exponentialRampToValueAtTime(Math.max(110, cutoff * 0.2), t + dur);
    filt.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(filt).connect(gain).connect(panner).connect(dest);
    src.start(t);
    src.stop(t + dur + 0.02);
    src.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
    };
    this.voices++;
  }

  private tone(
    freq: number,
    dur: number,
    vol: number,
    type: OscillatorType = 'triangle',
    pan = 0,
    endFreq = 40,
  ): void {
    const dest = this.out();
    if (!this.ctx || !dest || this.voices > 22) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    osc.connect(gain).connect(panner).connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
    };
    this.voices++;
  }

  /**
   * Fire a weapon. Each kind has its own envelope, filter and body note.
   * `volume` is distance attenuation, `pan` is -1 (left) to 1 (right).
   */
  shot(kind: SoundKind, volume = 1, pan = 0): void {
    if (!this.enabled) return;
    const v = Math.max(0, Math.min(1.4, volume));
    if (kind === 'ak') {
      // dry, hard crack with a wooden body
      this.burst(0.17, 2600, 0.32 * v, 2.1, pan, 'lowpass', 1.06);
      this.burst(0.05, 4200, 0.14 * v, 1.2, pan, 'highpass');
      this.tone(155, 0.1, 0.16 * v, 'triangle', pan, 60);
    } else if (kind === 'm249') {
      // slow, heavy thud with a long low tail
      this.burst(0.22, 1500, 0.3 * v, 1.1, pan, 'lowpass', 0.82);
      this.tone(92, 0.18, 0.2 * v, 'square', pan, 44);
      this.tone(70, 0.26, 0.12 * v, 'sine', pan, 34);
    } else if (kind === 'deagle') {
      // sharp, high report
      this.burst(0.3, 3400, 0.42 * v, 2.6, pan, 'highpass', 1.2);
      this.burst(0.16, 1800, 0.22 * v, 1.6, pan);
      this.tone(105, 0.2, 0.24 * v, 'sawtooth', pan, 55);
    } else if (kind === 'awp') {
      // deep boom with a tail
      this.burst(0.45, 1200, 0.5 * v, 1.4, pan, 'lowpass', 0.7);
      this.tone(64, 0.42, 0.3 * v, 'triangle', pan, 28);
      this.tone(120, 0.16, 0.14 * v, 'square', pan, 50);
    } else {
      // knife: air swipe
      this.burst(0.16, 1800, 0.16 * v, 3.4, pan, 'bandpass', 1.6);
      this.tone(520, 0.09, 0.05 * v, 'sine', pan, 260);
    }
  }

  bolt(): void {
    this.burst(0.06, 3600, 0.12, 3);
    window.setTimeout(() => this.burst(0.05, 2400, 0.1, 3), 260);
  }

  click(): void {
    this.burst(0.05, 4200, 0.1, 3);
  }

  /** Empty magazine feedback. */
  dry(): void {
    this.burst(0.03, 3200, 0.09, 4);
    this.tone(180, 0.04, 0.04, 'square');
  }

  reload(stage = 0, kind: SoundKind = 'ak'): void {
    if (kind === 'm249') {
      this.burst(0.08, 1400, 0.12, 1.6);
      if (stage === 2) this.tone(120, 0.12, 0.1, 'square');
      return;
    }
    if (kind === 'awp') {
      this.burst(0.07, 2600, 0.12, 3);
      if (stage === 2) this.burst(0.05, 3600, 0.1, 4);
      return;
    }
    this.burst(0.06, stage === 0 ? 1700 : 2900, 0.09, 3);
    if (stage === 2) this.burst(0.04, 3600, 0.08, 4);
  }

  impact(material: ImpactMaterial, volume = 1, pan = 0): void {
    const v = Math.max(0, Math.min(1, volume));
    if (material === 'wood') {
      this.burst(0.09, 900, 0.13 * v, 1.2, pan);
      this.tone(210, 0.06, 0.05 * v, 'triangle', pan, 90);
    } else if (material === 'metal') {
      this.burst(0.16, 5200, 0.1 * v, 4, pan, 'bandpass', 1.3);
      this.tone(1600, 0.14, 0.05 * v, 'sine', pan, 900);
    } else if (material === 'ground') {
      this.burst(0.1, 620, 0.1 * v, 1, pan);
    } else {
      this.burst(0.1, 1900, 0.12 * v, 1.6, pan);
      this.tone(320, 0.05, 0.03 * v, 'triangle', pan, 140);
    }
  }

  hit(): void {
    this.tone(320, 0.08, 0.13);
  }

  headshot(): void {
    this.tone(880, 0.09, 0.1, 'sine');
    this.tone(1320, 0.07, 0.06, 'sine');
  }

  death(): void {
    this.tone(80, 0.35, 0.16);
    this.burst(0.2, 700, 0.1, 1);
  }

  footstep(running: boolean): void {
    this.burst(0.055, running ? 900 : 640, running ? 0.07 : 0.045, 1.6);
  }

  land(): void {
    this.burst(0.09, 520, 0.09, 1.2);
    this.tone(90, 0.09, 0.08);
  }

  jump(): void {
    this.burst(0.05, 1100, 0.045, 1.4);
  }

  ui(): void {
    this.burst(0.04, 3000, 0.07, 3);
    this.tone(520, 0.05, 0.04, 'square');
  }

  roundStart(): void {
    this.tone(320, 0.18, 0.09, 'square');
    window.setTimeout(() => this.tone(480, 0.22, 0.08, 'square'), 130);
  }

  roundEnd(): void {
    this.tone(420, 0.5, 0.09, 'sine');
    window.setTimeout(() => this.tone(300, 0.6, 0.08, 'sine'), 170);
  }

  startAmbient(indoor: boolean): void {
    this.unlock();
    if (!this.ctx || !this.noise || !this.ambBus) return;
    this.stopAmbient();
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = indoor ? 320 : 700;
    const gain = this.ctx.createGain();
    gain.gain.value = indoor ? 0.35 : 0.22;
    src.connect(filt).connect(gain).connect(this.ambBus);
    src.start(t);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = indoor ? 58 : 42;
    const og = this.ctx.createGain();
    og.gain.value = indoor ? 0.05 : 0.03;
    osc.connect(og).connect(this.ambBus);
    osc.start(t);

    this.ambientNodes.push({ src, osc });
  }

  stopAmbient(): void {
    for (const n of this.ambientNodes) {
      try {
        n.src.stop();
        n.osc.stop();
      } catch {
        /* already stopped */
      }
    }
    this.ambientNodes = [];
  }
}
