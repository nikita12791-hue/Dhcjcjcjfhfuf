// Procedural Web Audio synthesizer for Night Club DJ set (4 tracks), Street Musicians, Fireworks, Siren, Spray & Snowballs

export const MUSICIAN_TRACKS = [
  { id: 0, label: 'Щедрик · Колядка' },
  { id: 1, label: 'Зимний джаз-вальс' },
  { id: 2, label: 'Бандура на Подоле' },
] as const;

export const CLUB_DJ_TRACKS = [
  { id: 0, label: 'House Vibe', bpm: 124, bass: [55, 55, 65.4, 73.4, 61.7, 55, 49, 65.4], filter: 780 },
  { id: 1, label: 'Kyiv Techno', bpm: 132, bass: [46.2, 46.2, 46.2, 55, 46.2, 46.2, 61.7, 55], filter: 1050 },
  { id: 2, label: 'Sunset Synthwave', bpm: 112, bass: [65.4, 73.4, 82.4, 98, 82.4, 73.4, 65.4, 58.3], filter: 620 },
  { id: 3, label: 'Deep Bass Podil', bpm: 120, bass: [41.2, 41.2, 49, 55, 41.2, 61.7, 55, 49], filter: 480 },
] as const;

const SHCHEDRYK_NOTES = [
  440, 415.3, 440, 329.6, 440, 415.3, 440, 329.6,
  493.9, 440, 415.3, 329.6, 392, 349.2, 329.6, 293.7,
];
const JAZZ_WALTZ_NOTES = [
  329.6, 392, 493.9, 523.3, 493.9, 392,
  293.7, 349.2, 440, 493.9, 440, 349.2,
];
const BANDURA_NOTES = [
  220, 261.6, 329.6, 392, 440, 392, 329.6, 261.6,
  246.9, 293.7, 349.2, 440, 523.3, 440, 349.2, 293.7,
];

class KyivLiveAudio {
  private ctx: AudioContext | null = null;
  private beatAccum = 0;
  private beatStep = 0;
  private musicianAccum = 0;
  private musicianStep = 0;
  private sirenAccum = 0;
  private sirenHigh = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public updateClubBeat(dt: number, enabled: boolean, volume: number, trackIdx = 0) {
    if (!enabled || volume <= 0.02) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const track = CLUB_DJ_TRACKS[trackIdx % CLUB_DJ_TRACKS.length];
    const stepDur = 60 / track.bpm / 2; // 8th note
    this.beatAccum += dt;
    if (this.beatAccum < stepDur) return;
    this.beatAccum -= stepDur;

    const now = ctx.currentTime;
    const step = this.beatStep % 16;
    this.beatStep += 1;

    // Punchy kick
    if (step % 2 === 0 || (trackIdx === 1 && step % 4 === 3)) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(trackIdx === 1 ? 148 : 125, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);
      gain.gain.setValueAtTime(0.24 * volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    // Offbeat crisp hi-hat
    if (step % 2 === 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(5800 + (step % 3) * 900, now);
      gain.gain.setValueAtTime(0.025 * volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    }

    // Synth bassline
    const f = track.bass[Math.floor(step / 2) % track.bass.length];
    const synth = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const sGain = ctx.createGain();
    synth.type = trackIdx === 2 ? 'triangle' : 'sawtooth';
    synth.frequency.setValueAtTime(f * (step % 2 === 1 && trackIdx !== 3 ? 2 : 1), now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(step % 4 === 0 ? track.filter : track.filter * 0.56, now);
    sGain.gain.setValueAtTime(0.08 * volume, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 0.9);
    synth.connect(filter).connect(sGain).connect(ctx.destination);
    synth.start(now);
    synth.stop(now + stepDur * 0.95);

    // Synthwave sparkle lead chord
    if (trackIdx === 2 && step % 4 === 0) {
      const lead = ctx.createOscillator();
      const lGain = ctx.createGain();
      lead.type = 'sine';
      lead.frequency.setValueAtTime(f * 4, now);
      lGain.gain.setValueAtTime(0.036 * volume, now);
      lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      lead.connect(lGain).connect(ctx.destination);
      lead.start(now);
      lead.stop(now + 0.45);
    }
  }

  public updateMusician(dt: number, enabled: boolean, trackIdx: number, volume: number) {
    if (!enabled || volume <= 0.02) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    this.musicianAccum += dt;
    const notes =
      trackIdx === 1 ? JAZZ_WALTZ_NOTES : trackIdx === 2 ? BANDURA_NOTES : SHCHEDRYK_NOTES;
    const stepDur = trackIdx === 1 ? 0.34 : trackIdx === 2 ? 0.28 : 0.25;
    if (this.musicianAccum < stepDur) return;
    this.musicianAccum -= stepDur;

    const now = ctx.currentTime;
    const freq = notes[this.musicianStep % notes.length];
    this.musicianStep += 1;

    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = trackIdx === 2 ? 'triangle' : trackIdx === 1 ? 'sine' : 'triangle';
    harm.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    harm.frequency.setValueAtTime(freq * (trackIdx === 2 ? 2.0 : 1.5), now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095 * volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.65);

    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(trackIdx === 2 ? 0.04 * volume : 0.018 * volume, now);
    hGain.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.1);

    osc.connect(gain).connect(ctx.destination);
    harm.connect(hGain).connect(ctx.destination);
    osc.start(now);
    harm.start(now);
    osc.stop(now + stepDur * 1.7);
    harm.stop(now + stepDur * 1.2);
  }

  public updateSiren(dt: number, active: boolean, volume: number) {
    if (!active || volume <= 0.02) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    this.sirenAccum += dt;
    if (this.sirenAccum < 0.38) return;
    this.sirenAccum = 0;
    this.sirenHigh = !this.sirenHigh;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.sirenHigh ? 860 : 620, now);
    gain.gain.setValueAtTime(0.032 * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playFireworkBurst(intensity = 0.65) {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.35);
    gain.gain.setValueAtTime(0.18 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.44);

    const len = Math.floor(ctx.sampleRate * 0.28);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 2.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2600, now);
    filter.Q.value = 0.8;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11 * intensity, now);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(now);
  }

  public playSnowballPop() {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playSprayHiss() {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.35);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(3600, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
  }
}

export const kyivLiveAudio = new KyivLiveAudio();
