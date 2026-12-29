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
  const [mode, setMode] = useState<'tutor' | 'speaking_practice' | 'roleplay' | 'interview'>('tutor');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ['ai-sessions'],
    queryFn: speakflowApi.listAISessions,
  });

  const sessions = sessionsQuery.data || [];
  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0] || null;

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
          <Card tone="warm" className="space-y-4">
            <h2 className="text-base font-bold text-primary">Start New Conversation</h2>
            <form onSubmit={handleStartSession} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-secondary">Practice Mode</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                  className="w-full rounded-xl border border-muted-sage bg-cream px-3 py-2 text-sm font-semibold text-primary"
                >
                  <option value="tutor">Daily Conversation Tutor</option>
                  <option value="speaking_practice">Fluency Practice</option>
                  <option value="roleplay">Real-World Roleplay</option>
                  <option value="interview">Job Interview Coach</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-secondary">Topic</label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full rounded-xl border border-muted-sage bg-cream px-3 py-2 text-sm font-medium text-primary"
                />
              </div>
              <Button type="submit" className="w-full" loading={creating}>
                <Plus className="h-4 w-4" />
                Start Tutor Session
              </Button>
            </form>
          </Card>

          <Card tone="cream" className="space-y-3">
            <h2 className="text-sm font-bold text-primary">Recent Sessions</h2>
            {sessionsQuery.isLoading ? (
              <LoadingState label="Loading sessions..." />
            ) : sessions.length === 0 ? (
              <p className="text-xs font-medium text-secondary">No sessions yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {sessions.map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    onClick={() => setActiveSessionId(s.id)}
                    className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      activeSession?.id === s.id
                        ? 'border-primary bg-primary text-cream'
                        : 'border-muted-sage bg-warm-neutral/40 text-primary'
                    }`}
                  >
                    <p className="text-xs font-bold truncate">{s.topic}</p>
                    <p className="text-xs opacity-80 capitalize mt-0.5">
                      {s.mode.replace('_', ' ')} • {s.explanation_language}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Conversation Thread */}
        <Card tone="cream" className="lg:col-span-8 flex flex-col min-h-[520px] justify-between space-y-4">
          {!activeSession ? (
            <div className="flex flex-1 flex-col items-center justify-center text-center p-8 space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-soft-teal/40 text-primary">
                <Bot className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-primary">Ready when you are!</h2>
              <p className="max-w-md text-sm font-medium text-secondary">
                Choose a topic on the left and start a session. Your AI tutor will ask one gentle
                question at a time and explain improvements in your preferred language.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-muted-sage pb-3">
                <div>
                  <h2 className="text-lg font-bold text-primary">{activeSession.topic}</h2>
                  <p className="text-xs font-semibold text-secondary capitalize">
                    Mode: {activeSession.mode.replace('_', ' ')} • Level:{' '}
                    {activeSession.difficulty_level.replace('_', ' ')}
                  </p>
                </div>
                <Badge tone="soft">{activeSession.explanation_language}</Badge>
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
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm space-y-2 ${
                        m.role === 'user'
                          ? 'bg-primary text-cream'
                          : 'bg-warm-neutral/75 border border-muted-sage text-primary'
                      }`}
                    >
                      <p className="whitespace-pre-line font-medium leading-relaxed">{m.content}</p>
                      {m.corrections && m.corrections.length > 0 && (
                        <div className="rounded-xl bg-cream/90 p-2.5 text-xs text-primary border border-muted-sage space-y-1">
                          {m.corrections.map((c, idx) => (
                            <p key={idx}>
                              <strong>Tip:</strong> “{c.original}” → “{c.corrected}” ({c.reason})
                            </p>
                          ))}
                        </div>
                      )}
                      {m.explanation && (
                        <p className="text-xs font-semibold opacity-90">Note: {m.explanation}</p>
                      )}
                      {m.explanation_tamil && (
                        <p className="text-xs font-semibold opacity-90">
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

              <form onSubmit={handleSend} className="flex gap-2 pt-2 border-t border-muted-sage">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write your spoken answer naturally..."
                  className="flex-1 rounded-2xl border border-muted-sage bg-warm-neutral/40 px-4 py-3 text-sm font-medium text-primary focus:border-primary focus:outline-none"
                />
                <Button type="submit" loading={sending}>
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
