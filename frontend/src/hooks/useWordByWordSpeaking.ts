import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { speakflowApi } from '../services/api';
import {
  advanceWordStream,
  tokenizePassageWords,
  tokenizeRecognizedTranscript,
  type PassageWordToken,
  type WordStreamState,
} from '../utils/sentenceMatcher';
import { speakflowAudioManager } from '../utils/tamilAudioPlayer';

export type WordSpeakingStatus = 'idle' | 'listening' | 'paused' | 'completed' | 'error';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence?: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [idx: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex?: number;
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface StoredWordProgress {
  currentSpeakableIdx: number;
  completedCount: number;
  incorrectAttempts: number;
  isCompleted: boolean;
}

const DEFAULT_STREAM_STATE: WordStreamState = {
  currentSpeakableIdx: 0,
  subPartIdx: 0,
  completedCount: 0,
  incorrectAttempts: 0,
  isCurrentIncorrect: false,
  lastHeardWord: null,
  statusDetail: null,
};

interface UseWordByWordSpeakingOptions {
  dayNumber: number;
  passage: string;
  isBackendCompleted: boolean;
  onBackendCompleted?: () => Promise<void> | void;
}

export function useWordByWordSpeaking({
  dayNumber,
  passage,
  isBackendCompleted,
  onBackendCompleted,
}: UseWordByWordSpeakingOptions) {
  const { auth } = useAuth();

  const tokens = useMemo(() => tokenizePassageWords(passage), [passage]);
  const speakableWords = useMemo(
    () => tokens.filter((t): t is PassageWordToken => t.isSpeakable),
    [tokens]
  );
  const totalWords = speakableWords.length;

  const storageKey = useMemo(() => {
    const uid = auth?.user?.id || 'guest';
    return `speakflow:word_speaking:v1:${uid}:day-${dayNumber}`;
  }, [auth?.user?.id, dayNumber]);

  const initialStored = useMemo((): StoredWordProgress | null => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return null;
      return JSON.parse(raw) as StoredWordProgress;
    } catch {
      return null;
    }
  }, [storageKey]);

  const [streamState, setStreamState] = useState<WordStreamState>(() => {
    if (isBackendCompleted && totalWords > 0) {
      return {
        ...DEFAULT_STREAM_STATE,
        currentSpeakableIdx: totalWords,
        completedCount: totalWords,
      };
    }
    if (initialStored && totalWords > 0) {
      const clampedCompleted = Math.min(totalWords, Math.max(0, initialStored.completedCount || 0));
      const clampedIdx = Math.min(
        totalWords,
        Math.max(0, initialStored.currentSpeakableIdx || clampedCompleted)
      );
      return {
        ...DEFAULT_STREAM_STATE,
        currentSpeakableIdx: clampedIdx,
        completedCount: clampedCompleted,
        incorrectAttempts: Math.max(0, initialStored.incorrectAttempts || 0),
      };
    }
    return DEFAULT_STREAM_STATE;
  });

  const [status, setStatus] = useState<WordSpeakingStatus>(() => {
    if ((isBackendCompleted || initialStored?.isCompleted) && totalWords > 0) {
      return 'completed';
    }
    return 'idle';
  });
  const [speechSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [completionSaved, setCompletionSaved] = useState(Boolean(isBackendCompleted));
  const [listeningWordTts, setListeningWordTts] = useState(false);

  const statusRef = useRef<WordSpeakingStatus>(status);
  statusRef.current = status;

  const streamStateRef = useRef<WordStreamState>(streamState);
  streamStateRef.current = streamState;

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const consumedInSegmentRef = useRef<Map<number, number>>(new Map());
  const restartTimerRef = useRef<number | null>(null);
  const interimPreviewTimerRef = useRef<number | null>(null);
  const wasListeningBeforeTtsRef = useRef(false);
  const activeTtsWordIdRef = useRef<string | null>(null);
  const ttsStartedRef = useRef(false);
  const resumeAfterTtsTimerRef = useRef<number | null>(null);
  const completionTriggeredRef = useRef(Boolean(isBackendCompleted));

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (interimPreviewTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(interimPreviewTimerRef.current);
      interimPreviewTimerRef.current = null;
    }
    if (resumeAfterTtsTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(resumeAfterTtsTimerRef.current);
      resumeAfterTtsTimerRef.current = null;
    }
  }, []);

  const teardownRecognition = useCallback(() => {
    if (restartTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (interimPreviewTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(interimPreviewTimerRef.current);
      interimPreviewTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore already-stopped recognition errors
      }
    }
    consumedInSegmentRef.current.clear();
  }, []);

  const prevStorageKeyRef = useRef(storageKey);

  // Reset state cleanly when navigating between lesson days on a mounted route
  useEffect(() => {
    if (prevStorageKeyRef.current === storageKey) return;
    prevStorageKeyRef.current = storageKey;

    wasListeningBeforeTtsRef.current = false;
    clearTimers();
    teardownRecognition();
    setLiveTranscript('');
    setErrorMessage(null);

    if (isBackendCompleted && totalWords > 0) {
      completionTriggeredRef.current = true;
      setCompletionSaved(true);
      const doneState: WordStreamState = {
        ...DEFAULT_STREAM_STATE,
        currentSpeakableIdx: totalWords,
        completedCount: totalWords,
      };
      streamStateRef.current = doneState;
      setStreamState(doneState);
      statusRef.current = 'completed';
      setStatus('completed');
      return;
    }

    completionTriggeredRef.current = false;
    setCompletionSaved(false);
    let restored: StoredWordProgress | null = null;
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) restored = JSON.parse(raw) as StoredWordProgress;
      } catch {
        restored = null;
      }
    }

    if (restored && totalWords > 0) {
      const clampedCompleted = Math.min(totalWords, Math.max(0, restored.completedCount || 0));
      const clampedIdx = Math.min(
        totalWords,
        Math.max(0, restored.currentSpeakableIdx || clampedCompleted)
      );
      const nextState: WordStreamState = {
        ...DEFAULT_STREAM_STATE,
        currentSpeakableIdx: clampedIdx,
        completedCount: clampedCompleted,
        incorrectAttempts: Math.max(0, restored.incorrectAttempts || 0),
      };
      streamStateRef.current = nextState;
      setStreamState(nextState);
      const nextStatus: WordSpeakingStatus =
        clampedCompleted >= totalWords ? 'completed' : 'idle';
      statusRef.current = nextStatus;
      setStatus(nextStatus);
    } else {
      streamStateRef.current = DEFAULT_STREAM_STATE;
      setStreamState(DEFAULT_STREAM_STATE);
      statusRef.current = 'idle';
      setStatus('idle');
    }
  }, [clearTimers, isBackendCompleted, storageKey, teardownRecognition, totalWords]);

  // Sync backend completion flag if loaded after initial mount
  useEffect(() => {
    if (isBackendCompleted) {
      setCompletionSaved(true);
      completionTriggeredRef.current = true;
    }
  }, [isBackendCompleted]);

  // Persist current word progress locally so users can pause/resume cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || totalWords === 0) return;
    try {
      const payload: StoredWordProgress = {
        currentSpeakableIdx: streamState.currentSpeakableIdx,
        completedCount: streamState.completedCount,
        incorrectAttempts: streamState.incorrectAttempts,
        isCompleted: streamState.completedCount >= totalWords,
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues
    }
  }, [streamState.completedCount, streamState.currentSpeakableIdx, streamState.incorrectAttempts, storageKey, totalWords]);

  const handleAllWordsCompleted = useCallback(
    async (finalState: WordStreamState) => {
      teardownRecognition();
      statusRef.current = 'completed';
      setStatus('completed');
      setErrorMessage(null);
      setLiveTranscript('');

      if (completionTriggeredRef.current) return;
      completionTriggeredRef.current = true;

      const totalAttempts = finalState.completedCount + finalState.incorrectAttempts;
      const accuracyPct =
        totalAttempts > 0
          ? Math.max(0, Math.min(100, Math.round((finalState.completedCount / totalAttempts) * 100)))
          : 100;

      setSavingCompletion(true);
      try {
        await speakflowApi.submitLessonActivity(dayNumber, {
          activity_type: 'part1_speaking',
          user_response: {
            completed: true,
            mode: 'word_by_word',
            total_words: totalWords,
            correct_words: finalState.completedCount,
            incorrect_attempts: finalState.incorrectAttempts,
            accuracy_pct: accuracyPct,
            progress_pct: 100,
          },
        });
        setCompletionSaved(true);
        await onBackendCompleted?.();
      } catch {
        // Allow retry/re-save later without blocking completion UI
        completionTriggeredRef.current = false;
      } finally {
        setSavingCompletion(false);
      }
    },
    [dayNumber, onBackendCompleted, teardownRecognition, totalWords]
  );

  const launchRecognitionSession = useCallback(() => {
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setStatus('error');
      statusRef.current = 'error';
      setErrorMessage(
        'Live word-by-word speech recognition is unavailable in this browser. Please open SpeakFlow in Google Chrome, Microsoft Edge, or Safari to practise aloud.'
      );
      return;
    }

    teardownRecognition();

    try {
      const recognition = new SpeechCtor();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 3;

      recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
        if (statusRef.current !== 'listening') return;

        if (interimPreviewTimerRef.current !== null && typeof window !== 'undefined') {
          window.clearTimeout(interimPreviewTimerRef.current);
          interimPreviewTimerRef.current = null;
        }

        let nextState = streamStateRef.current;
        const startIdx = Math.max(0, event.resultIndex ?? 0);
        let latestDisplaySnippet = '';
        let unfinalizedTailToken: { raw: string } | null = null;

        for (let r = startIdx; r < event.results.length; r += 1) {
          const resultItem = event.results[r];
          if (!resultItem || resultItem.length === 0) continue;

          const primaryTranscript = resultItem[0]?.transcript?.trim() ?? '';
          if (!primaryTranscript) continue;
          latestDisplaySnippet = primaryTranscript;

          const alternatives: string[] = [];
          for (let a = 1; a < resultItem.length; a += 1) {
            const alt = resultItem[a]?.transcript?.trim();
            if (alt) alternatives.push(alt);
          }

          const allSegmentTokens = tokenizeRecognizedTranscript(primaryTranscript, {
            markLastAsPending: !resultItem.isFinal,
            alternativeTranscripts: alternatives,
            confidence: resultItem[0]?.confidence,
          });

          const alreadyConsumed = consumedInSegmentRef.current.get(r) ?? 0;
          const startTokenIdx = Math.min(alreadyConsumed, allSegmentTokens.length);
          const unconsumed = allSegmentTokens.slice(startTokenIdx);

          if (unconsumed.length > 0) {
            const { nextState: updated, consumedTokens } = advanceWordStream(
              speakableWords,
              nextState,
              unconsumed
            );
            nextState = updated;
            consumedInSegmentRef.current.set(r, startTokenIdx + consumedTokens);

            if (consumedTokens < unconsumed.length && unconsumed[consumedTokens]?.isPendingTail) {
              unfinalizedTailToken = unconsumed[consumedTokens];
            }
          }
        }

        if (latestDisplaySnippet) {
          setLiveTranscript(latestDisplaySnippet);
        }

        streamStateRef.current = nextState;
        setStreamState(nextState);

        if (nextState.completedCount >= totalWords && totalWords > 0) {
          void handleAllWordsCompleted(nextState);
          return;
        }

        // If a trailing unfinalized word still didn't match after 950ms pause,
        // flag the current word softly so learners get immediate feedback without advancing.
        if (unfinalizedTailToken && typeof window !== 'undefined') {
          const tailRaw = unfinalizedTailToken.raw;
          interimPreviewTimerRef.current = window.setTimeout(() => {
            if (statusRef.current !== 'listening') return;
            const latest = streamStateRef.current;
            const targetWord = speakableWords[latest.currentSpeakableIdx];
            if (!targetWord) return;
            const previewUpdate: WordStreamState = {
              ...latest,
              isCurrentIncorrect: true,
              lastHeardWord: tailRaw,
              statusDetail: `Heard "${tailRaw}". Please pronounce "${targetWord.cleanDisplay}" clearly.`,
            };
            streamStateRef.current = previewUpdate;
            setStreamState(previewUpdate);
          }, 950);
        }
      };

      recognition.onerror = (ev: BrowserSpeechRecognitionErrorEvent) => {
        const code = ev?.error || 'unknown';
        if (code === 'aborted') return;

        if (code === 'not-allowed' || code === 'service-not-allowed') {
          teardownRecognition();
          statusRef.current = 'error';
          setStatus('error');
          setErrorMessage(
            'Microphone access was denied. Please allow microphone permission in your browser settings and click Start Speaking.'
          );
          return;
        }

        if (code === 'audio-capture') {
          teardownRecognition();
          statusRef.current = 'error';
          setStatus('error');
          setErrorMessage(
            'No microphone was detected. Connect a microphone and click Start Speaking.'
          );
          return;
        }

        if (code === 'network') {
          teardownRecognition();
          statusRef.current = 'error';
          setStatus('error');
          setErrorMessage(
            'Speech recognition needs an internet connection in this browser. Check your connection and try again.'
          );
          return;
        }

        // Transient 'no-speech' on continuous listening: stay listening & allow clean onend restart
        if (code === 'no-speech' && statusRef.current === 'listening') {
          return;
        }
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        consumedInSegmentRef.current.clear();

        if (statusRef.current === 'listening' && typeof window !== 'undefined') {
          // Continuously listen until paused, stopped, or completed
          restartTimerRef.current = window.setTimeout(() => {
            if (statusRef.current === 'listening') {
              launchRecognitionSession();
            }
          }, 140);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      teardownRecognition();
      statusRef.current = 'error';
      setStatus('error');
      setErrorMessage('Could not start speech recognition right now. Please click Try Again.');
    }
  }, [handleAllWordsCompleted, speakableWords, teardownRecognition, totalWords]);

  const startSpeaking = useCallback(() => {
    if (totalWords === 0) return;

    // Stop active TTS output before starting microphone
    wasListeningBeforeTtsRef.current = false;
    speakflowAudioManager.stop();

    if (streamStateRef.current.completedCount >= totalWords) {
      setStreamState(DEFAULT_STREAM_STATE);
      streamStateRef.current = DEFAULT_STREAM_STATE;
    }

    setErrorMessage(null);
    setLiveTranscript('');
    statusRef.current = 'listening';
    setStatus('listening');
    launchRecognitionSession();
  }, [launchRecognitionSession, totalWords]);

  const pauseSpeaking = useCallback(() => {
    if (statusRef.current !== 'listening') return;
    statusRef.current = 'paused';
    setStatus('paused');
    teardownRecognition();
  }, [teardownRecognition]);

  const resumeSpeaking = useCallback(() => {
    if (statusRef.current !== 'paused' && statusRef.current !== 'error') return;
    wasListeningBeforeTtsRef.current = false;
    speakflowAudioManager.stop();
    setErrorMessage(null);
    statusRef.current = 'listening';
    setStatus('listening');
    launchRecognitionSession();
  }, [launchRecognitionSession]);

  const stopSpeaking = useCallback(() => {
    wasListeningBeforeTtsRef.current = false;
    clearTimers();
    teardownRecognition();
    setLiveTranscript('');
    setErrorMessage(null);
    if (streamStateRef.current.completedCount >= totalWords && totalWords > 0) {
      statusRef.current = 'completed';
      setStatus('completed');
    } else {
      statusRef.current = 'idle';
      setStatus('idle');
    }
  }, [clearTimers, teardownRecognition, totalWords]);

  const retryCurrentWord = useCallback(() => {
    const resetError: WordStreamState = {
      ...streamStateRef.current,
      subPartIdx: 0,
      isCurrentIncorrect: false,
      lastHeardWord: null,
      statusDetail: null,
    };
    streamStateRef.current = resetError;
    setStreamState(resetError);
    setErrorMessage(null);
    setLiveTranscript('');

    if (statusRef.current === 'paused' || statusRef.current === 'error' || statusRef.current === 'idle') {
      statusRef.current = 'listening';
      setStatus('listening');
      launchRecognitionSession();
    }
  }, [launchRecognitionSession]);

  const resetProgress = useCallback(() => {
    wasListeningBeforeTtsRef.current = false;
    clearTimers();
    teardownRecognition();
    completionTriggeredRef.current = false;
    setCompletionSaved(false);
    setLiveTranscript('');
    setErrorMessage(null);
    streamStateRef.current = DEFAULT_STREAM_STATE;
    setStreamState(DEFAULT_STREAM_STATE);
    statusRef.current = 'idle';
    setStatus('idle');
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore
      }
    }
  }, [clearTimers, storageKey, teardownRecognition]);

  // Listen to the active word pronunciation without letting device audio trigger false mic reads
  const listenToCurrentWord = useCallback(() => {
    const targetWord = speakableWords[streamStateRef.current.currentSpeakableIdx];
    if (!targetWord) return;

    const itemId = `word-speak-help-day-${dayNumber}-w-${targetWord.speakableIndex}`;
    if (statusRef.current === 'listening') {
      wasListeningBeforeTtsRef.current = true;
      pauseSpeaking();
    }
    activeTtsWordIdRef.current = itemId;
    ttsStartedRef.current = false;
    setListeningWordTts(true);

    void speakflowAudioManager.play(itemId, targetWord.cleanDisplay, {
      language: 'en',
      speed: 'slow',
      forceRestart: true,
      onError: (msg) => {
        setErrorMessage(msg);
      },
    });
  }, [dayNumber, pauseSpeaking, speakableWords]);

  // Watch TTS completion to auto-resume listening smoothly if user was reading aloud
  useEffect(() => {
    const unsub = speakflowAudioManager.subscribe((snap) => {
      const myItemId = activeTtsWordIdRef.current;
      if (!myItemId) return;

      const activeOnThis = snap.activeItemId === myItemId && snap.status !== 'idle';
      if (activeOnThis) {
        ttsStartedRef.current = true;
      }
      setListeningWordTts(activeOnThis);

      if (ttsStartedRef.current && !activeOnThis) {
        activeTtsWordIdRef.current = null;
        ttsStartedRef.current = false;
        setListeningWordTts(false);
        if (wasListeningBeforeTtsRef.current) {
          wasListeningBeforeTtsRef.current = false;
          resumeAfterTtsTimerRef.current = window.setTimeout(() => {
            if (statusRef.current === 'paused') {
              resumeSpeaking();
            }
          }, 260);
        }
      }
    });
    return unsub;
  }, [resumeSpeaking]);

  // Ensure microphone and timers are cleaned up cleanly on unmount
  useEffect(() => {
    return () => {
      wasListeningBeforeTtsRef.current = false;
      clearTimers();
      teardownRecognition();
    };
  }, [clearTimers, teardownRecognition]);

  const currentWord =
    streamState.currentSpeakableIdx < totalWords
      ? speakableWords[streamState.currentSpeakableIdx]
      : null;
  const correctCount = Math.min(totalWords, streamState.completedCount);
  const remainingCount = Math.max(0, totalWords - correctCount);
  const progressPct = totalWords > 0 ? Math.round((correctCount / totalWords) * 100) : 0;
  const totalAttempts = correctCount + streamState.incorrectAttempts;
  const accuracyPct =
    totalAttempts > 0
      ? Math.max(0, Math.min(100, Math.round((correctCount / totalAttempts) * 100)))
      : 100;

  return {
    tokens,
    totalWords,
    currentWord,
    currentSpeakableIdx: streamState.currentSpeakableIdx,
    correctCount,
    remainingCount,
    progressPct,
    accuracyPct,
    incorrectAttempts: streamState.incorrectAttempts,
    isCurrentIncorrect: streamState.isCurrentIncorrect,
    lastHeardWord: streamState.lastHeardWord,
    statusDetail: streamState.statusDetail,
    liveTranscript,
    status,
    speechSupported,
    errorMessage,
    savingCompletion,
    completionSaved,
    listeningWordTts,
    startSpeaking,
    pauseSpeaking,
    resumeSpeaking,
    stopSpeaking,
    retryCurrentWord,
    resetProgress,
    listenToCurrentWord,
  };
}
