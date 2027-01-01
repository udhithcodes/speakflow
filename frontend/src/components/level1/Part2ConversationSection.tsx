import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  MessageSquare,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
  Users,
  Volume2,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import type { Level1ConversationLine } from '../../types/api';
import {
  speakflowAudioManager,
  type SpeechPlaybackSnapshot,
} from '../../utils/tamilAudioPlayer';
import { Badge, Button, Card } from '../ui';
import { VoiceListenButton } from '../TamilVoiceButton';

interface Part2ConversationSectionProps {
  dayNumber: number;
  speakers: string[];
  lines: Level1ConversationLine[];
  completed: boolean;
  savedLinesPracticed: number;
  onMarkComplete: (payload: {
    lines_practiced: number;
    role_play_completed: boolean;
  }) => Promise<void> | void;
}

const LINES_PER_PAGE = 15;

function compareWords(expected: string, spoken: string) {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9'\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  const expWords = clean(expected);
  const spokenSet = new Set(clean(spoken));
  const matched = expWords.filter((w) => spokenSet.has(w));
  const missing = expWords.filter((w) => !spokenSet.has(w));
  return { matched, missing, total: expWords.length };
}

export const Part2ConversationSection: React.FC<Part2ConversationSectionProps> = ({
  dayNumber,
  speakers,
  lines,
  completed,
  savedLinesPracticed,
  onMarkComplete,
}) => {
  const { pushToast } = useToast();
  const [pageIndex, setPageIndex] = useState(0);
  const [showAllLines, setShowAllLines] = useState(false);
  const [practicedLineNumbers, setPracticedLineNumbers] = useState<number[]>([]);
  const [markingComplete, setMarkingComplete] = useState(false);

  // Interactive Role-Play Mode state
  const [rolePlayMode, setRolePlayMode] = useState(false);
  const primaryA = speakers[0] || lines[0]?.speaker || 'Person A';
  const primaryB = speakers[1] || 'Person B';
  const [studentSpeaker, setStudentSpeaker] = useState(primaryB);
  const [rolePlayIdx, setRolePlayIdx] = useState(0);
  const [rolePlayTurnsDone, setRolePlayTurnsDone] = useState(0);
  const [listeningSpeech, setListeningSpeech] = useState(false);
  const [recognizedText, setRecognizedText] = useState('');
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [localReplyUrl, setLocalReplyUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const fullConversationId = `day-${dayNumber}-full-conv-page-${pageIndex}-${showAllLines ? 'all' : 'page'}`;

  // Track active playback ONLY when this component's full conversation player is active
  const [audioSnap, setAudioSnap] = useState<SpeechPlaybackSnapshot>(() => {
    const snap = speakflowAudioManager.getSnapshot();
    return snap.activeItemId === fullConversationId
      ? snap
      : { activeItemId: null, status: 'idle', currentSentenceIndex: 0, totalSentences: 0 };
  });

  useEffect(() => {
    const unsub = speakflowAudioManager.subscribe((snap) => {
      const next: SpeechPlaybackSnapshot =
        snap.activeItemId === fullConversationId
          ? snap
          : { activeItemId: null, status: 'idle', currentSentenceIndex: 0, totalSentences: 0 };
      setAudioSnap((prev) =>
        prev.activeItemId === next.activeItemId &&
        prev.status === next.status &&
        prev.currentSentenceIndex === next.currentSentenceIndex &&
        prev.totalSentences === next.totalSentences
          ? prev
          : next
      );
    });
    return () => {
      unsub();
      if (localReplyUrl) URL.revokeObjectURL(localReplyUrl);
    };
  }, [fullConversationId, localReplyUrl]);

  const totalPages = Math.max(1, Math.ceil(lines.length / LINES_PER_PAGE));
  const visibleLines = useMemo(() => {
    if (showAllLines) return lines;
    const start = pageIndex * LINES_PER_PAGE;
    return lines.slice(start, start + LINES_PER_PAGE);
  }, [lines, pageIndex, showAllLines]);

  const isPlayingFull =
    audioSnap.activeItemId === fullConversationId &&
    (audioSnap.status === 'playing' || audioSnap.status === 'paused' || audioSnap.status === 'loading');

  // Ordered full-section playback using existing ordered-sentence queue (1., 2., 3. stripped)
  const fullSectionSpeechText = useMemo(() => {
    return visibleLines
      .map((ln, idx) => `${idx + 1}. ${ln.text}`)
      .join('\n');
  }, [visibleLines]);

  const activeSpokenVisibleIdx =
    audioSnap.activeItemId === fullConversationId && audioSnap.status === 'playing'
      ? audioSnap.currentSentenceIndex
      : -1;

  const handleToggleLinePracticed = (lineNum: number) => {
    setPracticedLineNumbers((prev) =>
      prev.includes(lineNum) ? prev : [...prev, lineNum]
    );
  };

  // Role-play helpers
  const partnerSpeaker = studentSpeaker === primaryA ? primaryB : primaryA;
  const studentTurnIndices = useMemo(
    () =>
      lines
        .map((ln, idx) => ({ ln, idx }))
        .filter((x) => x.ln.speaker === studentSpeaker)
        .map((x) => x.idx),
    [lines, studentSpeaker]
  );

  const safeRolePlayCursor = Math.min(rolePlayIdx, Math.max(0, studentTurnIndices.length - 1));
  const targetStudentIdx = studentTurnIndices[safeRolePlayCursor] ?? 0;
  const targetStudentLine = lines[targetStudentIdx];
  const partnerPrevLine = targetStudentIdx > 0 ? lines[targetStudentIdx - 1] : null;

  const handleStartRolePlayReplyCheck = async () => {
    setRecognizedText('');
    setSpeechNotice(null);

    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    // Start local mic recording alongside optional SpeechRecognition for playback
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const rec = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          if (localReplyUrl) URL.revokeObjectURL(localReplyUrl);
          setLocalReplyUrl(URL.createObjectURL(blob));
        };
        mediaRecorderRef.current = rec;
        rec.start();
        setIsRecordingClip(true);
      } catch {
        setSpeechNotice(
          'Microphone permission denied. You can read the highlighted line aloud cleanly.'
        );
      }
    }

    if (SpeechRecognitionCtor) {
      try {
        const sr = new SpeechRecognitionCtor() as {
          lang: string;
          interimResults: boolean;
          onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
          onerror: () => void;
          onend: () => void;
          start: () => void;
          stop: () => void;
        };
        sr.lang = 'en-US';
        sr.interimResults = false;
        sr.onresult = (ev) => {
          const transcript = ev.results?.[0]?.[0]?.transcript || '';
          setRecognizedText(transcript);
        };
        sr.onerror = () => {
          setListeningSpeech(false);
        };
        sr.onend = () => {
          setListeningSpeech(false);
        };
        recognitionRef.current = sr;
        setListeningSpeech(true);
        sr.start();
      } catch {
        setSpeechNotice(
          'Speech transcription is not supported in this browser; replay your recorded voice to self-check.'
        );
      }
    } else {
      setSpeechNotice(
        'Note: Automated speech recognition is unavailable in this browser; record and replay your line to check clarity.'
      );
    }
  };

  const handleStopRolePlayReply = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingClip(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setListeningSpeech(false);
    if (targetStudentLine) {
      handleToggleLinePracticed(targetStudentLine.line_number);
    }
  };

  const handleNextRolePlayTurn = () => {
    setRecognizedText('');
    setSpeechNotice(null);
    if (localReplyUrl) {
      URL.revokeObjectURL(localReplyUrl);
      setLocalReplyUrl(null);
    }
    setRolePlayTurnsDone((c) => c + 1);
    setRolePlayIdx((i) => Math.min(studentTurnIndices.length - 1, i + 1));
  };

  const totalPracticedCount = Math.max(
    savedLinesPracticed,
    practicedLineNumbers.length + rolePlayTurnsDone
  );

  const handleCompletePart2 = async () => {
    setMarkingComplete(true);
    try {
      await onMarkComplete({
        lines_practiced: Math.max(1, totalPracticedCount),
        role_play_completed: rolePlayTurnsDone > 0 || rolePlayMode,
      });
    } finally {
      setMarkingComplete(false);
    }
  };

  const comparison =
    recognizedText && targetStudentLine
      ? compareWords(targetStudentLine.text, recognizedText)
      : null;

  return (
    <Card tone="ice" className="space-y-5 border-mocha/55">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mocha/35 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="steel">PART 2 – CONVERSATION PRACTICE</Badge>
            <Badge tone="sky">{lines.length} Dialogue Lines</Badge>
            {completed && (
              <Badge tone="espresso">
                <CheckCircle2 className="h-3.5 w-3.5 text-sky-blue" /> Completed
              </Badge>
            )}
          </div>
          <h2 className="text-xl font-extrabold text-espresso">
            Everyday &amp; Professional Conversation Practice
          </h2>
          <p className="text-xs font-medium text-steel-blue">
            Listen to natural English dialogues, replay individual lines, practice speaking aloud,
            and use Interactive Role-Play Mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={rolePlayMode ? 'highlight' : 'secondary'}
            onClick={() => setRolePlayMode((v) => !v)}
          >
            <Users className="h-4 w-4" />
            {rolePlayMode ? 'Exit Role-Play Mode' : 'Interactive Role-Play'}
          </Button>

          {isPlayingFull ? (
            <div className="inline-flex items-center gap-1 rounded-xl border border-steel-blue bg-sky-blue/30 px-2.5 py-1.5">
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() =>
                  audioSnap.status === 'playing'
                    ? speakflowAudioManager.pause(fullConversationId)
                    : speakflowAudioManager.resume(fullConversationId, (m) => pushToast(m))
                }
              >
                {audioSnap.status === 'playing' ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Resume
                  </>
                )}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => speakflowAudioManager.stop(fullConversationId)}
              >
                <Square className="h-3.5 w-3.5" /> Stop
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() =>
                void speakflowAudioManager.play(fullConversationId, fullSectionSpeechText, {
                  language: 'en',
                  orderedSentences: true,
                  onError: (msg) => pushToast(msg),
                })
              }
            >
              <Volume2 className="h-4 w-4" />
              Listen Full Section ({visibleLines.length} lines)
            </Button>
          )}
        </div>
      </div>

      {/* Role-Play Practice Panel */}
      {rolePlayMode && targetStudentLine && (
        <Card tone="espresso" className="space-y-4 border-mocha/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Badge tone="sky">Interactive Role-Play Mode</Badge>
              <p className="mt-1 text-xs font-medium text-ice-white/85">
                AI plays <strong>{partnerSpeaker}</strong> • You speak{' '}
                <strong>{studentSpeaker}</strong> (Turn {safeRolePlayCursor + 1} of{' '}
                {studentTurnIndices.length})
              </p>
            </div>
            <div className="flex items-center gap-2">
              {[primaryA, primaryB].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    setStudentSpeaker(sp);
                    setRolePlayIdx(0);
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    studentSpeaker === sp
                      ? 'border-sky-blue bg-sky-blue text-espresso'
                      : 'border-mocha bg-steel-blue/30 text-ice-white hover:bg-steel-blue/60'
                  }`}
                >
                  Play {sp}
                </button>
              ))}
            </div>
          </div>

          {partnerPrevLine && (
            <div className="rounded-xl border border-mocha/60 bg-steel-blue/25 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-sky-blue">
                  Partner ({partnerPrevLine.speaker} • Line #{partnerPrevLine.line_number})
                </span>
                <VoiceListenButton
                  itemId={`rp-partner-${partnerPrevLine.line_number}`}
                  language="en"
                  text={partnerPrevLine.text}
                  label="Hear Partner Line"
                />
              </div>
              <p className="text-sm font-semibold text-ice-white">{partnerPrevLine.text}</p>
            </div>
          )}

          <div className="rounded-xl border border-sky-blue/70 bg-ice-white p-4 space-y-3 text-espresso">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-steel-blue">
                Your Turn ({targetStudentLine.speaker} • Line #{targetStudentLine.line_number})
              </span>
              <VoiceListenButton
                itemId={`rp-expected-${targetStudentLine.line_number}`}
                language="en"
                text={targetStudentLine.text}
                label="Hear Model Reply"
              />
            </div>
            <p className="text-base font-bold text-espresso">{targetStudentLine.text}</p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!isRecordingClip && !listeningSpeech ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => void handleStartRolePlayReplyCheck()}
                >
                  <Mic className="h-3.5 w-3.5" />
                  Record &amp; Speak Reply
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="highlight"
                  onClick={handleStopRolePlayReply}
                >
                  <Square className="h-3.5 w-3.5" />
                  Stop Speaking
                </Button>
              )}

              <Button type="button" size="sm" variant="secondary" onClick={handleNextRolePlayTurn}>
                Next Role-Play Turn →
              </Button>
            </div>

            {localReplyUrl && (
              <div className="pt-1">
                <audio controls src={localReplyUrl} className="w-full h-9" />
              </div>
            )}

            {speechNotice && (
              <p className="text-xs font-semibold text-steel-blue">{speechNotice}</p>
            )}

            {comparison && (
              <div className="rounded-xl border border-sky-blue bg-sky-blue/25 p-3 space-y-1 text-xs">
                <p className="font-bold text-espresso">
                  Recognized speech: “{recognizedText}”
                </p>
                <p className="font-semibold text-steel-blue">
                  Words matched: {comparison.matched.length} / {comparison.total}
                  {comparison.missing.length > 0
                    ? ` • Missing or unclear: ${comparison.missing.join(', ')}`
                    : ' • Great complete sentence match!'}
                </p>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Scene / Page Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mocha/45 bg-sky-blue/15 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {Array.from({ length: totalPages }, (_, idx) => {
            const startNum = idx * LINES_PER_PAGE + 1;
            const endNum = Math.min(lines.length, (idx + 1) * LINES_PER_PAGE);
            const active = !showAllLines && pageIndex === idx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setShowAllLines(false);
                  setPageIndex(idx);
                }}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                  active
                    ? 'border-steel-blue bg-steel-blue text-ice-white'
                    : 'border-mocha/60 bg-ice-white text-espresso hover:border-steel-blue'
                }`}
              >
                Lines {startNum}–{endNum}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowAllLines((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
              showAllLines
                ? 'border-steel-blue bg-espresso text-ice-white'
                : 'border-mocha/60 bg-ice-white text-espresso hover:border-steel-blue'
            }`}
          >
            {showAllLines ? `Paged (${LINES_PER_PAGE}/view)` : `Show All ${lines.length}`}
          </button>
        </div>

        <span className="text-xs font-bold text-steel-blue">
          Practiced: {totalPracticedCount} lines
        </span>
      </div>

      {/* Dialogue Lines List */}
      <div className="space-y-2.5 max-h-[34rem] overflow-y-auto pr-1">
        {visibleLines.map((ln, idx) => {
          const isSpeakerA = ln.speaker === primaryA;
          const lineItemId = `day-${dayNumber}-conv-line-${ln.line_number}`;
          const isIndividuallyActive =
            audioSnap.activeItemId === lineItemId && audioSnap.status === 'playing';
          const isHighlighted = isIndividuallyActive || idx === activeSpokenVisibleIdx;
          const isPracticed = practicedLineNumbers.includes(ln.line_number);

          return (
            <div
              key={ln.line_number}
              className={`rounded-xl border p-3.5 transition-colors flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${
                isHighlighted
                  ? 'border-steel-blue bg-sky-blue/35 shadow-card'
                  : 'border-mocha/45 bg-ice-white'
              }`}
            >
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-steel-blue">
                    #{ln.line_number}
                  </span>
                  <span
                    className={`inline-block rounded-lg px-2 py-0.5 text-xs font-extrabold ${
                      isSpeakerA
                        ? 'bg-steel-blue text-ice-white'
                        : 'bg-sky-blue text-espresso border border-steel-blue/40'
                    }`}
                  >
                    {ln.speaker}:
                  </span>
                  {isPracticed && (
                    <span className="text-[11px] font-bold text-steel-blue">
                      ✓ Practiced aloud
                    </span>
                  )}
                </div>
                <p className="text-sm font-semibold text-espresso leading-relaxed">
                  {ln.text}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <VoiceListenButton
                  itemId={lineItemId}
                  language="en"
                  text={ln.text}
                  label="Listen"
                  onListen={() => handleToggleLinePracticed(ln.line_number)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant={isPracticed ? 'highlight' : 'outline'}
                  onClick={() => handleToggleLinePracticed(ln.line_number)}
                  title="Mark this line as read aloud"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  {isPracticed ? 'Spoken' : 'Practice'}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Part 2 Completion Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mocha/40 pt-4">
        <p className="text-xs font-semibold text-steel-blue">
          {completed
            ? 'Part 2 Conversation Practice is completed and saved.'
            : 'Listen, practice dialogue lines or Role-Play turns, then mark Part 2 completed.'}
        </p>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={completed ? 'highlight' : 'primary'}
            loading={markingComplete}
            onClick={() => void handleCompletePart2()}
          >
            {completed ? (
              <>
                <CheckCircle2 className="h-4 w-4" /> Part 2 Completed (Save Again)
              </>
            ) : (
              <>
                <RotateCcw className="h-4 w-4" /> Complete Part 2 Conversation
              </>
            )}
          </Button>
        </div>
      </div>
    </Card>
  );
};
