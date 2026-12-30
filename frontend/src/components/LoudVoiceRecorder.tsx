import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2 } from 'lucide-react';
import { Button, Badge } from './ui';

interface LoudVoiceRecorderProps {
  onComplete: (result: { blob: Blob; durationSeconds: number; peakVolume: number }) => Promise<void> | void;
  saving?: boolean;
  consentChecked: boolean;
  onRequireConsent?: () => void;
  idleLabel?: string;
}

/** Records microphone audio with a live loudness level meter so students read sentences aloud clearly. */
export const LoudVoiceRecorder: React.FC<LoudVoiceRecorderProps> = ({
  onComplete,
  saving = false,
  consentChecked,
  onRequireConsent,
  idleLabel = 'Read Loudly & Record',
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [liveVolume, setLiveVolume] = useState(0);
  const [peakVolume, setPeakVolume] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const peakRef = useRef<number>(0);
  const elapsedRef = useRef<number>(0);

  const cleanupMeter = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  useEffect(() => cleanupMeter, []);

  const startRecording = async () => {
    if (!consentChecked) {
      onRequireConsent?.();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onRequireConsent?.();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      peakRef.current = 0;
      elapsedRef.current = 0;
      setPeakVolume(0);
      setLiveVolume(0);
      setElapsedSeconds(0);

      // Web Audio volume meter
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tickMeter = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sum += norm * norm;
          }
          const rms = Math.sqrt(sum / data.length);
          const scaled = Math.min(100, Math.round(rms * 320));
          setLiveVolume(scaled);
          if (scaled > peakRef.current) {
            peakRef.current = scaled;
            setPeakVolume(scaled);
          }
          rafRef.current = requestAnimationFrame(tickMeter);
        };
        rafRef.current = requestAnimationFrame(tickMeter);
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        cleanupMeter();
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        stream.getTracks().forEach((t) => t.stop());
        void onComplete({
          blob,
          durationSeconds: Math.max(1, elapsedRef.current),
          peakVolume: peakRef.current,
        });
      };

      recorder.start();
      recorderRef.current = recorder;
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSeconds(elapsedRef.current);
      }, 1000);
    } catch {
      onRequireConsent?.();
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setIsRecording(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {!isRecording ? (
          <Button type="button" size="sm" variant="primary" loading={saving} onClick={() => void startRecording()}>
            <Mic className="h-3.5 w-3.5" />
            {idleLabel}
          </Button>
        ) : (
          <Button type="button" size="sm" variant="secondary" onClick={stopRecording}>
            <Square className="h-3.5 w-3.5 text-blush-pink" />
            Stop & Save ({elapsedSeconds}s)
          </Button>
        )}
        {isRecording && (
          <Badge tone={liveVolume >= 25 ? 'blush' : 'midnight'}>
            <Volume2 className="h-3 w-3" />
            {liveVolume >= 25 ? `Loud & Clear (${liveVolume}%)` : `Speak Louder (${liveVolume}%)`}
          </Badge>
        )}
      </div>

      {isRecording && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-royal-plum/20 border border-soft-mauve/50">
          <div
            className="h-full bg-blush-pink transition-all duration-75"
            style={{ width: `${Math.max(5, liveVolume)}%` }}
          />
        </div>
      )}
      {!isRecording && peakVolume > 0 && (
        <p className="text-[11px] font-semibold text-soft-mauve">
          Peak vocal energy: {peakVolume}%
        </p>
      )}
    </div>
  );
};
