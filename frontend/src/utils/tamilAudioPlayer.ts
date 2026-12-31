import { speakflowApi } from '../services/api';

export type TamilSpeed = 'slow' | 'normal' | 'fast';
export type TamilPlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused';

export interface TamilPlaybackSnapshot {
  activeItemId: string | null;
  status: TamilPlaybackStatus;
}

type Listener = (snapshot: TamilPlaybackSnapshot) => void;

// Shortest valid silent WAV used to unlock HTMLAudioElement inside Safari click gestures
const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const MAX_CACHED_CLIPS = 150;

class TamilAudioManager {
  private activeItemId: string | null = null;
  private status: TamilPlaybackStatus = 'idle';
  private requestSeq = 0;
  private mode: 'html' | 'webaudio' | 'speech' | null = null;
  private listeners = new Set<Listener>();

  // Client-side clip cache (keyed by `${speed}:${normalizedText}`)
  private cache = new Map<string, { blob: Blob; url: string }>();

  // HTMLAudioElement playback state
  private audioEl: HTMLAudioElement | null = null;
  private audioUnlocked = false;

  // Web Audio API fallback state (handles strict Safari async play policies)
  private audioCtx: AudioContext | null = null;
  private webAudioBuffer: AudioBuffer | null = null;
  private webAudioSource: AudioBufferSourceNode | null = null;
  private webAudioStartedAt = 0;
  private webAudioOffset = 0;

