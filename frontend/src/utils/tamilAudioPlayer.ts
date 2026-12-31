import { speakflowApi } from '../services/api';
import { extractOrderedSentences } from './sentenceSpeech';

export type SpeechLanguage = 'en' | 'ta';
export type SpeechSpeed = 'slow' | 'normal' | 'fast';
export type SpeechPlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused';

// Export legacy type aliases so existing imports remain 100% compatible
export type TamilSpeed = SpeechSpeed;
export type TamilPlaybackStatus = SpeechPlaybackStatus;

export interface SpeechPlaybackSnapshot {
  activeItemId: string | null;
  status: SpeechPlaybackStatus;
  currentSentenceIndex: number;
  totalSentences: number;
}

export type TamilPlaybackSnapshot = SpeechPlaybackSnapshot;

export interface PlaySpeechOptions {
  language?: SpeechLanguage;
  speed?: SpeechSpeed;
  orderedSentences?: boolean;
  onError?: (message: string) => void;
  forceRestart?: boolean;
}

type Listener = (snapshot: SpeechPlaybackSnapshot) => void;

const SILENT_UNLOCK_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const MAX_CACHED_CLIPS = 250;
const INTER_SENTENCE_PAUSE_MS = 180;
const TTS_BROWSER_CACHE_NAME = 'speakflow-tts-audio-v1';

// Pre-warm native browser voices immediately at load time so first spoken word has 0ms delay
let preloadedVoices: SpeechSynthesisVoice[] = [];
function refreshBrowserVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    const list = window.speechSynthesis.getVoices();
    if (list.length > 0) {
      preloadedVoices = list;
    }
    return preloadedVoices;
  } catch {
    return [];
  }
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshBrowserVoices();
  try {
    window.speechSynthesis.addEventListener('voiceschanged', refreshBrowserVoices);
  } catch {
    // Fallback for browsers without EventTarget on speechSynthesis
    window.speechSynthesis.onvoiceschanged = refreshBrowserVoices;
  }
}

function selectPreferredEnglishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (englishVoices.length === 0) return undefined;

  // Rank clear, natural English voices first
  const preferredMatchers: Array<(v: SpeechSynthesisVoice) => boolean> = [
    (v) => /natural|neural|google us english|samantha|ava|daniel|rishi|veena/i.test(v.name),
    (v) => v.lang.toLowerCase() === 'en-in',
    (v) => v.lang.toLowerCase() === 'en-us',
    (v) => v.lang.toLowerCase() === 'en-gb',
  ];

  for (const matcher of preferredMatchers) {
    const found = englishVoices.find(matcher);
    if (found) return found;
  }
  return englishVoices[0];
}

class SpeakFlowAudioManager {
  private activeItemId: string | null = null;
  private status: SpeechPlaybackStatus = 'idle';
  private requestSeq = 0;
  private mode: 'html' | 'webaudio' | 'speech' | null = null;
  private listeners = new Set<Listener>();

  private queue: string[] = [];
  private queueIndex = 0;
  private queueLanguage: SpeechLanguage = 'ta';
  private queueSpeed: SpeechSpeed = 'normal';
  private queueOnError?: (message: string) => void;
  private gapTimer: number | null = null;
  private activeUtterance: SpeechSynthesisUtterance | null = null;

  // Bounded client-side clip cache + in-flight request dedup
  private cache = new Map<string, { blob: Blob; url: string }>();
  private inflightFetches = new Map<string, Promise<{ blob: Blob; url: string }>>();

  private audioEl: HTMLAudioElement | null = null;
  private audioUnlocked = false;

