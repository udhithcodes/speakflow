import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Plus, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  LoadingState,
  PageHeader,
  ServiceNotice,
  SpeakAloudButton,
} from '../../components/ui';

export const AITutorPage: React.FC = () => {
  const [params] = useSearchParams();
  const { integrations } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [topic, setTopic] = useState(params.get('topic') || 'Talking about my day');
  const [mode, setMode] = useState<'tutor' | 'speaking_practice' | 'roleplay' | 'interview'>(
    'tutor'
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ['ai-sessions'],
    queryFn: speakflowApi.listAISessions,
  });

  const sessions = sessionsQuery.data || [];
  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    setCreating(true);
    try {
      const created = await speakflowApi.createAISession({
        topic: topic.trim(),
        mode,
        lesson_id: params.get('lessonId') || undefined,
      });
      setActiveSessionId(created.id);
      await queryClient.invalidateQueries({ queryKey: ['ai-sessions'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !draft.trim()) return;
    setSending(true);
    try {
      await speakflowApi.sendTutorMessage(activeSession.id, draft.trim());
      setDraft('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ai-sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="AI English Tutor"
        subtitle="Friendly, patient conversation practice—one question at a time with gentle natural phrasing."
      />

      {integrations && !integrations.ai_configured && (
        <ServiceNotice
          title="AI Provider Not Configured"
          message="The AI English Tutor requires a backend AI provider and API key so it never returns fabricated AI responses."
          envHint="AI_PROVIDER (openai | gemini | anthropic | openai_compatible) and AI_API_KEY"
        />
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Session Builder & History */}
        <div className="lg:col-span-4 space-y-4">
          <Card tone="midnight" className="space-y-4 border-soft-mauve">
            <h2 className="text-base font-bold text-ivory">Start New Conversation</h2>
            <form onSubmit={handleStartSession} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-blush-pink">Practice Mode</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                  className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
                >
                  <option value="tutor">Daily Conversation Tutor</option>
                  <option value="speaking_practice">Fluency Practice</option>
                  <option value="roleplay">Real-World Roleplay</option>
                  <option value="interview">Job Interview Coach</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-blush-pink">Topic</label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full rounded-xl border border-soft-mauve bg-ivory px-3 py-2 text-sm font-semibold text-deep-night focus:border-blush-pink focus:outline-none"
                />
              </div>
              <Button type="submit" variant="primary" className="w-full" loading={creating}>
                <Plus className="h-4 w-4" />
                Start Tutor Session
              </Button>
            </form>
          </Card>

          <Card tone="ivory" className="space-y-3 border-soft-mauve">
            <h2 className="text-sm font-bold text-royal-plum">Recent Sessions</h2>
            {sessionsQuery.isLoading ? (
              <LoadingState label="Loading sessions..." />
            ) : sessions.length === 0 ? (
              <p className="text-xs font-medium text-deep-night/75">No sessions yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {sessions.map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    onClick={() => setActiveSessionId(s.id)}
                    className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      activeSession?.id === s.id
                        ? 'border-blush-pink bg-midnight text-ivory'
                        : 'border-soft-mauve bg-ivory text-deep-night hover:border-royal-plum'
                    }`}
                  >
                    <p className="text-xs font-bold truncate">{s.topic}</p>
                    <p
                      className={`text-xs capitalize mt-0.5 ${
                        activeSession?.id === s.id ? 'text-blush-pink' : 'text-soft-mauve'
                      }`}
                    >
                      {s.mode.replace('_', ' ')} • {s.explanation_language}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Conversation Thread */}
        <Card
          tone="ivory"
          className="lg:col-span-8 flex flex-col min-h-[520px] justify-between space-y-4 border-soft-mauve"
        >
          {!activeSession ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center p-8 space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-royal-plum text-blush-pink border border-soft-mauve">
                <Bot className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-royal-plum">Ready when you are!</h2>
              <p className="max-w-md text-sm font-medium text-deep-night/80">
                Choose a topic on the left and start a session. Your AI tutor will ask one gentle
                question at a time and explain improvements in your preferred language.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-soft-mauve pb-3">
                <div>
                  <h2 className="text-lg font-bold text-royal-plum">{activeSession.topic}</h2>
                  <p className="text-xs font-semibold text-soft-mauve capitalize">
                    Mode: {activeSession.mode.replace('_', ' ')} • Level:{' '}
                    {activeSession.difficulty_level.replace('_', ' ')}
                  </p>
                </div>
                <Badge tone="midnight">{activeSession.explanation_language}</Badge>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto max-h-[420px] pr-1">
                {activeSession.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-xl px-4 py-3 text-sm space-y-2 border ${
                        m.role === 'user'
                          ? 'bg-royal-plum border-soft-mauve text-ivory'
                          : 'bg-midnight border-soft-mauve text-ivory'
                      }`}
                    >
                      <p className="whitespace-pre-line font-medium leading-relaxed">{m.content}</p>
                      {m.corrections && m.corrections.length > 0 && (
                        <div className="rounded-xl bg-deep-night p-2.5 text-xs text-ivory border border-blush-pink/50 space-y-1">
                          {m.corrections.map((c, idx) => (
                            <p key={idx}>
                              <strong className="text-blush-pink">Tip:</strong> “{c.original}” → “
                              {c.corrected}” ({c.reason})
                            </p>
                          ))}
                        </div>
                      )}
                      {m.explanation && (
                        <p className="text-xs font-semibold text-ivory/80">
                          Note: {m.explanation}
                        </p>
                      )}
                      {m.explanation_tamil && (
                        <p className="text-xs font-semibold text-blush-pink">
                          தமிழ்: {m.explanation_tamil}
                        </p>
                      )}
                      {m.role === 'assistant' && (
                        <div className="pt-1">
                          <SpeakAloudButton text={m.content} label="Hear Reply" />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSend} className="flex gap-2 pt-2 border-t border-soft-mauve">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write your spoken answer naturally..."
                  className="flex-1 rounded-xl border border-soft-mauve bg-ivory px-4 py-3 text-sm font-medium text-deep-night focus:border-blush-pink focus:outline-none"
                />
                <Button type="submit" variant="primary" loading={sending}>
                  <Send className="h-4 w-4" />
                  Reply
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};
