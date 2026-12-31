import React, { useEffect, useState } from 'react';
import { Loader2, Pause, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
  tamilAudioManager,
  type TamilPlaybackSnapshot,
  type TamilSpeed,
} from '../utils/tamilAudioPlayer';

interface TamilVoiceButtonProps {
  itemId: string;
  text?: string | null;
  label?: string;
  speed?: TamilSpeed;
  className?: string;
}

/**
 * Listen button and active playback controls (Pause / Resume / Replay / Stop)
 * for Tamil vocabulary meanings and Tamil example sentences.
 */
export const TamilVoiceButton: React.FC<TamilVoiceButtonProps> = ({
  itemId,
  text,
  label = 'Listen',
  speed = 'normal',
  className = '',
}) => {
  const { pushToast } = useToast();
  const [snapshot, setSnapshot] = useState<TamilPlaybackSnapshot>(() =>
    tamilAudioManager.getSnapshot()
  );

  useEffect(() => {
    const unsubscribe = tamilAudioManager.subscribe(setSnapshot);
    return () => {
      unsubscribe();
      tamilAudioManager.stop(itemId);
    };
  }, [itemId]);

  const cleanText = text?.trim() ?? '';
  if (!cleanText) return null;

  const isThisItem = snapshot.activeItemId === itemId;
  const status = isThisItem ? snapshot.status : 'idle';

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
              ? tamilAudioManager.pause(itemId)
              : tamilAudioManager.resume(itemId, handleError)
          }
          className="inline-flex items-center gap-1 rounded-lg bg-steel-blue px-2 py-1 text-[11px] font-bold text-ice-white hover:bg-espresso transition-colors cursor-pointer"
          aria-label={isPlaying ? 'Pause Tamil voice' : 'Resume Tamil voice'}
        >
          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {isPlaying ? 'Pause' : 'Resume'}
        </button>

        <button
          type="button"
          onClick={() => void tamilAudioManager.replay(itemId, cleanText, speed, handleError)}
          className="inline-flex items-center gap-1 rounded-lg border border-mocha/70 bg-ice-white px-2 py-1 text-[11px] font-bold text-espresso hover:border-steel-blue hover:bg-sky-blue/35 transition-colors cursor-pointer"
          aria-label="Replay Tamil voice"
          title="Replay"
        >
          <RotateCcw className="h-3 w-3 text-steel-blue" />
          Replay
        </button>

        <button
          type="button"
          onClick={() => tamilAudioManager.stop(itemId)}
          className="inline-flex items-center gap-1 rounded-lg border border-mocha/70 bg-ice-white px-2 py-1 text-[11px] font-bold text-espresso hover:border-steel-blue hover:bg-sky-blue/35 transition-colors cursor-pointer"
          aria-label="Stop Tamil voice"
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
      onClick={() => void tamilAudioManager.play(itemId, cleanText, speed, handleError)}
      className={`inline-flex items-center gap-1.5 rounded-xl border border-mocha bg-ice-white px-2.5 py-1 text-xs font-bold text-espresso hover:border-steel-blue hover:bg-sky-blue/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel-blue transition-colors cursor-pointer ${className}`}
      aria-label={`Listen to Tamil pronunciation: ${cleanText}`}
    >
      <Volume2 className="h-3.5 w-3.5 text-steel-blue" />
      <span>{label}</span>
    </button>
  );
};