  private audioCtx: AudioContext | null = null;
  private webAudioBuffer: AudioBuffer | null = null;
  private webAudioSource: AudioBufferSourceNode | null = null;
  private webAudioStartedAt = 0;
  private webAudioOffset = 0;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): SpeechPlaybackSnapshot {
    return {
      activeItemId: this.activeItemId,
      status: this.status,
      currentSentenceIndex: this.queueIndex,
      totalSentences: this.queue.length,
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  private normalizeText(raw: string): string {
    return raw.trim().replace(/\s+/g, ' ');
  }

  private cacheKey(text: string, language: SpeechLanguage, speed: SpeechSpeed): string {
    return `${language}:${speed}:${this.normalizeText(text)}`;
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

  private async readBrowserCacheStorage(key: string): Promise<Blob | null> {
    if (typeof window === 'undefined' || !('caches' in window)) return null;
    try {
      const store = await window.caches.open(TTS_BROWSER_CACHE_NAME);
      const reqUrl = `https://speakflow-tts-cache.local/${encodeURIComponent(key)}`;
      const res = await store.match(reqUrl);
      if (!res) return null;
      return await res.blob();
    } catch {
      return null;
    }
  }

  private async writeBrowserCacheStorage(key: string, blob: Blob): Promise<void> {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
      const store = await window.caches.open(TTS_BROWSER_CACHE_NAME);
      const reqUrl = `https://speakflow-tts-cache.local/${encodeURIComponent(key)}`;
      await store.put(
        reqUrl,
        new Response(blob, { headers: { 'Content-Type': 'audio/mpeg' } })
      );
    } catch {
      // Ignore browser storage limits cleanly
    }
  }

  private fetchAndCacheClip(
    chunkText: string,
    language: SpeechLanguage,
    speed: SpeechSpeed
  ): Promise<{ blob: Blob; url: string }> {
    const key = this.cacheKey(chunkText, language, speed);
    const memoryHit = this.cacheGet(key);
    if (memoryHit) return Promise.resolve(memoryHit);

    const existing = this.inflightFetches.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const persisted = await this.readBrowserCacheStorage(key);
      if (persisted && persisted.size > 0) {
        return this.cacheSet(key, persisted);
      }
      const blob = await speakflowApi.synthesizeSpeech(chunkText, language, speed);
      const stored = this.cacheSet(key, blob);
      void this.writeBrowserCacheStorage(key, stored.blob);
      return stored;
    })();

    this.inflightFetches.set(key, promise);
    void promise.finally(() => {
      if (this.inflightFetches.get(key) === promise) {
        this.inflightFetches.delete(key);
      }
    });
    return promise;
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
        const p = this.audioEl.play();
        if (p) {
          void p
            .then(() => {
              this.audioEl?.pause();
              this.audioUnlocked = true;
            })
            .catch(() => undefined);
        }
      } catch {
        // Ignore gesture unlock exceptions cleanly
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

  private clearGapTimer() {
    if (this.gapTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.gapTimer);
      this.gapTimer = null;
    }
  }

  private teardownActiveMedia() {
    this.clearGapTimer();
    if (this.activeUtterance) {
      this.activeUtterance.onend = null;
      this.activeUtterance.onerror = null;
      this.activeUtterance = null;
    }
    if (this.audioEl) {
      this.audioEl.onended = null;
      this.audioEl.onerror = null;
      this.audioEl.pause();
      try {
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore when unloaded
      }
    }
    if (this.webAudioSource) {
      this.webAudioSource.onended = null;
      try {
        this.webAudioSource.stop();
      } catch {
        // Ignore
      }
      this.webAudioSource.disconnect();
      this.webAudioSource = null;
    }
    this.webAudioBuffer = null;
    this.webAudioOffset = 0;
    this.webAudioStartedAt = 0;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
    this.mode = null;
  }

  stop(itemId?: string) {
    if (itemId && this.activeItemId !== itemId) return;
    this.requestSeq += 1;
    this.teardownActiveMedia();
    this.activeItemId = null;
    this.status = 'idle';
    this.queue = [];
    this.queueIndex = 0;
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
          onError?.('Unable to resume audio playback.');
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

  private buildSpeechQueue(rawText: string, orderedSentences: boolean, language: SpeechLanguage): string[] {
    const clean = this.normalizeText(rawText);
    if (!clean) return [];

    // Automatically split long passages by sentence for instant, glitch-free speech chaining
    if (orderedSentences || (language === 'en' && clean.length > 130)) {
      const items = extractOrderedSentences(rawText)
        .items.map((item) => this.normalizeText(item.text))
        .filter((s) => s.length > 0);
      if (items.length > 0) return items;
    }
    return [clean];
  }

  /**
   * Silently preloads cloud audio clips (e.g. on hover/touchstart for Tamil)
   * so clicking feels instantaneous.
   */
  prefetch(
    rawText: string,
    opts: { language?: SpeechLanguage; speed?: SpeechSpeed; orderedSentences?: boolean } = {}
  ) {
    const language = opts.language ?? 'ta';
    if (language === 'en' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      refreshBrowserVoices();
      return;
    }
    const speed = opts.speed ?? 'normal';
    const chunks = this.buildSpeechQueue(rawText, Boolean(opts.orderedSentences), language);
    if (chunks.length === 0) return;
    this.prefetchChunk(chunks[0], language, speed);
  }

  async replay(
    itemId: string,
    rawText: string,
    speedOrOpts: SpeechSpeed | PlaySpeechOptions = 'normal',
    onError?: (message: string) => void
  ) {
    if (typeof speedOrOpts === 'string') {
      await this.play(itemId, rawText, { speed: speedOrOpts, onError, forceRestart: true });
      return;
    }
    await this.play(itemId, rawText, { ...speedOrOpts, forceRestart: true });
  }

  async play(
    itemId: string,
    rawText: string,
    speedOrOpts: SpeechSpeed | PlaySpeechOptions = 'normal',
    legacyOnError?: (message: string) => void,
    legacyForceRestart = false
  ) {
    const opts: PlaySpeechOptions =
      typeof speedOrOpts === 'string'
        ? {
            language: 'ta',
            speed: speedOrOpts,
            onError: legacyOnError,
            forceRestart: legacyForceRestart,
          }
        : speedOrOpts;

    const language: SpeechLanguage = opts.language ?? 'ta';
    const speed: SpeechSpeed = opts.speed ?? 'normal';
    const orderedSentences = Boolean(opts.orderedSentences);
    const onError = opts.onError;
    const forceRestart = Boolean(opts.forceRestart);

    const chunks = this.buildSpeechQueue(rawText, orderedSentences, language);
    if (chunks.length === 0) return;

    if (!forceRestart && this.activeItemId === itemId && this.status === 'paused') {
      this.resume(itemId, onError);
      return;
    }

    const seq = ++this.requestSeq;
    this.ensureUnlockedInsideGesture();
    this.teardownActiveMedia();

    this.activeItemId = itemId;
    this.queue = chunks;
    this.queueIndex = 0;
    this.queueLanguage = language;
    this.queueSpeed = speed;
    this.queueOnError = onError;

    // Instant zero-latency playback for English synchronously inside the tap gesture
    if (
      language === 'en' &&
      this.tryBrowserSpeech(itemId, seq, language, chunks[0], speed, onError, true)
    ) {
      return;
    }

    await this.playChunkAtIndex(itemId, seq, 0);
  }

  private prefetchChunk(chunkText: string, language: SpeechLanguage, speed: SpeechSpeed) {
    void this.fetchAndCacheClip(chunkText, language, speed).catch(() => undefined);
  }

  private handleChunkCompleted(itemId: string, seq: number) {
    if (seq !== this.requestSeq || this.activeItemId !== itemId) return;
    const nextIdx = this.queueIndex + 1;
    if (nextIdx >= this.queue.length) {
      this.stop();
      return;
    }
    this.clearGapTimer();
    this.gapTimer = window.setTimeout(() => {
      if (seq !== this.requestSeq || this.activeItemId !== itemId) return;
      void this.playChunkAtIndex(itemId, seq, nextIdx);
    }, INTER_SENTENCE_PAUSE_MS);
  }

  private async playChunkAtIndex(itemId: string, seq: number, index: number) {
    if (seq !== this.requestSeq || this.activeItemId !== itemId) return;
    const chunkText = this.queue[index];
    if (!chunkText) {
      this.stop();
      return;
    }

    this.queueIndex = index;
    const language = this.queueLanguage;
    const speed = this.queueSpeed;
    const onError = this.queueOnError;
    const key = this.cacheKey(chunkText, language, speed);

    // If using instant native English speech, continue chaining natively with zero network delay
    if (language === 'en' && !this.cacheGet(key)) {
      if (this.tryBrowserSpeech(itemId, seq, language, chunkText, speed, onError, true)) {
        return;
      }
    }

    // Warm next 2 sentences silently in background for gapless ordered playback
    if (index + 1 < this.queue.length) {
      this.prefetchChunk(this.queue[index + 1], language, speed);
    }
    if (index + 2 < this.queue.length) {
      this.prefetchChunk(this.queue[index + 2], language, speed);
    }

    let entry = this.cacheGet(key);
    if (!entry) {
      this.status = 'loading';
      this.emit();
      try {
        entry = await this.fetchAndCacheClip(chunkText, language, speed);
        if (seq !== this.requestSeq || this.activeItemId !== itemId) return;
      } catch {
        if (seq !== this.requestSeq || this.activeItemId !== itemId) return;
        const ok = this.tryBrowserSpeech(itemId, seq, language, chunkText, speed, onError, false);
        if (!ok) {
          this.stop();
          onError?.(
            language === 'ta'
              ? 'Tamil voice could not be loaded right now. Please check your connection and try again.'
              : 'English voice could not be loaded right now. Please check your connection and try again.'
          );
        }
        return;
      }
    }

    if (seq !== this.requestSeq || this.activeItemId !== itemId) return;

    const playedHtml = await this.tryHtmlAudio(itemId, seq, entry.url);
    if (playedHtml || seq !== this.requestSeq) return;

    const playedWebAudio = await this.tryWebAudio(itemId, seq, entry.blob, onError);
    if (playedWebAudio || seq !== this.requestSeq) return;

    const playedSpeech = this.tryBrowserSpeech(itemId, seq, language, chunkText, speed, onError, false);
    if (!playedSpeech && seq === this.requestSeq) {
      this.stop();
      onError?.('Unable to play audio in this browser.');
    }
  }

  private async tryHtmlAudio(itemId: string, seq: number, objectUrl: string): Promise<boolean> {
    if (!this.audioEl) return false;
    try {
      const audio = this.audioEl;
      audio.src = objectUrl;
      audio.currentTime = 0;
      audio.onended = () => {
        this.handleChunkCompleted(itemId, seq);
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
      onError?.('Unable to play audio.');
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
        this.handleChunkCompleted(itemId, seq);
      }
    };
    this.webAudioSource = source;
    this.webAudioStartedAt = this.audioCtx.currentTime;
    this.webAudioOffset = offset;
    source.start(0, Math.min(offset, Math.max(0, this.webAudioBuffer.duration - 0.05)));
    this.status = 'playing';
    this.emit();
  }

  private async fallbackToCloudAudio(itemId: string, seq: number) {
    if (seq !== this.requestSeq || this.activeItemId !== itemId) return;
    const chunkText = this.queue[this.queueIndex];
    if (!chunkText) {
      this.stop();
      return;
    }
    this.status = 'loading';
    this.emit();
    try {
      const entry = await this.fetchAndCacheClip(chunkText, this.queueLanguage, this.queueSpeed);
      if (seq !== this.requestSeq || this.activeItemId !== itemId) return;
      const ok =
        (await this.tryHtmlAudio(itemId, seq, entry.url)) ||
        (await this.tryWebAudio(itemId, seq, entry.blob, this.queueOnError));
      if (!ok && seq === this.requestSeq) {
        this.stop();
        this.queueOnError?.('Unable to play audio in this browser.');
      }
    } catch {
      if (seq === this.requestSeq) {
        this.stop();
        this.queueOnError?.('Unable to play audio right now.');
      }
    }
  }

  private tryBrowserSpeech(
    itemId: string,
    seq: number,
    language: SpeechLanguage,
    text: string,
    speed: SpeechSpeed,
    onError?: (message: string) => void,
    allowCloudFallbackOnError = false
  ): boolean {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      return false;
    }
    const voices = refreshBrowserVoices();
    const matchedVoice =
      language === 'ta'
        ? voices.find((v) => v.lang.toLowerCase() === 'ta-in') ||
          voices.find((v) => v.lang.toLowerCase().startsWith('ta'))
        : selectPreferredEnglishVoice(voices);

    // Require an actual Tamil voice for local Tamil fallback so English voices never garble Tamil text
    if (language === 'ta' && !matchedVoice) {
      return false;
    }

    try {
      if (this.activeUtterance) {
        this.activeUtterance.onend = null;
        this.activeUtterance.onerror = null;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === 'ta' ? 'ta-IN' : matchedVoice?.lang || 'en-US';
      if (matchedVoice) utterance.voice = matchedVoice;
      utterance.rate = speed === 'slow' ? 0.8 : speed === 'fast' ? 1.08 : 0.96;
      utterance.onend = () => {
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
        }
        this.handleChunkCompleted(itemId, seq);
      };
      utterance.onerror = (ev) => {
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
        }
        if (seq !== this.requestSeq || this.activeItemId !== itemId) return;
        const errCode = (ev as { error?: string } | undefined)?.error;
        if (errCode === 'canceled' || errCode === 'interrupted') return;

        if (allowCloudFallbackOnError) {
          void this.fallbackToCloudAudio(itemId, seq);
          return;
        }
        this.stop();
        onError?.(
          language === 'ta'
            ? 'Tamil browser voice could not play this text.'
            : 'English browser voice could not play this text.'
        );
      };
      this.activeUtterance = utterance;
      this.mode = 'speech';
      window.speechSynthesis.speak(utterance);
      this.status = 'playing';
      this.emit();
      return true;
    } catch {
      return false;
    }
  }
}

export const speakflowAudioManager = new SpeakFlowAudioManager();
export const tamilAudioManager = speakflowAudioManager;
