import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, EyeOff, Headphones, RotateCcw, Square, Volume2 } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import {
  speakflowAudioManager,
  type SpeechPlaybackSnapshot,
} from '../../utils/tamilAudioPlayer';
import { Badge, Button, Card, ConfidenceSelector, LoadingState, PageHeader } from '../../components/ui';

export const ListeningLabPage: React.FC = () => {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [difficulty, setDifficulty] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number>(1.0);
  const [replayCount, setReplayCount] = useState<number>(1);
  const [showTranscript, setShowTranscript] = useState<boolean>(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [confidences, setConfidences] = useState<Record<number, number>>({});
  const [result, setResult] = useState<{
    score: number;
    results: Array<{
      question: string;
      selected_answer: string;
      correct_answer: string;
      is_correct: boolean;
      confidence?: number | null;
    }>;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [audioSnap, setAudioSnap] = useState<SpeechPlaybackSnapshot>(() =>
    speakflowAudioManager.getSnapshot()
  );

  useEffect(() => {
    const unsub = speakflowAudioManager.subscribe(setAudioSnap);
    return () => {
      unsub();
      speakflowAudioManager.stop('listening-lab-dialogue');
    };
  }, []);

  const exercisesQuery = useQuery({
    queryKey: ['listening-exercises', difficulty],
    queryFn: () => speakflowApi.listListeningExercises(difficulty || undefined),
  });

  const exercises = exercisesQuery.data || [];
  const active = exercises.find((e) => e.id === selectedId) || exercises[0] || null;
  const isPlayingDialogue =
    audioSnap.activeItemId === 'listening-lab-dialogue' && audioSnap.status !== 'idle';

  const playDialogue = (text: string) => {
    const preset = speed <= 0.8 ? 'slow' : speed >= 1.15 ? 'fast' : 'normal';
    void speakflowAudioManager.play('listening-lab-dialogue', text, {
      language: 'en',
      speed: preset,
      orderedSentences: true,
      forceRestart: true,
      onError: (msg) => pushToast(msg),
    });
    setReplayCount((c) => c + 1);
  };

  const handleSubmit = async () => {
    if (!active) return;
    const answeredIndices = Object.keys(answers).map(Number);
    if (answeredIndices.some((idx) => !confidences[idx])) {
      pushToast('Please select how confident you are for each answered question.');
      return;
    }
    setSubmitting(true);
    try {
      const payloadAnswers = Object.entries(answers).map(([idx, selected_answer]) => ({
        question_index: Number(idx),
        selected_answer,
        confidence: confidences[Number(idx)],
      }));
      const res = await speakflowApi.submitListeningAttempt(active.id, {
        answers: payloadAnswers,
        playback_speed: speed,
        replay_count: replayCount,
      });
      setResult(res);
      pushToast(`Listening score: ${res.score}% (+20 XP)`, 'success');
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Listening Lab"
        subtitle="Train your ear with everyday dialogues, adjustable speaking speeds, and comprehension checks."
      />

      <div className="flex flex-wrap gap-2">
        {[
          { val: '', label: 'All Levels' },
          { val: 'beginner', label: 'Beginner' },
          { val: 'intermediate', label: 'Intermediate' },
          { val: 'advanced', label: 'Advanced' },
        ].map((f) => (
          <button
            type="button"
            key={f.val || 'all'}
            onClick={() => {
              setDifficulty(f.val);
              setSelectedId(null);
              setResult(null);
              setAnswers({});
              setConfidences({});
            }}
            className={`rounded-xl border px-4 py-2 text-xs font-bold cursor-pointer ${difficulty === f.val
              ? 'bg-steel-blue text-ice-white border-steel-blue shadow-card'
              : 'bg-ice-white text-espresso border-mocha/70 hover:border-steel-blue'
              }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {exercisesQuery.isLoading ? (
        <LoadingState compact label="Loading listening dialogues..." />
      ) : !active ? (
        <Card tone="ice" className="border-mocha/55">
          <p className="text-sm font-semibold text-steel-blue">No listening exercises found.</p>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-3">
            {exercises.map((ex) => (
              <button
                type="button"
                key={ex.id}
                onClick={() => {
                  setSelectedId(ex.id);
                  setAnswers({});
                  setConfidences({});
                  setResult(null);
                  setReplayCount(1);
                }}
                className={`w-full rounded-xl border p-4 text-left transition-all cursor-pointer ${active.id === ex.id
                  ? 'border-steel-blue bg-sky-blue/35 text-espresso shadow-card'
                  : 'border-mocha/60 bg-ice-white text-espresso hover:border-steel-blue'
                  }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold uppercase ${active.id === ex.id ? 'text-steel-blue' : 'text-mocha'
                      }`}
                  >
                    {ex.difficulty_level}
                  </span>
                  <Headphones className="h-4 w-4 text-steel-blue" />
                </div>
                <p className="mt-1 font-bold">{ex.title}</p>
                <p className="text-xs mt-0.5 text-steel-blue">{ex.situation}</p>
              </button>
            ))}
          </div>

          <Card tone="ice" className="lg:col-span-8 space-y-5 border-mocha/55">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Badge tone="sky" className="capitalize">
                  {active.difficulty_level}
                </Badge>
                <h2 className="mt-2 text-xl font-bold text-espresso">{active.title}</h2>
                <p className="text-sm font-medium text-steel-blue">{active.situation}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {([0.75, 1.0, 1.2] as const).map((s) => (
                  <button
                    type="button"
                    key={s}
                    onClick={() => setSpeed(s)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${speed === s
                      ? 'bg-sky-blue text-espresso border-steel-blue'
                      : 'bg-ice-white text-espresso border-mocha/70 hover:border-steel-blue'
                      }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-mocha/50 bg-espresso p-4">
              <Button
                type="button"
                variant="highlight"
                onClick={() =>
                  playDialogue(
                    active.dialogue_lines.map((l) => `${l.speaker} says: ${l.text}`).join('. ')
                  )
                }
              >
                <Volume2 className="h-4 w-4" />
                Play Conversation
              </Button>
              <Button
                type="button"
                variant="outlineDark"
                onClick={() =>
                  playDialogue(
                    active.dialogue_lines.map((l) => `${l.speaker} says: ${l.text}`).join('. ')
                  )
                }
              >
                <RotateCcw className="h-4 w-4" />
                Replay ({replayCount})
              </Button>
              {isPlayingDialogue && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => speakflowAudioManager.stop('listening-lab-dialogue')}
                >
                  <Square className="h-4 w-4" />
                  Stop Audio
                </Button>
              )}
              <Button
                type="button"
                variant="outlineDark"
                onClick={() => setShowTranscript((v) => !v)}
              >
                {showTranscript ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {showTranscript ? 'Hide Transcript' : 'Show Transcript'}
              </Button>
            </div>

            {showTranscript && (
              <div className="rounded-xl border border-sky-blue bg-sky-blue/20 p-4 space-y-2 text-espresso">
                {active.dialogue_lines.map((line, i) => (
                  <p key={i} className="text-sm font-medium">
                    <span className="font-extrabold text-steel-blue">{line.speaker}:</span>{' '}
                    {line.text}
                  </p>
                ))}
              </div>
            )}

            {/* Vocabulary explanations */}
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-espresso">Key Expressions</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {active.vocabulary_notes.map((vn, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-mocha/50 bg-ice-white p-3 text-xs"
                  >
                    <p className="font-bold text-espresso">{vn.word}</p>
                    <p className="text-espresso font-medium mt-0.5">{vn.en}</p>
                    <p className="text-steel-blue font-medium mt-0.5">{vn.ta}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Comprehension Questions */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-espresso">Comprehension Check</h3>
              {active.questions.map((q, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-mocha/50 bg-ice-white p-4 space-y-2"
                >
                  <p className="text-sm font-bold text-espresso">
                    {idx + 1}. {q.question}
                  </p>
                  <div className="space-y-1.5">
                    {q.options.map((opt) => (
                      <button
                        type="button"
                        key={opt}
                        onClick={() => setAnswers((prev) => ({ ...prev, [idx]: opt }))}
                        className={`w-full rounded-xl border px-3 py-2 text-left text-xs font-semibold cursor-pointer ${answers[idx] === opt
                          ? 'bg-sky-blue text-espresso border-steel-blue shadow-card'
                          : 'bg-ice-white text-espresso border-mocha/60 hover:bg-sky-blue/25 hover:border-steel-blue'
                          }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  <ConfidenceSelector
                    value={confidences[idx]}
                    onChange={(lvl) => setConfidences((prev) => ({ ...prev, [idx]: lvl }))}
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                variant="primary"
                loading={submitting}
                onClick={() => void handleSubmit()}
              >
                <CheckCircle2 className="h-4 w-4" />
                Submit Listening Answers
              </Button>
              {result && <Badge tone="sky">Score: {result.score}%</Badge>}
            </div>

            {result && result.results.length > 0 && (
              <div className="space-y-2 rounded-xl border border-sky-blue bg-sky-blue/20 p-4 text-xs text-espresso">
                {result.results.map((r, i) => (
                  <p key={i}>
                    <strong className="text-steel-blue">Q{i + 1}:</strong>{' '}
                    {r.is_correct ? 'Correct' : `Expected: "${r.correct_answer}"`}
                    {r.confidence ? ` • Confidence: ${r.confidence}/5` : ''}
                  </p>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};