  // Browser speechSynthesis fallback state
  private speechText = '';
  private speechSpeed: TamilSpeed = 'normal';

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): TamilPlaybackSnapshot {
    return { activeItemId: this.activeItemId, status: this.status };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  private normalizeText(raw: string): string {
    return raw.trim().replace(/\s+/g, ' ');
  }

  private cacheGet(key: string) {
    const hit = this.cache.get(key);
    if (!hit) return undefined;
    this.cache.delete(key);
    this.cache.set(key, hit);
    return hit;
  }

  private cacheSet(key: string, blob: Blob) {
    const mp3Blob = blob.type === 'audio/mpeg' ? blob : new Blob([blob], { type: 'audio/mpeg' });
    const url = URL.createObjectURL(mp3Blob);
    if (this.cache.has(key)) {
      const old = this.cache.get(key);
      if (old) URL.revokeObjectURL(old.url);
      this.cache.delete(key);
    }
    this.cache.set(key, { blob: mp3Blob, url });
    while (this.cache.size > MAX_CACHED_CLIPS) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      const old = this.cache.get(oldestKey);
      if (old) URL.revokeObjectURL(old.url);
      this.cache.delete(oldestKey);
    }
    return { blob: mp3Blob, url };
  }

  private ensureUnlockedInsideGesture() {
    if (typeof window === 'undefined') return;
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = 'auto';
    }
    if (!this.audioUnlocked) {
      try {
        this.audioEl.src = SILENT_UNLOCK_WAV;
        void this.audioEl.play().catch(() => undefined);
        this.audioEl.pause();
        this.audioUnlocked = true;
      } catch {
        // Ignore gesture-unlock fallback failures cleanly
      }
    }
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtxCtor) {
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtxCtor();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => undefined);
      }
    }
  }

  private teardownActiveMedia() {
    if (this.audioEl) {
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
      this.audioEl.pause();
      try {
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore when no media loaded yet
      }
    }
    if (this.webAudioSource) {
      this.webAudioSource.onended = null;
      try {
        this.webAudioSource.stop();
      } catch {
        // Ignore already stopped nodes
      }
      this.webAudioSource.disconnect();
      this.webAudioSource = null;
    }
    this.webAudioBuffer = null;
    this.webAudioOffset = 0;
    this.webAudioStartedAt = 0;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.mode = null;
  }

  stop(itemId?: string) {
    if (itemId && this.activeItemId !== itemId) return;
    this.requestSeq += 1;
    this.teardownActiveMedia();
    this.activeItemId = null;
    this.status = 'idle';
    this.emit();
  }

  pause(itemId: string) {
    if (this.activeItemId !== itemId || this.status !== 'playing') return;

    if (this.mode === 'html' && this.audioEl) {
      this.audioEl.pause();
      this.status = 'paused';
      this.emit();
      return;
    }

    if (this.mode === 'webaudio' && this.audioCtx && this.webAudioSource) {
      this.webAudioOffset += Math.max(0, this.audioCtx.currentTime - this.webAudioStartedAt);
      this.webAudioSource.onended = null;
      try {
        this.webAudioSource.stop();
      } catch {
        // Ignore
      }
      this.webAudioSource.disconnect();
      this.webAudioSource = null;
      this.status = 'paused';
      this.emit();
      return;
    }

    if (this.mode === 'speech' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.pause();
      this.status = 'paused';
      this.emit();
    }
  }

  resume(itemId: string, onError?: (message: string) => void) {
    if (this.activeItemId !== itemId || this.status !== 'paused') return;

    if (this.mode === 'html' && this.audioEl) {
      void this.audioEl
        .play()
        .then(() => {
          this.status = 'playing';
          this.emit();
        })
        .catch(() => {
          this.stop();
          onError?.('Unable to resume Tamil audio playback.');
        });
      return;
    }

    if (this.mode === 'webaudio' && this.audioCtx && this.webAudioBuffer) {
      this.startWebAudioFromOffset(itemId, this.webAudioOffset, onError);
      return;
    }

    if (this.mode === 'speech' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.resume();
      this.status = 'playing';
      this.emit();
    }
  }

  async replay(
    itemId: string,
    rawText: string,
    speed: TamilSpeed = 'normal',
    onError?: (message: string) => void
  ) {
    await this.play(itemId, rawText, speed, onError, true);
  }

  async play(
    itemId: string,
    rawText: string,
    speed: TamilSpeed = 'normal',
    onError?: (message: string) => void,
    forceRestart = false
  ) {
    const cleanText = this.normalizeText(rawText);
    if (!cleanText) return;

    if (!forceRestart && this.activeItemId === itemId && this.status === 'paused') {
      this.resume(itemId, onError);
      return;
    }

    const seq = ++this.requestSeq;
    this.ensureUnlockedInsideGesture();
    this.teardownActiveMedia();

    this.activeItemId = itemId;
    const cacheKey = `${speed}:${cleanText}`;
    let entry = this.cacheGet(cacheKey);

    if (!entry) {
      this.status = 'loading';
      this.emit();
      try {
        const blob = await speakflowApi.synthesizeTamilSpeech(cleanText, speed);
        if (seq !== this.requestSeq) return;
        entry = this.cacheSet(cacheKey, blob);
      } catch {
        if (seq !== this.requestSeq) return;
        const ok = this.tryBrowserTamilSpeech(itemId, seq, cleanText, speed, onError);
        if (!ok) {
          this.stop();
          onError?.(
            'Tamil voice could not be loaded right now. Please check your connection and try again.'
          );
        }
        return;
      }
    }

    if (seq !== this.requestSeq) return;

    const playedHtml = await this.tryHtmlAudio(itemId, seq, entry.url);
    if (playedHtml || seq !== this.requestSeq) return;

    const playedWebAudio = await this.tryWebAudio(itemId, seq, entry.blob, onError);
    if (playedWebAudio || seq !== this.requestSeq) return;

    const playedSpeech = this.tryBrowserTamilSpeech(itemId, seq, cleanText, speed, onError);
    if (!playedSpeech && seq === this.requestSeq) {
      this.stop();
      onError?.('Unable to play Tamil audio in this browser.');
    }
  }

  private async tryHtmlAudio(itemId: string, seq: number, objectUrl: string): Promise<boolean> {
    if (!this.audioEl) return false;
    try {
      const audio = this.audioEl;
      audio.src = objectUrl;
      audio.currentTime = 0;
      audio.onended = () => {
        if (seq === this.requestSeq && this.activeItemId === itemId) {
          this.stop();
        }
      };
      audio.onerror = () => {
        if (seq === this.requestSeq && this.activeItemId === itemId) {
          this.stop();
        }
      };
      this.mode = 'html';
      await audio.play();
      if (seq !== this.requestSeq) {
        audio.pause();
        return true;
      }
      this.status = 'playing';
      this.emit();
      return true;
    } catch {
      return false;
    }
  }

  private async tryWebAudio(
    itemId: string,
    seq: number,
    blob: Blob,
    onError?: (message: string) => void
  ): Promise<boolean> {
    if (!this.audioCtx) return false;
    try {
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      const arr = await blob.arrayBuffer();
      const buffer = await this.audioCtx.decodeAudioData(arr.slice(0));
      if (seq !== this.requestSeq) return true;
      this.webAudioBuffer = buffer;
      this.webAudioOffset = 0;
      this.mode = 'webaudio';
      this.startWebAudioFromOffset(itemId, 0, onError);
      return true;
    } catch {
      return false;
    }
  }

  private startWebAudioFromOffset(
    itemId: string,
    offset: number,
    onError?: (message: string) => void
  ) {
    if (!this.audioCtx || !this.webAudioBuffer) {
      this.stop();
      onError?.('Unable to play Tamil audio.');
      return;
    }
    const seq = this.requestSeq;
    const source = this.audioCtx.createBufferSource();
    source.buffer = this.webAudioBuffer;
    source.connect(this.audioCtx.destination);
    source.onended = () => {
      if (
        seq === this.requestSeq &&
        this.activeItemId === itemId &&
        this.status === 'playing' &&
        this.webAudioSource === source
      ) {
        this.stop();
      }
    };
    this.webAudioSource = source;
    this.webAudioStartedAt = this.audioCtx.currentTime;
    this.webAudioOffset = offset;
    source.start(0, Math.min(offset, Math.max(0, this.webAudioBuffer.duration - 0.05)));
    this.status = 'playing';
    this.emit();
  }

  private tryBrowserTamilSpeech(
    itemId: string,
    seq: number,
    text: string,
    speed: TamilSpeed,
    onError?: (message: string) => void
  ): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    const voices = window.speechSynthesis.getVoices();
    const tamilVoice =
      voices.find((v) => v.lang.toLowerCase() === 'ta-in') ||
      voices.find((v) => v.lang.toLowerCase().startsWith('ta'));

    // Require an actual Tamil voice so English voices don't spell out Tamil garbled
    if (!tamilVoice && voices.length > 0) {
      return false;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ta-IN';
      if (tamilVoice) utterance.voice = tamilVoice;
      utterance.rate = speed === 'slow' ? 0.78 : speed === 'fast' ? 1.05 : 0.9;
      utterance.onend = () => {
        if (seq === this.requestSeq && this.activeItemId === itemId) {
          this.stop();
        }
      };
      utterance.onerror = () => {
        if (seq === this.requestSeq && this.activeItemId === itemId) {
          this.stop();
          onError?.('Tamil browser voice could not play this text.');
        }
      };
      this.mode = 'speech';
      this.speechText = text;
      this.speechSpeed = speed;
      window.speechSynthesis.speak(utterance);
      this.status = 'playing';
      this.emit();
      return true;
    } catch {
      return false;
    }
  }

  getActiveTextSummary(): { text: string; speed: TamilSpeed } {
    return { text: this.speechText, speed: this.speechSpeed };
  }
}

export const tamilAudioManager = new TamilAudioManager();
