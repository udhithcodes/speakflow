import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, EyeOff, Headphones, RotateCcw, Volume2 } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import { Badge, Button, Card, LoadingState, PageHeader } from '../../components/ui';

export const ListeningLabPage: React.FC = () => {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [difficulty, setDifficulty] = useState<string>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number>(1.0);
  const [replayCount, setReplayCount] = useState<number>(1);
  const [showTranscript, setShowTranscript] = useState<boolean>(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [result, setResult] = useState<{
    score: number;
    results: Array<{ question: string; selected_answer: string; correct_answer: string; is_correct: boolean }>;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const exercisesQuery = useQuery({
    queryKey: ['listening-exercises', difficulty],
    queryFn: () => speakflowApi.listListeningExercises(difficulty || undefined),
  });

  const exercises = exercisesQuery.data || [];
  const active = exercises.find((e) => e.id === selectedId) || exercises[0] || null;

  const playDialogue = (text: string) => {
    if (!('speechSynthesis' in window)) {
      pushToast('Audio speech synthesis is unavailable in this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = speed;
    window.speechSynthesis.speak(utter);
    setReplayCount((c) => c + 1);
  };

  const handleSubmit = async () => {
    if (!active) return;
    setSubmitting(true);
    try {
      const payloadAnswers = Object.entries(answers).map(([idx, selected_answer]) => ({
        question_index: Number(idx),
        selected_answer,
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
            }}
            className={`rounded-2xl border px-4 py-2 text-xs font-bold cursor-pointer ${
              difficulty === f.val
                ? 'bg-primary text-cream border-primary'
                : 'bg-warm-neutral/60 text-primary border-muted-sage'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {exercisesQuery.isLoading ? (
        <LoadingState label="Loading listening dialogues..." />
      ) : !active ? (
        <Card tone="cream">
          <p className="text-sm font-semibold text-secondary">No listening exercises found.</p>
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
                  setResult(null);
                  setReplayCount(1);
                }}
                className={`w-full rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                  active.id === ex.id
                    ? 'border-primary bg-primary text-cream shadow-card'
                    : 'border-muted-sage bg-warm-neutral/60 text-primary hover:bg-soft-teal/25'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase opacity-80">
                    {ex.difficulty_level}
                  </span>
                  <Headphones className="h-4 w-4" />
                </div>
                <p className="mt-1 font-bold">{ex.title}</p>
                <p className="text-xs opacity-85 mt-0.5">{ex.situation}</p>
              </button>
            ))}
          </div>

          <Card tone="cream" className="lg:col-span-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Badge tone="soft" className="capitalize">
                  {active.difficulty_level}
                </Badge>
                <h2 className="mt-2 text-xl font-bold text-primary">{active.title}</h2>
                <p className="text-sm font-medium text-secondary">{active.situation}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {([0.75, 1.0, 1.2] as const).map((s) => (
                  <button
                    type="button"
                    key={s}
                    onClick={() => setSpeed(s)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      speed === s
                        ? 'bg-primary text-cream border-primary'
                        : 'bg-warm-neutral/50 text-primary border-muted-sage'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-muted-sage bg-warm-neutral/50 p-4">
              <Button
                type="button"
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
                variant="outline"
                onClick={() =>
                  playDialogue(
                    active.dialogue_lines.map((l) => `${l.speaker} says: ${l.text}`).join('. ')
                  )
                }
              >
                <RotateCcw className="h-4 w-4" />
                Replay ({replayCount})
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setShowTranscript((v) => !v)}
              >
                {showTranscript ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                {showTranscript ? 'Hide Transcript' : 'Show Transcript'}
              </Button>
            </div>

            {showTranscript && (
              <div className="rounded-2xl border border-muted-sage bg-warm-neutral/40 p-4 space-y-2">
                {active.dialogue_lines.map((line, i) => (
                  <p key={i} className="text-sm font-medium text-primary">
                    <span className="font-extrabold">{line.speaker}:</span> {line.text}
                  </p>
                ))}
              </div>
            )}

            {/* Vocabulary explanations */}
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-primary">Key Expressions</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {active.vocabulary_notes.map((vn, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-muted-sage bg-warm-neutral/40 p-3 text-xs"
                  >
                    <p className="font-bold text-primary">{vn.word}</p>
                    <p className="text-secondary font-medium mt-0.5">{vn.en}</p>
                    <p className="text-primary/80 font-medium mt-0.5">{vn.ta}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Comprehension Questions */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-primary">Comprehension Check</h3>
              {active.questions.map((q, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-muted-sage bg-warm-neutral/35 p-4 space-y-2"
                >
                  <p className="text-sm font-bold text-primary">
                    {idx + 1}. {q.question}
                  </p>
                  <div className="space-y-1.5">
                    {q.options.map((opt) => (
                      <button
                        type="button"
                        key={opt}
                        onClick={() => setAnswers((prev) => ({ ...prev, [idx]: opt }))}
                        className={`w-full rounded-xl border px-3 py-2 text-left text-xs font-semibold cursor-pointer ${
                          answers[idx] === opt
                            ? 'bg-primary text-cream border-primary'
                            : 'bg-cream text-primary border-muted-sage'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button type="button" loading={submitting} onClick={() => void handleSubmit()}>
                <CheckCircle2 className="h-4 w-4" />
                Submit Listening Answers
              </Button>
              {result && (
                <Badge tone="primary">Score: {result.score}%</Badge>
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
