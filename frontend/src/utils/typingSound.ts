const TYPING_SOUND_STORAGE_KEY = 'speakflow_typing_sound_enabled';

class TypingSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayedAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
      this.noiseBuffer = null;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }

    if (!this.noiseBuffer && this.ctx) {
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * 0.032));
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        const decay = Math.pow(1 - i / length, 2.2);
        data[i] = (Math.random() * 2 - 1) * decay;
      }
      this.noiseBuffer = buffer;
    }

    return this.ctx;
  }

  /**
   * Plays a crisp, low-volume mechanical/soft keyboard sound for a single user keypress.
   */
  public playKeypress(key = ''): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastPlayedAt < 14) return;
    this.lastPlayedAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    try {
      const t = ctx.currentTime;
      const isSpace = key === ' ';
      const isSpecial = key === 'Backspace' || key === 'Enter';

      // Tactile transient click via bandpass-filtered short noise burst
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isSpace ? 1150 : isSpecial ? 920 : 2150, t);
      filter.Q.setValueAtTime(isSpace ? 1.4 : 2.1, t);

      const clickGain = ctx.createGain();
      const peakClick = isSpace ? 0.075 : 0.06;
      clickGain.gain.setValueAtTime(peakClick, t);
      clickGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.028);

      noise.connect(filter);
      filter.connect(clickGain);
      clickGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.032);

      // Subtle low body thock for realistic switch travel
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isSpace ? 125 : isSpecial ? 110 : 165, t);
      osc.frequency.exponentialRampToValueAtTime(60, t + 0.022);

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(isSpace ? 0.055 : 0.04, t);
      bodyGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.024);

      osc.connect(bodyGain);
      bodyGain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.026);
    } catch {
      // Fail silently if browser blocks audio playback
    }
  }
}

const typingSoundEngine = new TypingSoundEngine();

export function getTypingSoundPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(TYPING_SOUND_STORAGE_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function setTypingSoundPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TYPING_SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

export function playKeypressSound(key?: string): void {
  typingSoundEngine.playKeypress(key);
}
