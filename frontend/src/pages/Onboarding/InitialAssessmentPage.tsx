import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import { Badge, Button, Card, LoadingState, SpeakFlowLogo } from '../../components/ui';

export const InitialAssessmentPage: React.FC = () => {
  const { auth, refreshAuth } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const isTamil = auth?.profile.preferred_explanation_language === 'tamil';
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [speakingSample, setSpeakingSample] = useState('');
  const [confidence, setConfidence] = useState(3);
  const [submitting, setSubmitting] = useState(false);

  const questionsQuery = useQuery({
    queryKey: ['initial-assessment-questions'],
    queryFn: speakflowApi.getInitialAssessment,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const answers = Object.entries(selectedAnswers).map(([question_id, selected_answer]) => ({
        question_id,
        selected_answer,
      }));
      await speakflowApi.submitInitialAssessment({
        answers,
        short_speaking_response: speakingSample,
        self_reported_confidence: confidence,
      });
      await speakflowApi.completeOnboarding();
      await refreshAuth();
      pushToast('Initial communication profile saved!', 'success');
      navigate('/welcome');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkipToWelcome = async () => {
    setSubmitting(true);
    try {
      await speakflowApi.completeOnboarding();
      await refreshAuth();
      navigate('/welcome');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (questionsQuery.isLoading) {
    return (
      <div className="min-h-screen bg-cream p-6">
        <LoadingState label="Preparing beginner-friendly check-in..." />
      </div>
    );
  }

  const questions = questionsQuery.data || [];

  return (
    <div className="min-h-screen bg-cream text-primary px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6 animate-fade-in">
        <div className="flex items-center justify-between">
          <SpeakFlowLogo />
          <Badge tone="soft">Step 3 of 4 • Warm-up Check</Badge>
        </div>

        <Card tone="warm" className="p-6 sm:p-8 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <h1 className="text-2xl font-bold text-primary">Initial English Check-In</h1>
          </div>
          <p className="text-sm font-medium text-secondary">
            This friendly check helps tailor SpeakFlow to your comfort level. It never locks or
            blocks any lesson.
          </p>
        </Card>

        <form onSubmit={handleSubmit} className="space-y-5">
          {questions.map((q, idx) => (
            <Card key={q.id} tone="cream" className="space-y-3">
              <div className="flex items-center justify-between">
                <Badge tone="warm">{q.skill_category.replace('_', ' ')}</Badge>
                <span className="text-xs font-bold text-secondary">
                  Question {idx + 1} of {questions.length}
                </span>
              </div>
              <p className="text-base font-bold text-primary">{q.prompt}</p>
              {isTamil && q.prompt_tamil && (
                <p className="text-sm font-medium text-secondary">{q.prompt_tamil}</p>
              )}
              <div className="space-y-2 pt-1">
                {q.options.map((opt) => {
                  const active = selectedAnswers[q.id] === opt;
                  return (
                    <button
                      type="button"
                      key={opt}
                      onClick={() =>
                        setSelectedAnswers((prev) => ({ ...prev, [q.id]: opt }))
                      }
                      className={`w-full rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition-all cursor-pointer ${
                        active
                          ? 'border-primary bg-primary text-cream'
                          : 'border-muted-sage bg-warm-neutral/50 text-primary hover:bg-soft-teal/35'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </Card>
          ))}

          <Card tone="cream" className="space-y-4">
            <h2 className="text-lg font-bold text-primary">Short Speaking Warm-Up (Text or Dictation)</h2>
            <p className="text-sm font-medium text-secondary">
              Imagine meeting a friendly colleague: type 2–3 sentences about your day or what you
              want to speak better in English.
            </p>
            <textarea
              rows={3}
              value={speakingSample}
              onChange={(e) => setSpeakingSample(e.target.value)}
              placeholder="Hi! Today I woke up at 7 AM and I want to speak English confidently in team meetings..."
              className="w-full rounded-2xl border border-muted-sage bg-warm-neutral/40 p-4 text-sm font-medium text-primary focus:border-primary focus:outline-none"
            />
          </Card>

          <Card tone="cream" className="space-y-3">
            <h2 className="text-lg font-bold text-primary">
              How confident do you feel speaking English right now?
            </h2>
            <div className="grid grid-cols-5 gap-2">
              {[
                { val: 1, label: '1 • Very Shy' },
                { val: 2, label: '2 • Hesitant' },
                { val: 3, label: '3 • Okay' },
                { val: 4, label: '4 • Steady' },
                { val: 5, label: '5 • Confident' },
              ].map((item) => (
                <button
                  type="button"
                  key={item.val}
                  onClick={() => setConfidence(item.val)}
                  className={`rounded-2xl border py-3 px-2 text-xs font-bold cursor-pointer ${
                    confidence === item.val
                      ? 'border-primary bg-primary text-cream'
                      : 'border-muted-sage bg-warm-neutral/50 text-primary'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Button type="button" variant="ghost" onClick={handleSkipToWelcome} disabled={submitting}>
              Skip & start Day 1
            </Button>
            <Button type="submit" size="lg" loading={submitting}>
              <CheckCircle2 className="h-4 w-4" />
              Complete Assessment
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
