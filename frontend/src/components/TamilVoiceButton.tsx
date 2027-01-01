import React, { useEffect, useId, useState } from 'react';
import { Loader2, Pause, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { extractOrderedSentences } from '../utils/sentenceSpeech';
import {
  speakflowAudioManager,
  type SpeechLanguage,
  type SpeechPlaybackStatus,
  type SpeechSpeed,
} from '../utils/tamilAudioPlayer';

interface VoiceListenButtonProps {
  itemId?: string;
  text?: string | null;
  language: SpeechLanguage;
  label?: string;
  speed?: SpeechSpeed;
  orderedSentences?: boolean;
  className?: string;
  onListen?: () => void;
}

/**
 * Shared Listen button and playback controls (Pause / Resume / Replay / Stop)
 * for English words, ordered English example sentences, Tamil meanings, and
 * ordered Tamil example sentences. Uses a single global manager to prevent overlap.
 */
export const VoiceListenButton: React.FC<VoiceListenButtonProps> = ({
  itemId,
  text,
  language,
  label = 'Listen',
  speed = 'normal',
  orderedSentences = false,
  className = '',
  onListen,
}) => {
  const autoId = useId();
  const effectiveId = itemId || `voice-${language}-${autoId}`;
  const { pushToast } = useToast();
  const [status, setStatus] = useState<SpeechPlaybackStatus>(() => {
    const snap = speakflowAudioManager.getSnapshot();
    return snap.activeItemId === effectiveId ? snap.status : 'idle';
  });

  useEffect(() => {
    const unsubscribe = speakflowAudioManager.subscribe((snap) => {
      const nextStatus: SpeechPlaybackStatus =
        snap.activeItemId === effectiveId ? snap.status : 'idle';
      setStatus((prev) => (prev === nextStatus ? prev : nextStatus));
    });
    return () => {
      unsubscribe();
      speakflowAudioManager.stop(effectiveId);
    };
  }, [effectiveId]);

  const cleanText = text?.trim() ?? '';
  if (!cleanText) return null;

  const handleError = (msg: string) => {
    pushToast(msg);
  };

  if (status === 'loading') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-lg border border-steel-blue bg-sky-blue/30 px-2.5 py-1 text-xs font-bold text-espresso ${className}`}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-steel-blue" />
        Loading…
      </span>
    );
  }

  if (status === 'playing' || status === 'paused') {
    const isPlaying = status === 'playing';
    const langName = language === 'ta' ? 'Tamil' : 'English';
    return (
      <div
        className={`inline-flex flex-wrap items-center gap-1 rounded-xl border border-steel-blue bg-sky-blue/25 px-2 py-1 ${className}`}
      >
        {isPlaying ? (
          <span className="inline-flex items-end gap-0.5 px-1 h-3.5" aria-hidden="true">
            <span className="w-0.5 h-2 rounded-full bg-steel-blue speakflow-wave-bar" />
            <span
              className="w-0.5 h-3.5 rounded-full bg-espresso speakflow-wave-bar"
              style={{ animationDelay: '0.18s' }}
            />
            <span
              className="w-0.5 h-2.5 rounded-full bg-steel-blue speakflow-wave-bar"
              style={{ animationDelay: '0.32s' }}
            />
          </span>
        ) : (
          <Volume2 className="h-3.5 w-3.5 text-steel-blue ml-0.5" />
        )}

        <button
          type="button"
          onClick={() =>
            isPlaying
              ? speakflowAudioManager.pause(effectiveId)
              : speakflowAudioManager.resume(effectiveId, handleError)
          }
          className="inline-flex items-center gap-1 rounded-lg bg-steel-blue px-2 py-1 text-[11px] font-bold text-ice-white hover:bg-espresso transition-colors cursor-pointer"
          aria-label={isPlaying ? `Pause ${langName} audio` : `Resume ${langName} audio`}
        >
          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {isPlaying ? 'Pause' : 'Resume'}
        </button>

        <button
          type="button"
          onClick={() =>
            void speakflowAudioManager.replay(effectiveId, cleanText, {
              language,
              speed,
              orderedSentences,
              onError: handleError,
            })
          }
          className="inline-flex items-center gap-1 rounded-lg border border-mocha/70 bg-ice-white px-2 py-1 text-[11px] font-bold text-espresso hover:border-steel-blue hover:bg-sky-blue/35 transition-colors cursor-pointer"
          aria-label={`Replay ${langName} audio`}
          title="Replay"
        >
          <RotateCcw className="h-3 w-3 text-steel-blue" />
          Replay
        </button>

        <button
          type="button"
          onClick={() => speakflowAudioManager.stop(effectiveId)}
          className="inline-flex items-center gap-1 rounded-lg border border-mocha/70 bg-ice-white px-2 py-1 text-[11px] font-bold text-espresso hover:border-steel-blue hover:bg-sky-blue/35 transition-colors cursor-pointer"
          aria-label={`Stop ${langName} audio`}
          title="Stop"
        >
          <Square className="h-2.5 w-2.5 fill-espresso" />
          Stop
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onMouseEnter={() =>
        speakflowAudioManager.prefetch(cleanText, {
          language,
          speed,
          orderedSentences,
        })
      }
      onFocus={() =>
        speakflowAudioManager.prefetch(cleanText, {
          language,
          speed,
          orderedSentences,
        })
      }
      onTouchStart={() =>
        speakflowAudioManager.prefetch(cleanText, {
          language,
          speed,
          orderedSentences,
        })
      }
      onClick={() => {
        onListen?.();
        void speakflowAudioManager.play(effectiveId, cleanText, {
          language,
          speed,
          orderedSentences,
          onError: handleError,
        });
      }}
      className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border border-mocha bg-ice-white px-2.5 py-1.5 text-xs font-bold text-espresso hover:border-steel-blue hover:bg-sky-blue/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel-blue transition-colors cursor-pointer ${className}`}
      aria-label={`Listen to ${language === 'ta' ? 'Tamil' : 'English'} audio: ${cleanText}`}
    >
      <Volume2 className="h-3.5 w-3.5 text-steel-blue shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
};

interface TamilVoiceButtonProps {
  itemId?: string;
  text?: string | null;
  label?: string;
  speed?: SpeechSpeed;
  orderedSentences?: boolean;
  className?: string;
  onListen?: () => void;
}

/** Convenience wrapper pre-configured for Indian Tamil (ta-IN) audio playback. */
export const TamilVoiceButton: React.FC<TamilVoiceButtonProps> = (props) => (
  <VoiceListenButton {...props} language="ta" />
);

/**
 * Render example sentences in guaranteed numerical order (1, 2, 3...) matching
 * the exact speech queue order. Single plain sentences render in quotes.
 */
export const OrderedSentenceList: React.FC<{
  text?: string | null;
  className?: string;
}> = ({ text, className = 'text-xs font-medium text-espresso leading-relaxed' }) => {
  const { items, isNumbered } = extractOrderedSentences(text);
  if (items.length === 0) return null;

  if (!isNumbered && items.length === 1) {
    return <p className={className}>“{items[0].text}”</p>;
  }

  return (
    <ol className={`space-y-1 ${className}`}>
      {items.map((item, idx) => (
        <li key={`${item.order}-${idx}`} className="flex items-start gap-1.5">
          <span className="font-bold text-steel-blue shrink-0">{item.order}.</span>
          <span>{item.text}</span>
        </li>
      ))}
    </ol>
  );
};
