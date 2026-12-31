import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Mic,
  RotateCcw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { speakflowApi } from '../../services/api';
import {
  evaluateSpokenSentence,
  extractPassageSentences,
  type SentenceEvaluationResult,
} from '../../utils/sentenceMatcher';
import { speakflowAudioManager } from '../../utils/tamilAudioPlayer';
import { Badge, Button, Card } from '../ui';
import { VoiceListenButton } from '../TamilVoiceButton';

interface SpeakingPracticeExerciseProps {
  dayNumber: number;
  readingTitle: string;
  passage: string;
  onExit: () => void;
}

interface StoredSpeakingProgress {
  currentIndex: number;
  completedIndices: number[];
  correctIndices: number[];
  attempts: number;
  scoresByIndex: Record<number, number>;
  showSummary: boolean;
}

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

const DEFAULT_PROGRESS: StoredSpeakingProgress = {
  currentIndex: 0,
  completedIndices: [],
  correctIndices: [],
  attempts: 0,
  scoresByIndex: {},
  showSummary: false,
};

export const SpeakingPracticeExercise: React.FC<SpeakingPracticeExerciseProps> = ({
  dayNumber,
  readingTitle,
  passage,
  onExit,
}) => {
  const { auth } = useAuth();
  const { pushToast } = useToast();

  const sentences = useMemo(() => extractPassageSentences(passage), [passage]);
  const storageKey = useMemo(() => {
    const uid = auth?.user?.id || 'guest';
    return `speakflow:part1_speaking:v1:${uid}:day-${dayNumber}`;
  }, [auth?.user?.id, dayNumber]);

  const [progress, setProgress] = useState<StoredSpeakingProgress>(() => {
    if (typeof window === 'undefined') return DEFAULT_PROGRESS;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return DEFAULT_PROGRESS;
      const parsed = JSON.parse(raw) as Partial<StoredSpeakingProgress>;
      return {
        currentIndex:
          typeof parsed.currentIndex === 'number' && parsed.currentIndex >= 0
            ? parsed.currentIndex
            : 0,
        completedIndices: Array.isArray(parsed.completedIndices) ? parsed.completedIndices : [],
        correctIndices: Array.isArray(parsed.correctIndices) ? parsed.correctIndices : [],
        attempts: typeof parsed.attempts === 'number' ? parsed.attempts : 0,
        scoresByIndex: parsed.scoresByIndex && typeof parsed.scoresByIndex === 'object' ? parsed.scoresByIndex : {},
        showSummary: Boolean(parsed.showSummary),
      };
    } catch {
      return DEFAULT_PROGRESS;
    }
  });

  // Ensure currentIndex stays within bounds if passage changed
  const safeIndex = Math.min(progress.currentIndex, Math.max(0, sentences.length - 1));
  const currentSentence = sentences[safeIndex] ?? '';

  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [recognizedTranscript, setRecognizedTranscript] = useState('');
  const [evaluation, setEvaluation] = useState<SentenceEvaluationResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [waveLevels, setWaveLevels] = useState<number[]>([22, 32, 44, 28, 38, 24, 30]);
  const [speechSupported] = useState(() => Boolean(getSpeechRecognitionCtor()));

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const latestInterimRef = useRef('');
  const bestCandidateRef = useRef<string | null>(null);
  const hasEvaluatedTurnRef = useRef(false);

  // Sync progress to localStorage whenever it changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(progress));
    } catch {
      // Ignore storage quota errors
    }
  }, [progress, storageKey]);

  const stopAudioMeterAndStream = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setWaveLevels([22, 32, 44, 28, 38, 24, 30]);
  }, []);

  const stopCapture = useCallback(() => {
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore already-stopped errors
      }
    }
    stopAudioMeterAndStream();
    setIsRecording(false);
  }, [stopAudioMeterAndStream]);

  // Cleanup mic/speech resources cleanly on unmount
  useEffect(() => {
    return () => {
      stopCapture();
    };
  }, [stopCapture]);

  const persistBackendSummary = useCallback(
    (nextProgress: StoredSpeakingProgress) => {
      const scoreValues = Object.values(nextProgress.scoresByIndex);
      const avgScore =
        scoreValues.length > 0
          ? Math.round(scoreValues.reduce((sum, val) => sum + val, 0) / scoreValues.length)
          : 0;
      void speakflowApi
        .submitLessonActivity(dayNumber, {
          activity_type: 'part1_speaking',
          user_response: {
            total_sentences: sentences.length,
            completed_sentences: nextProgress.completedIndices.length,
            correct_sentences: nextProgress.correctIndices.length,
            attempts: nextProgress.attempts,
            average_score_pct: avgScore,
            current_index: nextProgress.currentIndex,
          },
        })
        .catch(() => {
          // Progress stays persisted in localStorage even if offline
        });
    },
    [dayNumber, sentences.length]
  );

  const finalizeEvaluation = useCallback(
    (transcriptText: string) => {
      if (hasEvaluatedTurnRef.current) return;
      hasEvaluatedTurnRef.current = true;

      const cleanTranscript = transcriptText.trim();
      setRecognizedTranscript(cleanTranscript);
      setInterimTranscript('');

      if (!cleanTranscript) {
        setErrorMessage(
          "We didn't catch clear words. Tap CLICK TO SPEAK and speak closer to your microphone."
        );
        return;
      }

      const result = evaluateSpokenSentence(currentSentence, cleanTranscript);
      setEvaluation(result);
      setErrorMessage(null);

      setProgress((prev) => {
        const idx = Math.min(prev.currentIndex, Math.max(0, sentences.length - 1));
        const nextCompleted = Array.from(new Set([...prev.completedIndices, idx]));
        const nextCorrect = result.isMatchCorrect
          ? Array.from(new Set([...prev.correctIndices, idx]))
          : prev.correctIndices;
        const prevBestScore = prev.scoresByIndex[idx] ?? 0;
        const nextScores = {
          ...prev.scoresByIndex,
          [idx]: Math.max(prevBestScore, result.scorePct),
        };
        const updated: StoredSpeakingProgress = {
          ...prev,
          completedIndices: nextCompleted,
          correctIndices: nextCorrect,
          attempts: prev.attempts + 1,
          scoresByIndex: nextScores,
        };
        persistBackendSummary(updated);
        return updated;
      });
    },
    [currentSentence, persistBackendSummary, sentences.length]
  );

  const startLiveWaveform = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      // Guard if user already stopped before permission resolved
      if (!recognitionRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(bins);
        const nextBars = [1, 2, 3, 5, 7, 9, 11].map((binIdx) => {
          const raw = bins[binIdx] ?? 0;
          return Math.max(18, Math.min(100, Math.round((raw / 255) * 100) + 18));
        });
        setWaveLevels(nextBars);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Fallback animated waveform runs via CSS interval below if shared mic stream isn't opened
    }
  }, []);

  // Gentle fallback waveform animation while listening if AudioContext analyser isn't active
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      if (!audioCtxRef.current) {
        setWaveLevels([1, 2, 3, 4, 5, 6, 7].map(() => 24 + Math.round(Math.random() * 68)));
      }
    }, 160);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const handleStartSpeaking = () => {
    if (isRecording || !currentSentence) return;

    // Stop any TTS playback so speaker audio doesn't bleed into the mic
    speakflowAudioManager.stop();

    setErrorMessage(null);
    setEvaluation(null);
    setRecognizedTranscript('');
    setInterimTranscript('');
    latestInterimRef.current = '';
    bestCandidateRef.current = null;
    hasEvaluatedTurnRef.current = false;

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setErrorMessage(
        'Automatic speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari with speech recognition enabled to run live sentence checks.'
      );
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 3;

      recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
        let interim = '';
        let bestFinalText = '';
        let bestFinalScore = -1;

        for (let r = 0; r < event.results.length; r += 1) {
          const resultItem = event.results[r];
          if (resultItem.isFinal) {
            for (let a = 0; a < resultItem.length; a += 1) {
              const altText = resultItem[a]?.transcript?.trim() ?? '';
              if (!altText) continue;
              const check = evaluateSpokenSentence(currentSentence, altText);
              if (check.scorePct > bestFinalScore) {
                bestFinalScore = check.scorePct;
                bestFinalText = altText;
              }
            }
          } else {
            interim += (resultItem[0]?.transcript ?? '') + ' ';
          }
        }

        const cleanInterim = interim.trim();
        if (cleanInterim) {
          latestInterimRef.current = cleanInterim;
          setInterimTranscript(cleanInterim);
        }

        if (bestFinalText) {
          bestCandidateRef.current = bestFinalText;
          stopCapture();
          finalizeEvaluation(bestFinalText);
        }
      };

      recognition.onerror = (ev: BrowserSpeechRecognitionErrorEvent) => {
        const code = ev?.error || 'unknown';
        stopCapture();
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setErrorMessage(
            'Microphone or speech permission was blocked. Allow microphone access in your browser settings and click Try Again.'
          );
        } else if (code === 'no-speech') {
          if (latestInterimRef.current) {
            finalizeEvaluation(latestInterimRef.current);
          } else {
            setErrorMessage('No speech heard. Tap CLICK TO SPEAK and read the sentence aloud.');
          }
        } else if (code === 'audio-capture') {
          setErrorMessage(
            'No microphone was detected. Check your microphone connection and try again.'
          );
        } else if (code === 'network') {
          setErrorMessage(
            'Speech recognition needs an active connection in this browser. Check your network and try again.'
          );
        } else {
          setErrorMessage(`Speech recognition stopped (${code}). Please click Try Again.`);
        }
      };

      recognition.onend = () => {
        stopAudioMeterAndStream();
        recognitionRef.current = null;
        setIsRecording(false);
        if (!hasEvaluatedTurnRef.current) {
          const fallback = bestCandidateRef.current || latestInterimRef.current;
          if (fallback) {
            finalizeEvaluation(fallback);
          }
        }
      };

      recognitionRef.current = recognition;
      setIsRecording(true);
      // Start synchronously inside user click handler for mobile/Safari compatibility
      recognition.start();
      void startLiveWaveform();
    } catch {
      stopCapture();
      setErrorMessage('Unable to start speech recognition right now. Please try again.');
    }
  };

  const handleStopRecording = () => {
    const partial = bestCandidateRef.current || latestInterimRef.current;
    stopCapture();
    if (!hasEvaluatedTurnRef.current && partial) {
      finalizeEvaluation(partial);
    } else if (!hasEvaluatedTurnRef.current) {
      setErrorMessage('Recording stopped before any words were recognized. Click CLICK TO SPEAK to try again.');
    }
  };

  const handleTryAgain = () => {
    stopCapture();
    setEvaluation(null);
    setRecognizedTranscript('');
    setInterimTranscript('');
    setErrorMessage(null);
  };

  const goToSentence = (nextIdx: number) => {
    stopCapture();
    speakflowAudioManager.stop();
    setEvaluation(null);
    setRecognizedTranscript('');
    setInterimTranscript('');
    setErrorMessage(null);

    const bounded = Math.max(0, Math.min(sentences.length - 1, nextIdx));
    setProgress((prev) => ({
      ...prev,
      currentIndex: bounded,
      showSummary: false,
    }));
  };

  const handleFinishSession = () => {
    stopCapture();
    speakflowAudioManager.stop();
    setProgress((prev) => {
      const updated = { ...prev, showSummary: true };
      persistBackendSummary(updated);
      return updated;
    });
    pushToast('Speaking practice progress saved!');
  };

  const handleRestartSession = () => {
    stopCapture();
    setEvaluation(null);
    setRecognizedTranscript('');
    setInterimTranscript('');
    setErrorMessage(null);
    setProgress(DEFAULT_PROGRESS);
  };

  const completedCount = progress.completedIndices.length;
  const correctCount = progress.correctIndices.length;
  const scoreValues = Object.values(progress.scoresByIndex);
  const averageMatchPct =
    scoreValues.length > 0
      ? Math.round(scoreValues.reduce((sum, val) => sum + val, 0) / scoreValues.length)
      : 0;
  const progressPct =
    sentences.length > 0 ? Math.round(((safeIndex + 1) / sentences.length) * 100) : 0;
  const completedPct =
    sentences.length > 0 ? Math.round((completedCount / sentences.length) * 100) : 0;

  if (sentences.length === 0) {
    return (
      <Card tone="ice" className="border-2 border-mocha/60 space-y-3">
        <p className="text-sm font-bold text-espresso">
          No readable sentences were found in this passage.
        </p>
        <Button type="button" variant="outline" onClick={onExit}>
          Exit Practice
        </Button>
      </Card>
    );
  }

  if (progress.showSummary) {
    return (
      <Card tone="ice" className="space-y-5 border-2 border-steel-blue shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mocha/40 pb-4">
          <div className="flex items-center gap-2.5">
            <Award className="h-6 w-6 text-steel-blue" />
            <div>
              <h3 className="text-lg font-extrabold text-espresso">
                Speaking Practice Complete — {readingTitle}
              </h3>
              <p className="text-xs font-medium text-steel-blue">
                You practised sentences extracted directly from Day {dayNumber}&apos;s reading passage.
              </p>
            </div>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={onExit}>
            <X className="h-4 w-4" />
            Exit Practice
          </Button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 p-3">
            <span className="block text-xs font-bold text-steel-blue">Completed</span>
            <span className="text-xl font-extrabold text-espresso">
              {completedCount} / {sentences.length}
            </span>
          </div>
          <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 p-3">
            <span className="block text-xs font-bold text-steel-blue">Correct Sentences</span>
            <span className="text-xl font-extrabold text-espresso">{correctCount}</span>
          </div>
          <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 p-3">
            <span className="block text-xs font-bold text-steel-blue">Total Attempts</span>
            <span className="text-xl font-extrabold text-espresso">{progress.attempts}</span>
          </div>
          <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 p-3">
            <span className="block text-xs font-bold text-steel-blue">Average Match</span>
            <span className="text-xl font-extrabold text-espresso">{averageMatchPct}%</span>
          </div>
        </div>

        <p className="text-xs font-medium text-steel-blue">
          Note: Sentence scores measure spoken word matching from speech recognition transcripts,
          which helps build speaking clarity and fluency alongside self-listening.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="primary" onClick={() => goToSentence(0)}>
            Review Sentences
          </Button>
          <Button type="button" variant="secondary" onClick={handleRestartSession}>
            <RotateCcw className="h-4 w-4" />
            Start Fresh Session
          </Button>
          <Button type="button" variant="outline" onClick={onExit}>
            Back to Lesson
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card tone="ice" className="space-y-5 border-2 border-steel-blue shadow-soft">
      {/* Header & Progress */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mocha/40 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="steel">DUOLINGO-STYLE SPEAKING</Badge>
            <Badge tone="sky">
              Sentence {safeIndex + 1} of {sentences.length}
            </Badge>
            <Badge tone="espresso">Progress: {progressPct}%</Badge>
          </div>
          <h3 className="text-xl font-extrabold text-espresso">Speak this sentence</h3>
          <p className="text-xs font-medium text-steel-blue">
            From reading passage: <strong className="text-espresso">{readingTitle}</strong>
          </p>
        </div>

        <Button type="button" size="sm" variant="outline" onClick={onExit}>
          <X className="h-4 w-4" />
          Exit Practice
        </Button>
      </div>

      {/* Linear Progress Bar */}
      <div className="space-y-1.5">
        <div className="h-3 w-full overflow-hidden rounded-full border border-mocha/45 bg-mocha/20">
          <div
            className="h-full rounded-full bg-steel-blue transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
          <div className="rounded-xl border border-mocha/45 bg-sky-blue/15 px-3 py-1.5">
            <span className="text-steel-blue font-semibold">Completed: </span>
            <strong className="text-espresso">
              {completedCount}/{sentences.length} ({completedPct}%)
            </strong>
          </div>
          <div className="rounded-xl border border-mocha/45 bg-sky-blue/15 px-3 py-1.5">
            <span className="text-steel-blue font-semibold">Correct: </span>
            <strong className="text-espresso">{correctCount}</strong>
          </div>
          <div className="rounded-xl border border-mocha/45 bg-sky-blue/15 px-3 py-1.5">
            <span className="text-steel-blue font-semibold">Attempts: </span>
            <strong className="text-espresso">{progress.attempts}</strong>
          </div>
          <div className="rounded-xl border border-mocha/45 bg-sky-blue/15 px-3 py-1.5">
            <span className="text-steel-blue font-semibold">Avg. Match: </span>
            <strong className="text-espresso">{averageMatchPct}%</strong>
          </div>
        </div>
      </div>

      {/* Speech Bubble Card with Speaker Audio + Word-by-Word Status */}
      <div className="rounded-2xl border-2 border-mocha/60 bg-ice-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex-1 min-w-[220px]">
            {evaluation ? (
              <div className="flex flex-wrap items-center gap-2 text-lg sm:text-xl leading-relaxed">
                {evaluation.words.map((w, idx) => {
                  let cls = 'border-steel-blue bg-sky-blue/45 text-steel-blue';
                  let marker: React.ReactNode = <Check className="h-3.5 w-3.5 text-steel-blue" />;

                  if (w.status === 'incorrect') {
                    cls = 'border-espresso bg-espresso text-ice-white underline';
                    marker = <X className="h-3.5 w-3.5 text-sky-blue" />;
                  } else if (w.status === 'missing') {
                    cls = 'border-dashed border-mocha bg-mocha/20 text-espresso/75';
                    marker = <span className="text-[10px] font-extrabold uppercase">Missing</span>;
                  } else if (w.status === 'wrong_order') {
                    cls = 'border-mocha bg-sky-blue/20 text-espresso underline decoration-dotted';
                    marker = <span className="text-[10px] font-extrabold">Order</span>;
                  }

                  return (
                    <span
                      key={idx}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 font-bold ${cls}`}
                    >
                      <span>{w.text}</span>
                      {marker}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="text-lg sm:text-2xl font-bold text-espresso leading-relaxed">
                &ldquo;{currentSentence}&rdquo;
              </p>
            )}
          </div>

          <div className="shrink-0 flex items-center gap-2">
            <VoiceListenButton
              itemId={`speaking-practice-day-${dayNumber}-s-${safeIndex}`}
              language="en"
              text={currentSentence}
              label="Listen to Sentence"
            />
          </div>
        </div>

        {/* Status Legend when feedback is shown */}
        {evaluation && (
          <div className="flex flex-wrap items-center gap-3 border-t border-mocha/35 pt-3 text-[11px] font-bold text-steel-blue">
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-steel-blue" /> Correct
            </span>
            <span className="inline-flex items-center gap-1 text-espresso">
              <X className="h-3.5 w-3.5 text-espresso" /> Incorrect / unclear
            </span>
            <span className="inline-flex items-center gap-1 text-espresso/75">
              ○ Missing word
            </span>
            <span className="inline-flex items-center gap-1 text-espresso">
              ⇄ Word order mismatch
            </span>
          </div>
        )}
      </div>

      {/* Central Duolingo-Style Microphone Button + Live Waveform */}
      <div className="rounded-2xl border border-mocha/45 bg-sky-blue/15 p-5 flex flex-col items-center justify-center gap-4 text-center">
        {!speechSupported && (
          <div className="w-full rounded-xl border border-mocha bg-mocha/20 px-4 py-2.5 text-xs font-semibold text-espresso flex items-center gap-2 text-left">
            <AlertCircle className="h-4 w-4 shrink-0 text-espresso" />
            <span>
              Browser speech recognition is unavailable in this browser. Open SpeakFlow in Chrome or
              Edge to evaluate spoken sentences automatically.
            </span>
          </div>
        )}

        {isRecording ? (
          <>
            <div
              className="flex items-end justify-center gap-1.5 h-12"
              aria-label="Live microphone input waveform"
            >
              {waveLevels.map((level, i) => (
                <span
                  key={i}
                  className="w-2 rounded-full bg-steel-blue transition-all duration-100"
                  style={{ height: `${Math.max(18, level)}%` }}
                />
              ))}
            </div>
            <p className="text-sm font-extrabold text-espresso">
              Listening to your voice... Speak the sentence aloud clearly
            </p>
            {interimTranscript && (
              <p className="max-w-xl rounded-xl border border-mocha/40 bg-ice-white px-3.5 py-2 text-xs font-semibold text-steel-blue">
                Hearing: &ldquo;{interimTranscript}&rdquo;
              </p>
            )}
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={handleStopRecording}
              className="min-w-[220px]"
            >
              <Square className="h-4 w-4" />
              Stop Recording
            </Button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => void handleStartSpeaking()}
            className="group inline-flex items-center justify-center gap-3 rounded-2xl border-2 border-espresso bg-steel-blue px-8 py-4 text-base font-extrabold text-ice-white shadow-soft transition hover:bg-espresso focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-blue cursor-pointer"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-blue text-espresso">
              <Mic className="h-5 w-5" />
            </span>
            <span>{evaluation ? 'START SPEAKING AGAIN' : 'CLICK TO SPEAK'}</span>
          </button>
        )}

        {errorMessage && (
          <div className="w-full max-w-xl rounded-xl border border-mocha bg-mocha/20 px-4 py-2.5 text-xs font-semibold text-espresso flex items-center gap-2 text-left">
            <AlertCircle className="h-4 w-4 shrink-0 text-espresso" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Automatic Evaluation Feedback Card */}
      {evaluation && (
        <div
          className={`rounded-2xl border-2 p-4 sm:p-5 space-y-2.5 ${
            evaluation.isMatchCorrect
              ? 'border-steel-blue bg-sky-blue/25'
              : 'border-espresso bg-mocha/15'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {evaluation.isMatchCorrect ? (
                <CheckCircle2 className="h-5 w-5 text-steel-blue" />
              ) : (
                <Volume2 className="h-5 w-5 text-espresso" />
              )}
              <h4 className="text-base font-extrabold text-espresso">
                {evaluation.feedbackTitle}
              </h4>
            </div>
            <Badge tone={evaluation.isMatchCorrect ? 'steel' : 'espresso'}>
              Match: {evaluation.scorePct}%
            </Badge>
          </div>

          <p className="text-xs font-semibold text-steel-blue">{evaluation.feedbackDetail}</p>

          {recognizedTranscript && (
            <p className="rounded-xl border border-mocha/40 bg-ice-white px-3 py-2 text-xs font-semibold text-espresso">
              You said: <span className="text-steel-blue">&ldquo;{recognizedTranscript}&rdquo;</span>
            </p>
          )}

          {!evaluation.isMatchCorrect && (
            <p className="text-[11px] font-medium text-espresso/80">
              Disclaimer: Automatic sentence checks compare speech-to-text transcription words and
              do not measure full acoustic pronunciation accuracy. Listen to the model sentence and
              try again if recognition misheard a word.
            </p>
          )}
        </div>
      )}

      {/* Navigation & Practice Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mocha/40 pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => goToSentence(safeIndex - 1)}
            disabled={safeIndex === 0}
          >
            <ArrowLeft className="h-4 w-4" />
            Previous Sentence
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleTryAgain}
          >
            <RotateCcw className="h-4 w-4" />
            Try Again
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {safeIndex < sentences.length - 1 ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => goToSentence(safeIndex + 1)}
            >
              Next Sentence
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="button" variant="highlight" size="sm" onClick={handleFinishSession}>
              <CheckCircle2 className="h-4 w-4" />
              View Session Summary
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
};
