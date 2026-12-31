import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Keyboard,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  getTypingSoundPreference,
  playKeypressSound,
  setTypingSoundPreference,
} from '../../utils/typingSound';
import { Badge, Button, Card } from '../ui';

interface MistakeRecord {
  position: number;
  expected: string;
  typed: string;
}

export interface TypingCompletionPayload {
  wpm: number;
  accuracy: number;
  total_mistakes: number;
  time_spent_seconds: number;
  characters_typed: number;
  mistakes_detail: MistakeRecord[];
}

interface TypingPracticeTrainerProps {
  title: string;
  passage: string;
  saving?: boolean;
  onComplete: (payload: TypingCompletionPayload) => Promise<void> | void;
  onClose?: () => void;
}

/**
 * Interactive Typing.com-inspired passage trainer: highlights correct/incorrect
 * characters, advances automatically across wrapped lines, computes live WPM &
 * accuracy, logs mistakes/corrections, and saves completed results.
 */
export const TypingPracticeTrainer: React.FC<TypingPracticeTrainerProps> = ({
  title,
  passage,
  saving = false,
  onComplete,
  onClose,
}) => {
  const targetText = useMemo(() => passage.replace(/\s+/g, ' ').trim(), [passage]);
  const [typed, setTyped] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);
  const [totalMistakes, setTotalMistakes] = useState(0);
  const [mistakesLog, setMistakesLog] = useState<MistakeRecord[]>([]);
  const [finishedResult, setFinishedResult] = useState<TypingCompletionPayload | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => getTypingSoundPreference());

  const captureRef = useRef<HTMLTextAreaElement | null>(null);
  const caretRef = useRef<HTMLSpanElement | null>(null);

  const focusInput = () => {
    captureRef.current?.focus();
  };

  useEffect(() => {
    // Only auto-focus on desktop viewports so opening the trainer on mobile doesn't pop up the soft keyboard unexpectedly
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      focusInput();
    }
  }, [targetText]);

  useEffect(() => {
    if (!startedAt || finishedResult) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [startedAt, finishedResult]);

  useEffect(() => {
    caretRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [typed.length]);

  const elapsedSeconds = startedAt
    ? Math.max(1, Math.round(((finishedResult ? finishedResult.time_spent_seconds * 1000 : nowMs - startedAt)) / 1000))
    : 0;

  let correctChars = 0;
  for (let i = 0; i < typed.length; i += 1) {
    if (typed[i] === targetText[i]) {
      correctChars += 1;
    }
  }

  const liveMinutes = Math.max(elapsedSeconds / 60, 1 / 60);
  const liveWpm = startedAt ? Math.round((correctChars / 5) / liveMinutes) : 0;
  const liveAccuracy =
    totalKeystrokes > 0
      ? Math.max(
          0,
          Math.min(100, Math.round(((totalKeystrokes - totalMistakes) / totalKeystrokes) * 100))
        )
      : 100;
  const progressPct = Math.round((typed.length / Math.max(1, targetText.length)) * 100);

  const handleRestart = () => {
    setTyped('');
    setStartedAt(null);
    setNowMs(Date.now());
    setTotalKeystrokes(0);
    setTotalMistakes(0);
    setMistakesLog([]);
    setFinishedResult(null);
    window.setTimeout(focusInput, 30);
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      setTypingSoundPreference(next);
      return next;
    });
    focusInput();
  };

  const handleTypingKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!soundEnabled || finishedResult) return;
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (
      e.key === 'Shift' ||
      e.key === 'CapsLock' ||
      e.key === 'Tab' ||
      e.key === 'Escape' ||
      e.key.startsWith('Arrow')
    ) {
      return;
    }
    playKeypressSound(e.key);
  };

  const handleTypingChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (finishedResult) return;
    const nextVal = e.target.value.slice(0, targetText.length);
    const startTs = startedAt ?? Date.now();
    if (!startedAt && nextVal.length > 0) {
      setStartedAt(startTs);
      setNowMs(startTs);
    }

    let nextKeystrokes = totalKeystrokes;
    let nextMistakes = totalMistakes;
    const nextLog = [...mistakesLog];

    if (nextVal.length > typed.length) {
      for (let i = typed.length; i < nextVal.length; i += 1) {
        nextKeystrokes += 1;
        const expectedChar = targetText[i] ?? '';
        const typedChar = nextVal[i] ?? '';
        if (typedChar !== expectedChar) {
          nextMistakes += 1;
          nextLog.push({
            position: i,
            expected: expectedChar === ' ' ? '[space]' : expectedChar,
            typed: typedChar === ' ' ? '[space]' : typedChar,
          });
        }
      }
      setTotalKeystrokes(nextKeystrokes);
      setTotalMistakes(nextMistakes);
      setMistakesLog(nextLog);
    }

    setTyped(nextVal);

    if (nextVal.length >= targetText.length) {
      const endMs = Date.now();
      const durationSec = Math.max(1, Math.round((endMs - startTs) / 1000));
      let finalCorrect = 0;
      for (let i = 0; i < nextVal.length; i += 1) {
        if (nextVal[i] === targetText[i]) finalCorrect += 1;
      }
      const wpm = Math.max(1, Math.round((finalCorrect / 5) / Math.max(durationSec / 60, 1 / 60)));
      const accuracy =
        nextKeystrokes > 0
          ? Math.max(
              0,
              Math.min(100, Math.round(((nextKeystrokes - nextMistakes) / nextKeystrokes) * 100))
            )
          : 100;

      const summary: TypingCompletionPayload = {
        wpm,
        accuracy,
        total_mistakes: nextMistakes,
        time_spent_seconds: durationSec,
        characters_typed: nextVal.length,
        mistakes_detail: nextLog.slice(0, 80),
      };
      setFinishedResult(summary);
      void onComplete(summary);
    }
  };

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <Card tone="ice" className="space-y-4 border-2 border-steel-blue shadow-soft">
      {/* Header & Live Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mocha/40 pb-3">
        <div className="flex items-center gap-2">
          <Keyboard className="h-5 w-5 text-steel-blue" />
          <div>
            <h3 className="text-base font-extrabold text-espresso">
              Typing Practice: {title}
            </h3>
            <p className="text-xs font-medium text-steel-blue">
              Click inside the passage box below and type the exact summary character by character.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={soundEnabled ? 'highlight' : 'outline'}
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            Typing Sound: {soundEnabled ? 'ON' : 'OFF'}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={handleRestart}>
            <RotateCcw className="h-3.5 w-3.5" />
            Restart
          </Button>
          {onClose && (
            <Button type="button" size="sm" variant="outline" onClick={onClose}>
              Hide Typing Box
            </Button>
          )}
        </div>
      </div>

      {/* Live Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 px-3 py-2">
          <span className="block text-[11px] font-bold text-steel-blue">Speed</span>
          <span className="text-base font-extrabold text-espresso">{liveWpm} WPM</span>
        </div>
        <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 px-3 py-2">
          <span className="block text-[11px] font-bold text-steel-blue">Accuracy</span>
          <span className="text-base font-extrabold text-espresso">{liveAccuracy}%</span>
        </div>
        <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 px-3 py-2">
          <span className="block text-[11px] font-bold text-steel-blue">Mistakes</span>
          <span className="text-base font-extrabold text-espresso">{totalMistakes}</span>
        </div>
        <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 px-3 py-2">
          <span className="flex items-center gap-1 text-[11px] font-bold text-steel-blue">
            <Timer className="h-3 w-3" /> Time
          </span>
          <span className="text-base font-extrabold text-espresso">
            {formatDuration(elapsedSeconds)}
          </span>
        </div>
        <div className="rounded-xl border border-mocha/50 bg-sky-blue/20 px-3 py-2 col-span-2 sm:col-span-1">
          <span className="block text-[11px] font-bold text-steel-blue">Progress</span>
          <span className="text-base font-extrabold text-espresso">{progressPct}%</span>
        </div>
      </div>

      {/* Typing.com-style Interactive Passage Viewport */}
      <div
        onClick={focusInput}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            focusInput();
          }
        }}
        className="relative cursor-text rounded-2xl border-2 border-mocha/70 bg-ice-white p-3.5 sm:p-6 max-h-60 sm:max-h-72 overflow-y-auto focus:outline-none focus:border-steel-blue"
      >
        <textarea
          ref={captureRef}
          aria-label="Type the displayed reading passage"
          value={typed}
          onKeyDown={handleTypingKeyDown}
          onChange={handleTypingChange}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          enterKeyHint="done"
          className="sticky top-0 left-0 opacity-0 h-1 w-full text-base"
        />

        <p className="font-mono text-sm sm:text-lg leading-loose tracking-wide select-none break-words whitespace-pre-wrap">
          {targetText.split('').map((char, idx) => {
            const isTyped = idx < typed.length;
            const isCurrent = idx === typed.length && !finishedResult;
            const isCorrect = isTyped && typed[idx] === char;

            let cls = 'text-espresso/55';
            if (isTyped) {
              cls = isCorrect
                ? 'bg-sky-blue/45 text-steel-blue font-semibold rounded-xs'
                : 'bg-espresso text-ice-white underline font-bold rounded-xs';
            } else if (isCurrent) {
              cls =
                'bg-sky-blue text-espresso border-b-2 border-steel-blue font-bold rounded-xs animate-pulse';
            }

            return (
              <span
                key={idx}
                ref={isCurrent ? caretRef : undefined}
                className={cls}
              >
                {char}
              </span>
            );
          })}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-steel-blue">
          Tip: Tap the box and type; correct letters turn Sky Blue and mistakes highlight in Espresso.
        </p>
        <Button type="button" size="sm" variant="outline" className="sm:hidden" onClick={focusInput}>
          <Keyboard className="h-3.5 w-3.5" />
          Open Keyboard
        </Button>
      </div>

      {/* Final Typing Results & Corrections */}
      {finishedResult && (
        <div className="rounded-2xl border border-steel-blue bg-sky-blue/25 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-steel-blue" />
              <h4 className="text-base font-extrabold text-espresso">
                Typing Practice Complete! {saving ? '(Saving results...)' : 'Results Saved'}
              </h4>
            </div>
            <Badge tone="steel">{finishedResult.wpm} WPM</Badge>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-mocha/45 bg-ice-white p-3">
              <span className="block text-steel-blue font-semibold">Words Per Minute</span>
              <strong className="text-lg font-extrabold text-espresso">
                {finishedResult.wpm} WPM
              </strong>
            </div>
            <div className="rounded-xl border border-mocha/45 bg-ice-white p-3">
              <span className="block text-steel-blue font-semibold">Accuracy</span>
              <strong className="text-lg font-extrabold text-espresso">
                {finishedResult.accuracy}%
              </strong>
            </div>
            <div className="rounded-xl border border-mocha/45 bg-ice-white p-3">
              <span className="block text-steel-blue font-semibold">Total Mistakes</span>
              <strong className="text-lg font-extrabold text-espresso">
                {finishedResult.total_mistakes}
              </strong>
            </div>
            <div className="rounded-xl border border-mocha/45 bg-ice-white p-3">
              <span className="block text-steel-blue font-semibold">Time Taken</span>
              <strong className="text-lg font-extrabold text-espresso">
                {formatDuration(finishedResult.time_spent_seconds)}
              </strong>
            </div>
          </div>

          {finishedResult.mistakes_detail.length > 0 && (
            <div className="rounded-xl border border-mocha/45 bg-ice-white p-3 space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-espresso">
                <AlertCircle className="h-4 w-4 text-steel-blue" />
                Mistakes &amp; Corrections (showing up to first 12)
              </p>
              <div className="flex flex-wrap gap-2">
                {finishedResult.mistakes_detail.slice(0, 12).map((m, i) => (
                  <span
                    key={`${m.position}-${i}`}
                    className="rounded-lg border border-mocha/50 bg-sky-blue/20 px-2.5 py-1 text-xs font-semibold text-espresso"
                  >
                    Typed <strong className="underline">{m.typed}</strong> → Expected{' '}
                    <strong className="text-steel-blue">{m.expected}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="primary" onClick={handleRestart}>
              <RotateCcw className="h-3.5 w-3.5" />
              Practice Typing Again
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
};
