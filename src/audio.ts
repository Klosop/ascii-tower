// Procedural 8-bit / chiptune Web Audio engine for Ascent.
// Zero AudioContext allocation occurs until unlock() is called from a user gesture.

export type MusicMood = 'menu' | 'dungeon' | 'safe' | 'silent';

const STORAGE_MUSIC_KEY = 'ascent_music';
const STORAGE_SFX_KEY = 'ascent_sfx';

const MASTER_VOLUME = 0.35;
const MUSIC_VOLUME = 0.38;
const SFX_VOLUME = 0.85;
const MAX_SFX_VOICES = 14;

const LOOKAHEAD_SEC = 0.12;
const SCHEDULER_INTERVAL_MS = 35;

// Note frequencies (Hz) — D minor / Dorian palette
const N = {
  D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.00, A2: 110.00, Bb2: 116.54, C3: 130.81,
  D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, Bb3: 233.08, B3: 246.94, C4: 261.63,
  D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, Bb4: 466.16, B4: 493.88, C5: 523.25,
  D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00,
} as const;

// 64-step (4-bar, 16th-note) dungeon lead (0 = rest)
const DUNGEON_LEAD: number[] = [
  // Bar 1 (Dm)
  N.D4, 0, N.F4, 0, N.A4, 0, N.G4, N.F4, N.E4, 0, N.F4, 0, N.D4, 0, 0, 0,
  // Bar 2 (Bb -> C)
  N.Bb4, 0, N.A4, 0, N.G4, 0, N.F4, 0, N.E4, 0, N.G4, 0, N.C5, 0, N.A4, 0,
  // Bar 3 (Gm -> Dm)
  N.G4, 0, N.Bb4, 0, N.D5, 0, N.C5, N.Bb4, N.A4, 0, N.G4, 0, N.F4, 0, N.E4, 0,
  // Bar 4 (A7 -> Dm turnaround)
  N.E4, 0, N.G4, 0, N.A4, 0, N.G4, 0, N.F4, 0, N.E4, 0, N.D4, 0, 0, 0,
];

// 64-step dungeon bass
const DUNGEON_BASS: number[] = [
  // Bar 1 (Dm)
  N.D2, 0, N.D3, 0, N.D2, 0, N.D3, 0, N.D2, 0, N.A2, 0, N.D2, 0, N.C3, 0,
  // Bar 2 (Bb -> C)
  N.Bb2, 0, N.F2, 0, N.Bb2, 0, N.F2, 0, N.C3, 0, N.G2, 0, N.C3, 0, N.G2, 0,
  // Bar 3 (Gm -> Dm)
  N.G2, 0, N.D3, 0, N.G2, 0, N.D3, 0, N.D2, 0, N.A2, 0, N.F2, 0, N.A2, 0,
  // Bar 4 (A -> Dm)
  N.A2, 0, N.E2, 0, N.A2, 0, N.G2, 0, N.F2, 0, N.E2, 0, N.D2, 0, N.A2, 0,
];

// High-tension 16th arp layered in when fire gets close
const DUNGEON_ARP: number[] = [
  N.D5, N.A4, N.F4, N.A4, N.D5, N.A4, N.F4, N.A4, N.D5, N.A4, N.F4, N.A4, N.D5, N.A4, N.F4, N.A4,
  N.D5, N.Bb4, N.F4, N.Bb4, N.D5, N.Bb4, N.F4, N.Bb4, N.E5, N.C5, N.G4, N.C5, N.E5, N.C5, N.G4, N.C5,
  N.D5, N.Bb4, N.G4, N.Bb4, N.D5, N.Bb4, N.G4, N.Bb4, N.D5, N.A4, N.F4, N.A4, N.D5, N.A4, N.F4, N.A4,
  N.E5, N.A4, N.G4, N.A4, N.E5, N.A4, N.G4, N.A4, N.F5, N.D5, N.A4, N.F4, N.D5, N.A4, N.F4, N.A4,
];

// 32-step calmer safe-zone / shop melody & bass (warm Dorian / Fmaj7 feel)
const SAFE_LEAD: number[] = [
  N.F4, 0, N.A4, 0, N.C5, 0, N.A4, 0, N.G4, 0, N.A4, 0, N.F4, 0, 0, 0,
  N.E4, 0, N.G4, 0, N.C5, 0, N.B4, 0, N.A4, 0, N.G4, 0, N.A4, 0, 0, 0,
];

