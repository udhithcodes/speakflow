import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import { Badge, Button, Card, ConfidenceSelector, LoadingState, SpeakFlowLogo } from '../../components/ui';

export const InitialAssessmentPage: React.FC = () => {
  const { auth, refreshAuth } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const isTamil = auth?.profile.preferred_explanation_language === 'tamil';
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [answerConfidences, setAnswerConfidences] = useState<Record<string, number>>({});
  const [speakingSample, setSpeakingSample] = useState('');
  const [confidence, setConfidence] = useState(3);
  const [submitting, setSubmitting] = useState(false);

  const questionsQuery = useQuery({
    queryKey: ['initial-assessment-questions'],
    queryFn: speakflowApi.getInitialAssessment,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const answeredIds = Object.keys(selectedAnswers);
    const missingConfidence = answeredIds.some((qid) => !answerConfidences[qid]);
    if (missingConfidence) {
      pushToast('Please select how confident you are for each answered question.');
      return;
    }

    setSubmitting(true);
    try {
      const answers = Object.entries(selectedAnswers).map(([question_id, selected_answer]) => ({
        question_id,
        selected_answer,
        confidence: answerConfidences[question_id],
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
      <div className="min-h-screen bg-ivory p-6">
        <LoadingState label="Preparing beginner-friendly check-in..." />
      </div>
    );
  }

  const questions = questionsQuery.data || [];

  return (
    <div className="min-h-screen bg-ivory text-deep-night">
      <div className="bg-midnight border-b border-soft-mauve px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <SpeakFlowLogo tone="dark" />
          <Badge tone="blush">Step 3 of 4 • Warm-up Check</Badge>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-6 animate-fade-in">
        <Card tone="midnight" className="p-6 sm:p-8 space-y-3 border-soft-mauve">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-blush-pink" />
            <h1 className="text-2xl font-bold text-ivory">Initial English Check-In</h1>
          </div>
          <p className="text-sm font-medium text-ivory/80">
            This friendly check helps tailor SpeakFlow to your comfort level. It never locks or
            blocks any lesson.
          </p>
        </Card>

        <form onSubmit={handleSubmit} className="space-y-5">
          {questions.map((q, idx) => (
            <Card key={q.id} tone="ivory" className="space-y-3 border-soft-mauve">
              <div className="flex items-center justify-between">
                <Badge tone="plum">{q.skill_category.replace('_', ' ')}</Badge>
                <span className="text-xs font-bold text-soft-mauve">
                  Question {idx + 1} of {questions.length}
                </span>
              </div>
              <p className="text-base font-bold text-deep-night">{q.prompt}</p>
              {isTamil && q.prompt_tamil && (
                <p className="text-sm font-medium text-soft-mauve">{q.prompt_tamil}</p>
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
                      className={`w-full rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-all cursor-pointer ${
                        active
                          ? 'border-blush-pink bg-blush-pink text-deep-night'
                          : 'border-soft-mauve bg-ivory text-deep-night hover:bg-royal-plum hover:text-ivory'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              <ConfidenceSelector
                value={answerConfidences[q.id]}
                showTamil={isTamil}
                onChange={(lvl) =>
                  setAnswerConfidences((prev) => ({ ...prev, [q.id]: lvl }))
                }
              />
            </Card>
          ))}

          <Card tone="ivory" className="space-y-4 border-soft-mauve">
            <h2 className="text-lg font-bold text-royal-plum">
              Short Speaking Warm-Up (Text or Dictation)
            </h2>
            <p className="text-sm font-medium text-deep-night/80">
              Imagine meeting a friendly colleague: type 2–3 sentences about your day or what you
              want to speak better in English.
            </p>
            <textarea
              rows={3}
              value={speakingSample}
              onChange={(e) => setSpeakingSample(e.target.value)}
              placeholder="Hi! Today I woke up at 7 AM and I want to speak English confidently in team meetings..."
              className="w-full rounded-xl border border-soft-mauve bg-ivory p-4 text-sm font-medium text-deep-night focus:border-blush-pink focus:outline-none"
            />
          </Card>

          <Card tone="ivory" className="space-y-3 border-soft-mauve">
            <h2 className="text-lg font-bold text-royal-plum">
              How confident do you feel speaking English right now?
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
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
                  className={`rounded-xl border py-3 px-2 text-xs font-bold cursor-pointer ${
                    confidence === item.val
                      ? 'border-blush-pink bg-blush-pink text-deep-night'
                      : 'border-soft-mauve bg-ivory text-deep-night hover:bg-royal-plum hover:text-ivory'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={handleSkipToWelcome}
              disabled={submitting}
            >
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
