type PresetKey = 'midnight-pulse' | 'solar-drift' | 'glass-horizon';

const PRESET_SCALES: Record<PresetKey, {bpm: number; root: number; notes: number[]; wave: OscillatorType}> = {
  'midnight-pulse': {
    bpm: 108,
    root: 110,
    notes: [220, 261.63, 329.63, 392.0, 440, 329.63, 293.66, 261.63],
    wave: 'triangle',
  },
  'solar-drift': {
    bpm: 84,
    root: 130.81,
    notes: [261.63, 329.63, 392.0, 493.88, 523.25, 392.0, 329.63, 293.66],
    wave: 'sine',
  },
  'glass-horizon': {
    bpm: 96,
    root: 98,
    notes: [196, 246.94, 293.66, 369.99, 392.0, 329.63, 293.66, 246.94],
    wave: 'triangle',
  },
};

class LanAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private ringTimer: number | null = null;
  private synthTimer: number | null = null;
  private activePreset: PresetKey | null = null;
  private stepIndex = 0;
  private volume = 0.65;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public startBuiltInTrack(preset: PresetKey, startPositionSec = 0) {
    this.stopBuiltInTrack();
    const ctx = this.ensureContext();
    const cfg = PRESET_SCALES[preset];
    this.activePreset = preset;
    const stepMs = Math.round((60 / cfg.bpm / 2) * 1000);
    this.stepIndex = Math.floor((startPositionSec * 1000) / stepMs) % cfg.notes.length;

    const triggerNote = () => {
      if (!this.ctx || !this.masterGain || !this.activePreset) return;
      const now = this.ctx.currentTime;
      const freq = cfg.notes[this.stepIndex % cfg.notes.length];

      // Lead arpeggio voice
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      osc.type = cfg.wave;
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + stepMs / 1000);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (stepMs / 1000) * 1.4);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + (stepMs / 1000) * 1.45);

      // Warm sub-bass pulse on every 4th step
      if (this.stepIndex % 4 === 0) {
        const bass = this.ctx.createOscillator();
        const bassGain = this.ctx.createGain();
        bass.type = 'sine';
        bass.frequency.setValueAtTime(cfg.root, now);
        bassGain.gain.setValueAtTime(0.0001, now);
        bassGain.gain.linearRampToValueAtTime(0.22, now + 0.04);
        bassGain.gain.exponentialRampToValueAtTime(0.0001, now + (stepMs / 1000) * 3.2);
        bass.connect(bassGain);
        bassGain.connect(this.masterGain);
        bass.start(now);
        bass.stop(now + (stepMs / 1000) * 3.3);
      }

      this.stepIndex = (this.stepIndex + 1) % cfg.notes.length;
    };

    if (ctx.state === 'running' || ctx.state === 'suspended') {
      triggerNote();
      this.synthTimer = window.setInterval(triggerNote, stepMs);
    }
  }

  public stopBuiltInTrack() {
    if (this.synthTimer !== null) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    this.activePreset = null;
  }

  public getFrequencyBars(count = 24): number[] {
    if (!this.analyser) {
      return Array.from({length: count}, () => 4);
    }
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      const idx = Math.floor((i / count) * data.length);
      out.push(Math.max(4, Math.round((data[idx] / 255) * 100)));
    }
    return out;
  }

  public startRingtone() {
    this.stopRingtone();
    const playPulse = () => {
      try {
        const ctx = this.ensureContext();
        const now = ctx.currentTime;
        [523.25, 659.25].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.16);
          gain.gain.setValueAtTime(0.0001, now + i * 0.16);
          gain.gain.linearRampToValueAtTime(0.16, now + i * 0.16 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.25);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + i * 0.16);
          osc.stop(now + i * 0.16 + 0.28);
        });
      } catch {
        // Autoplay restriction before interaction
      }
    };
    playPulse();
    this.ringTimer = window.setInterval(playPulse, 1800);
  }

  public stopRingtone() {
    if (this.ringTimer !== null) {
      clearInterval(this.ringTimer);
      this.ringTimer = null;
    }
  }

  public playChime() {
    try {
      const ctx = this.ensureContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.1, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    } catch {
      // Ignore if audio context locked
    }
  }
}

export const audioEngine = new LanAudioEngine();