const SAFE_BASS: number[] = [
  N.F2, 0, 0, 0, N.C3, 0, 0, 0, N.D2, 0, 0, 0, N.A2, 0, 0, 0,
  N.C3, 0, 0, 0, N.G2, 0, 0, 0, N.D2, 0, 0, 0, N.A2, 0, 0, 0,
];

// 32-step sparse atmospheric menu loop
const MENU_ARP: number[] = [
  N.D4, 0, N.A4, 0, N.F4, 0, 0, 0, N.E4, 0, N.A4, 0, N.G4, 0, 0, 0,
  N.F4, 0, N.C5, 0, N.A4, 0, 0, 0, N.E4, 0, N.G4, 0, N.D4, 0, 0, 0,
];

const MENU_BASS: number[] = [
  N.D2, 0, 0, 0, 0, 0, N.A2, 0, N.D2, 0, 0, 0, 0, 0, N.C3, 0,
  N.Bb2, 0, 0, 0, 0, 0, N.F2, 0, N.A2, 0, 0, 0, 0, 0, N.E2, 0,
];

function readStorageBool(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === 'off' || val === 'false' || val === '0') return false;
    if (val === 'on' || val === 'true' || val === '1') return true;
  } catch {
    // Ignore storage errors (private mode / blocked storage)
  }
  return fallback;
}

