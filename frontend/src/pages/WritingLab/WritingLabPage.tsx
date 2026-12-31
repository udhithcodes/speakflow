import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PenTool, Trash2 } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  LoadingState,
  PageHeader,
} from '../../components/ui';

const DAILY_WRITING_PROMPTS = [
  'Write 3–4 sentences introducing yourself and your current learning goal.',
  'Describe what you did yesterday evening using simple past tense.',
  'Write a short polite email asking a colleague to move a meeting by 30 minutes.',
];

export const WritingLabPage: React.FC = () => {
  const [params] = useSearchParams();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [submissionType, setSubmissionType] = useState<'sentence' | 'paragraph' | 'daily_exercise'>(
    'paragraph'
  );
  const [prompt, setPrompt] = useState(params.get('prompt') || DAILY_WRITING_PROMPTS[0]);
  const [originalText, setOriginalText] = useState('');
  const [selfNotes, setSelfNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submissionsQuery = useQuery({
    queryKey: ['writing-submissions'],
    queryFn: speakflowApi.listWritingSubmissions,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!originalText.trim()) return;
    setSubmitting(true);
    try {
      await speakflowApi.submitWriting({
        lesson_id: params.get('lessonId') || undefined,
        submission_type: submissionType,
        prompt,
        original_text: originalText.trim(),
        self_notes: selfNotes.trim() || undefined,
      });
      setOriginalText('');
      setSelfNotes('');
      pushToast('Writing entry saved! +20 XP', 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['writing-submissions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await speakflowApi.deleteWritingSubmission(id);
      pushToast('Writing submission removed.', 'success');
      await queryClient.invalidateQueries({ queryKey: ['writing-submissions'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Writing Lab"
        subtitle="Practice clear English sentences and paragraphs, add self-review notes, and track your writing journal."
      />

      <Card tone="ice" className="space-y-4 border-mocha/55">
        <div className="flex flex-wrap gap-2">
          {DAILY_WRITING_PROMPTS.map((p, i) => (
            <button
              type="button"
              key={i}
              onClick={() => setPrompt(p)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                prompt === p
                  ? 'bg-sky-blue text-espresso border-steel-blue shadow-card'
                  : 'bg-ice-white text-espresso border-mocha/70 hover:border-steel-blue'
              }`}
            >
              Prompt {i + 1}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-espresso">Writing Prompt</label>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-espresso">Format</label>
              <select
                value={submissionType}
                onChange={(e) => setSubmissionType(e.target.value as typeof submissionType)}
                className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso focus:border-steel-blue focus:outline-none"
              >
                <option value="sentence">Sentence Correction</option>
                <option value="paragraph">Paragraph Correction</option>
                <option value="daily_exercise">Daily Exercise</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-espresso">Your English Text</label>
            <textarea
              rows={4}
              required
              value={originalText}
              onChange={(e) => setOriginalText(e.target.value)}
              placeholder="Write naturally here—don't worry about mistakes..."
              className="w-full rounded-xl border border-mocha bg-ice-white p-4 text-sm font-medium text-espresso focus:border-steel-blue focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-espresso">
              Self-Review Notes or Alternate Phrasing (Optional)
            </label>
            <textarea
              rows={2}
              value={selfNotes}
              onChange={(e) => setSelfNotes(e.target.value)}
              placeholder="Write a second way to phrase it or note grammar rules you want to remember..."
              className="w-full rounded-xl border border-mocha bg-ice-white p-3 text-sm font-medium text-espresso focus:border-steel-blue focus:outline-none"
            />
          </div>

          <Button type="submit" variant="primary" loading={submitting}>
            <PenTool className="h-4 w-4" />
            Save Writing Entry
          </Button>
        </form>
      </Card>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <PenTool className="h-5 w-5 text-steel-blue" />
          <h2 className="text-xl font-bold text-espresso">Writing History</h2>
        </div>

        {submissionsQuery.isLoading ? (
          <LoadingState compact label="Loading writing history..." />
        ) : (submissionsQuery.data || []).length === 0 ? (
          <Card tone="ice" className="border-mocha/55">
            <p className="text-sm font-semibold text-steel-blue">
              No writing submissions yet. Try one of the prompts above!
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {(submissionsQuery.data || []).map((item) => (
              <Card key={item.id} tone="ice" className="space-y-3 border-mocha/55">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge tone="steel" className="capitalize">
                        {item.submission_type.replace('_', ' ')}
                      </Badge>
                      {item.score !== null && item.score !== undefined && (
                        <Badge tone="sky">Score: {Math.round(item.score)}%</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs font-semibold text-steel-blue">{item.prompt}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleDelete(item.id)}
                    aria-label="Delete writing submission"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-mocha/50 bg-ice-white p-3">
                    <p className="text-xs font-bold text-steel-blue">Your Original</p>
                    <p className="mt-1 text-sm font-medium text-espresso">{item.original_text}</p>
                  </div>
                  <div className="rounded-xl border border-sky-blue bg-sky-blue/25 p-3 text-espresso">
                    <p className="text-xs font-bold text-steel-blue">Your Self-Review / Notes</p>
                    <p className="mt-1 text-sm font-bold text-espresso">
                      {item.natural_rewrite ||
                        item.corrected_text ||
                        'Saved to your Writing Journal.'}
                    </p>
                  </div>
                </div>

                {item.explanation && (
                  <p className="text-sm font-medium text-espresso">{item.explanation}</p>
                )}

                {item.grammar_feedback.length > 0 && (
                  <div className="space-y-1.5 rounded-xl border border-sky-blue bg-sky-blue/20 p-3 text-xs text-espresso">
                    {item.grammar_feedback.map((g, i) => (
                      <p key={i}>
                        <strong className="text-steel-blue">{g.issue}:</strong> {g.correction} —{' '}
                        {g.explanation}
                      </p>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