function writeStorageBool(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? 'on' : 'off');
  } catch {
    // Ignore storage errors
  }
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private musicEnabled: boolean = readStorageBool(STORAGE_MUSIC_KEY, true);
  private sfxEnabled: boolean = readStorageBool(STORAGE_SFX_KEY, true);

  private mood: MusicMood = 'menu';
  private fireProximity = 0; // 0 (far) .. 1 (adjacent/on fire)
  private schedulerId: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;

  private activeVoices = 0;
  private lastFireTickTime = 0;

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  public isUnlocked(): boolean {
    return this.ctx !== null;
  }

  /**
   * Must only be called from a user gesture (keydown, touchstart, mousedown, click).
   * Lazily initializes AudioContext and starts the lookahead music scheduler.
   */
  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.12;

        const master = ctx.createGain();
        master.gain.value = MASTER_VOLUME;

        const music = ctx.createGain();
        music.gain.value = this.musicEnabled ? MUSIC_VOLUME : 0;

        const musicFilter = ctx.createBiquadFilter();
        musicFilter.type = 'lowpass';
        musicFilter.frequency.value = 2400;
        musicFilter.Q.value = 0.7;

        const sfx = ctx.createGain();
        sfx.gain.value = this.sfxEnabled ? SFX_VOLUME : 0;

        musicFilter.connect(music);
        music.connect(compressor);
        sfx.connect(compressor);
        compressor.connect(master);
        master.connect(ctx.destination);

        this.ctx = ctx;
        this.musicGain = music;
        this.musicFilter = musicFilter;
        this.sfxGain = sfx;
        this.noiseBuffer = this.createNoiseBuffer(ctx);
      } catch {
        return;
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (this.musicEnabled && this.mood !== 'silent') {
      this.startMusicScheduler();
    }
  }

  public toggleMusic(): boolean {
    this.musicEnabled = !this.musicEnabled;
    writeStorageBool(STORAGE_MUSIC_KEY, this.musicEnabled);
    if (this.ctx && this.musicGain) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(this.musicEnabled ? MUSIC_VOLUME : 0, now, 0.02);
    }
    if (this.musicEnabled && this.ctx && this.mood !== 'silent') {
      this.startMusicScheduler();
    } else if (!this.musicEnabled) {
      this.stopMusicScheduler();
    }
    return this.musicEnabled;
  }

  public toggleSfx(): boolean {
    this.sfxEnabled = !this.sfxEnabled;
    writeStorageBool(STORAGE_SFX_KEY, this.sfxEnabled);
    if (this.ctx && this.sfxGain) {
      const now = this.ctx.currentTime;
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(this.sfxEnabled ? SFX_VOLUME : 0, now, 0.01);
    }
    return this.sfxEnabled;
  }

  public setMusicState(mood: MusicMood, fireProximity = 0): void {
    const clampedProx = Math.max(0, Math.min(1, fireProximity));
    const moodChanged = mood !== this.mood;
    this.mood = mood;
    this.fireProximity = clampedProx;

    if (!this.ctx) return;

    if (mood === 'silent') {
      this.stopMusicScheduler();
      return;
    }

    if (moodChanged) {
      this.currentStep = 0;
    }

    if (this.musicEnabled) {
      this.startMusicScheduler();
    }
  }

  public destroy(): void {
    this.stopMusicScheduler();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.musicGain = null;
      this.musicFilter = null;
      this.sfxGain = null;
      this.noiseBuffer = null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate; // 1 second of white noise
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  // ── Lookahead Music Sequencer ──────────────────────────────────────────────

  private getCurrentBpm(): number {
    if (this.mood === 'safe') return 98;
    if (this.mood === 'menu') return 104;
    // Dungeon: 116 BPM rising smoothly to 132 BPM as fire approaches
    return 116 + Math.round(this.fireProximity * 16);
  }

  private startMusicScheduler(): void {
    if (!this.ctx || this.schedulerId !== null) return;
    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.schedulerId = window.setInterval(() => this.scheduleSteps(), SCHEDULER_INTERVAL_MS);
  }

  private stopMusicScheduler(): void {
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private scheduleSteps(): void {
    if (!this.ctx || !this.musicEnabled || this.mood === 'silent') return;
    if (this.ctx.state !== 'running') return;

    // Prevent catch-up burst if tab was backgrounded
    if (this.nextStepTime < this.ctx.currentTime - 0.25) {
      this.nextStepTime = this.ctx.currentTime + 0.04;
    }

    while (this.nextStepTime < this.ctx.currentTime + LOOKAHEAD_SEC) {
      this.playMusicStep(this.currentStep, this.nextStepTime);
      const stepDuration = 60 / this.getCurrentBpm() / 4; // 16th note
      this.nextStepTime += stepDuration;
      this.currentStep = (this.currentStep + 1) % 64;
    }
  }

  private playMusicStep(step: number, time: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const stepDur = 60 / this.getCurrentBpm() / 4;

    if (this.mood === 'menu') {
      const s = step % 32;
      const bass = MENU_BASS[s];
      if (bass) this.scheduleMusicTone('triangle', bass, stepDur * 3.2, 0.26, time);
      const arp = MENU_ARP[s];
      if (arp) this.scheduleMusicTone('square', arp, stepDur * 1.4, 0.08, time);
      return;
    }

    if (this.mood === 'safe') {
      const s = step % 32;
      const bass = SAFE_BASS[s];
      if (bass) this.scheduleMusicTone('triangle', bass, stepDur * 3.4, 0.28, time);
      const lead = SAFE_LEAD[s];
      if (lead) this.scheduleMusicTone('triangle', lead, stepDur * 1.8, 0.16, time);
      if (s % 4 === 0 && lead) {
        this.scheduleMusicTone('square', lead * 0.5, stepDur * 1.2, 0.05, time);
      }
      return;
    }

    // Dungeon mode (64-step loop)
    const bass = DUNGEON_BASS[step];
    if (bass) {
      this.scheduleMusicTone('triangle', bass, stepDur * 1.7, 0.34, time);
    }

    const lead = DUNGEON_LEAD[step];
    if (lead) {
      this.scheduleMusicTone('square', lead, stepDur * 1.45, 0.13, time);
    }

    // Extra tense arpeggio layer when fire is getting close
    if (this.fireProximity > 0.45) {
      const arpVol = 0.03 + (this.fireProximity - 0.45) * 0.09;
      const arpFreq = DUNGEON_ARP[step];
      if (arpFreq) {
        this.scheduleMusicTone('square', arpFreq, stepDur * 0.65, arpVol, time);
      }
    }

    // Simple 8-bit drums
    const beatPos = step % 16;
    if (beatPos === 0 || beatPos === 8 || (step >= 16 && beatPos === 10)) {
      this.scheduleMusicKick(time);
    }
    if (beatPos === 4 || beatPos === 12) {
      this.scheduleMusicSnare(time);
    }
    if (beatPos % 2 === 0 || this.fireProximity > 0.55) {
      this.scheduleMusicHat(time, beatPos % 2 === 0 ? 0.06 : 0.035);
    }
  }

  private scheduleMusicTone(
    type: OscillatorType,
    freq: number,
    duration: number,
    volume: number,
    time: number
  ): void {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + duration + 0.01);
  }

  private scheduleMusicKick(time: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.09);

    gain.gain.setValueAtTime(0.35, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.12);
  }

  private scheduleMusicSnare(time: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, time);
    filter.Q.value = 0.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.085);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.095);
  }

  private scheduleMusicHat(time: number, vol: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6500, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.03);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.035);
  }

  // ── Low-Level SFX Primitives (with voice cap) ──────────────────────────────

  private canSpawnSfx(): boolean {
    return !!(
      this.ctx &&
      this.sfxGain &&
      this.sfxEnabled &&
      this.ctx.state === 'running' &&
      this.activeVoices < MAX_SFX_VOICES
    );
  }

  private sfxTone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number,
    delay = 0
  ): void {
    if (!this.canSpawnSfx() || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.006, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    this.activeVoices++;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  private sfxNoise(
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    volume: number,
    delay = 0,
    q = 1
  ): void {
    if (!this.canSpawnSfx() || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.005, duration * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    this.activeVoices++;
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
    src.start(now);
    src.stop(now + duration + 0.015);
  }

  // ── Game Event SFX ─────────────────────────────────────────────────────────

  public playFootstep(): void {
    const pitch = 0.88 + Math.random() * 0.24;
    this.sfxNoise(0.032, 'bandpass', 520 * pitch, 240 * pitch, 0.09, 0, 1.4);
    this.sfxTone('triangle', 120 * pitch, 65 * pitch, 0.035, 0.08);
  }

  public playAttackHit(): void {
    this.sfxTone('square', 240, 85, 0.075, 0.24);
    this.sfxNoise(0.055, 'bandpass', 1100, 420, 0.22);
  }

  public playCritHit(): void {
    this.sfxTone('square', 320, 110, 0.08, 0.28);
    this.sfxTone('square', 660, 980, 0.09, 0.22, 0.03);
    this.sfxNoise(0.08, 'highpass', 1500, 700, 0.26);
  }

  public playEnemyDeath(): void {
    this.sfxNoise(0.16, 'lowpass', 1600, 180, 0.26);
    this.sfxTone('square', 340, 140, 0.07, 0.20, 0);
    this.sfxTone('square', 220, 70, 0.11, 0.20, 0.06);
  }

  public playPlayerHurt(isCrit = false): void {
    this.sfxTone('sawtooth', isCrit ? 190 : 160, 58, 0.14, isCrit ? 0.34 : 0.26);
    this.sfxNoise(0.09, 'lowpass', 900, 220, 0.22);
  }

  public playPlayerDeathFire(): void {
    // Roaring descending flame + ominous low burn out
    this.sfxNoise(0.75, 'bandpass', 1200, 140, 0.38, 0, 0.7);
    this.sfxTone('sawtooth', 260, 55, 0.55, 0.24, 0.05);
    this.sfxTone('triangle', 140, 38, 0.70, 0.26, 0.12);
  }

  public playPlayerDeathMauled(): void {
    // Harsh impact followed by tragic descending 8-bit game-over stinger
    this.sfxNoise(0.18, 'lowpass', 1400, 200, 0.34);
    const notes = [N.D4, N.C4, N.Bb3, N.A3, N.F3, N.D3];
    notes.forEach((freq, i) => {
      const dur = i === notes.length - 1 ? 0.38 : 0.11;
      this.sfxTone('square', freq, freq * 0.96, dur, 0.22, 0.06 + i * 0.11);
    });
  }

  public playChestOpen(): void {
    this.sfxTone('square', N.D4, N.D4, 0.07, 0.20, 0);
    this.sfxTone('square', N.F4, N.F4, 0.07, 0.20, 0.065);
    this.sfxTone('square', N.A4, N.A4, 0.13, 0.22, 0.13);
  }

  public playChestPurpleOpen(): void {
    const notes = [N.D4, N.F4, N.A4, N.D5, N.F5, N.A5];
    notes.forEach((freq, i) => {
      this.sfxTone('square', freq, freq, i === notes.length - 1 ? 0.18 : 0.06, 0.18, i * 0.048);
    });
    this.sfxTone('triangle', N.A5, N.D5, 0.16, 0.14, 0.22);
  }

  public playGoldPickup(): void {
    this.sfxTone('square', 987.77, 987.77, 0.055, 0.18, 0); // B5
    this.sfxTone('square', 1318.51, 1318.51, 0.11, 0.18, 0.055); // E6
  }

  public playEmeraldPickup(): void {
    this.sfxTone('triangle', N.A4, N.A4, 0.06, 0.22, 0);
    this.sfxTone('square', N.D5, N.D5, 0.06, 0.16, 0.05);
    this.sfxTone('square', N.A5, N.A5, 0.14, 0.18, 0.10);
  }

  public playPotionHeal(): void {
    const notes = [N.D4, N.E4, N.F4, N.A4, N.D5];
    notes.forEach((freq, i) => {
      this.sfxTone('triangle', freq, freq * 1.04, 0.075, 0.24, i * 0.045);
    });
  }

  public playPickaxeBreak(): void {
    // Metallic clink + rocky crumble
    this.sfxTone('square', 1100, 620, 0.045, 0.20, 0);
    this.sfxNoise(0.16, 'bandpass', 720, 180, 0.30, 0.025, 0.9);
    this.sfxTone('triangle', 140, 55, 0.12, 0.22, 0.03);
  }

  public playBoulderPush(): void {
    this.sfxNoise(0.14, 'lowpass', 360, 150, 0.24, 0, 1.2);
    this.sfxTone('triangle', 95, 58, 0.13, 0.20);
  }

  public playDash(): void {
    this.sfxNoise(0.12, 'bandpass', 600, 2400, 0.22, 0, 1.0);
    this.sfxTone('square', 320, 880, 0.10, 0.16);
  }

  public playKick(): void {
    this.sfxTone('triangle', 180, 48, 0.10, 0.34);
    this.sfxNoise(0.08, 'bandpass', 950, 300, 0.26);
  }

  public playBlocked(): void {
    this.sfxTone('triangle', 115, 70, 0.065, 0.20);
    this.sfxTone('square', 92, 68, 0.05, 0.11);
  }

  public playArcherCharge(): void {
    this.sfxTone('square', 520, 920, 0.10, 0.15);
  }

  public playArcherFire(): void {
    this.sfxTone('square', 1350, 260, 0.12, 0.22);
    this.sfxNoise(0.07, 'highpass', 2200, 800, 0.14);
  }

  public playShamanWarn(): void {
    this.sfxTone('square', 680, 860, 0.06, 0.14, 0);
    this.sfxTone('square', 860, 680, 0.07, 0.14, 0.065);
  }

  public playShamanStrike(): void {
    this.sfxNoise(0.24, 'bandpass', 2800, 260, 0.34, 0, 0.7);
    this.sfxTone('sawtooth', 920, 110, 0.18, 0.22);
  }

  public playSafeZoneReached(): void {
    this.sfxTone('triangle', N.F4, N.F4, 0.11, 0.22, 0);
    this.sfxTone('triangle', N.A4, N.A4, 0.11, 0.22, 0.08);
    this.sfxTone('triangle', N.C5, N.C5, 0.22, 0.24, 0.16);
  }

  public playShopBuy(): void {
    this.sfxTone('square', N.A4, N.A4, 0.06, 0.18, 0);
    this.sfxTone('square', N.C5, N.C5, 0.06, 0.18, 0.055);
    this.sfxTone('square', N.E5, N.E5, 0.12, 0.20, 0.11);
  }

  public playShopError(): void {
    this.sfxTone('square', 155, 130, 0.08, 0.20, 0);
    this.sfxTone('square', 130, 105, 0.11, 0.20, 0.09);
  }

  public playMenuMove(): void {
    this.sfxTone('square', 440, 520, 0.032, 0.11);
  }

  public playMenuSelect(): void {
    this.sfxTone('square', 520, 780, 0.055, 0.15);
  }

  /**
   * Low rumble when fire advances. Proximity is 0 (far) .. 1 (adjacent/engulfing).
   */
  public playFireTick(proximity: number): void {
    const now = performance.now();
    if (now - this.lastFireTickTime < 140) return; // Throttle during fast safe-zone catchup
    this.lastFireTickTime = now;

    const p = Math.max(0, Math.min(1, proximity));
    const vol = 0.07 + p * 0.24;
    this.sfxNoise(0.18, 'lowpass', 220 + p * 260, 90, vol, 0, 1.1);
    this.sfxTone('triangle', 68 + p * 22, 42, 0.16, vol * 0.65);
  }
}

export const audio = new AudioEngine();
