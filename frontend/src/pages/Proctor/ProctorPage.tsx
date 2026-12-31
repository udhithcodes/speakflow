import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, CheckCircle2, ClipboardCheck, RotateCcw, Users } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { BACKEND_ORIGIN, extractErrorMessage, speakflowApi } from '../../services/api';
import { Badge, Button, Card, LoadingState, PageHeader, ProgressBar } from '../../components/ui';

export const ProctorPage: React.FC = () => {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'tests' | 'students' | 'sessions'>('tests');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [weekFilter, setWeekFilter] = useState<string>('');

  // Grading inputs keyed by testId
  const [grades, setGrades] = useState<
    Record<string, { clarity: number; fluency: number; overall: number; remarks: string }>
  >({});
  const [gradingId, setGradingId] = useState<string | null>(null);

  // Create session form
  const [sessWeek, setSessWeek] = useState(1);
  const [sessTitle, setSessTitle] = useState('');
  const [sessProctorName, setSessProctorName] = useState('');
  const [sessWhen, setSessWhen] = useState('');
  const [sessMeeting, setSessMeeting] = useState('SpeakFlow Live Room #1');
  const [sessNotes, setSessNotes] = useState('');
  const [creatingSess, setCreatingSess] = useState(false);

  const testsQuery = useQuery({
    queryKey: ['proctor-tests', statusFilter, weekFilter],
    queryFn: () =>
      speakflowApi.getProctorTests({
        status: statusFilter || undefined,
        week: weekFilter ? Number(weekFilter) : undefined,
      }),
  });

  const studentsQuery = useQuery({
    queryKey: ['proctor-students'],
    queryFn: speakflowApi.getProctorStudents,
  });

  const sessionsQuery = useQuery({
    queryKey: ['proctor-sessions'],
    queryFn: speakflowApi.getProctorSessions,
  });

  const getDraft = (
    testId: string,
    existingClarity?: number | null,
    existingFluency?: number | null,
    existingOverall?: number | null,
    existingRemarks?: string | null
  ) =>
    grades[testId] || {
      clarity: existingClarity ?? 85,
      fluency: existingFluency ?? 85,
      overall: existingOverall ?? 85,
      remarks: existingRemarks ?? '',
    };

  const setDraftField = (
    testId: string,
    field: 'clarity' | 'fluency' | 'overall' | 'remarks',
    val: number | string
  ) => {
    const base = getDraft(testId);
    setGrades((prev) => ({
      ...prev,
      [testId]: {
        ...base,
        [field]: val,
      },
    }));
  };

  const handleGrade = async (testId: string, decision: 'passed' | 'needs_retry') => {
    const g = getDraft(testId);
    if (!g.remarks.trim()) {
      pushToast('Please write brief proctor remarks for the student before saving.');
      return;
    }
    setGradingId(testId);
    try {
      await speakflowApi.gradeProctorTest(testId, {
        status: decision,
        clarity_score: Number(g.clarity),
        fluency_score: Number(g.fluency),
        overall_score: Number(g.overall),
        proctor_remarks: g.remarks.trim(),
      });
      pushToast(`Weekly test marked ${decision}!`, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['proctor-tests'] }),
        queryClient.invalidateQueries({ queryKey: ['proctor-students'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setGradingId(null);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessTitle.trim() || !sessWhen) return;
    setCreatingSess(true);
    try {
      await speakflowApi.createProctorSession({
        week_number: sessWeek,
        title: sessTitle.trim(),
        proctor_name: sessProctorName.trim() || undefined,
        scheduled_at: new Date(sessWhen).toISOString(),
        meeting_info: sessMeeting.trim() || undefined,
        notes: sessNotes.trim() || undefined,
      });
      setSessTitle('');
      setSessNotes('');
      pushToast('Proctor live session scheduled!', 'success');
      await queryClient.invalidateQueries({ queryKey: ['proctor-sessions'] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setCreatingSess(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Proctor Evaluation Console"
        subtitle="Review student 100-sentence oral tests, listen to loud-reading clips, grade clarity & fluency, and schedule weekly checks."
        action={<Badge tone="sky">Proctor Access</Badge>}
      />

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'tests', label: 'Weekly Test Queue', icon: ClipboardCheck },
            { id: 'students', label: '100-Sentence Tracker', icon: Users },
            { id: 'sessions', label: 'Live Proctor Slots', icon: CalendarPlus },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold cursor-pointer ${
                tab === item.id
                  ? 'border-steel-blue bg-steel-blue text-ice-white shadow-card'
                  : 'border-mocha/70 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: WEEKLY TESTS */}
      {tab === 'tests' && (
        <div className="space-y-4">
          <Card tone="espresso" className="flex flex-wrap gap-3 border-mocha/60">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-mocha bg-ice-white px-3 py-2 text-xs font-bold text-espresso focus:border-steel-blue focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="submitted">Pending Review</option>
              <option value="passed">Passed</option>
              <option value="needs_retry">Needs Retry</option>
            </select>
            <select
              value={weekFilter}
              onChange={(e) => setWeekFilter(e.target.value)}
              className="rounded-xl border border-mocha bg-ice-white px-3 py-2 text-xs font-bold text-espresso focus:border-steel-blue focus:outline-none"
            >
              <option value="">All Weeks (1–10)</option>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((w) => (
                <option key={w} value={String(w)}>
                  Week {w}
                </option>
              ))}
            </select>
          </Card>

          {testsQuery.isLoading ? (
            <LoadingState compact label="Loading submitted weekly tests..." />
          ) : (testsQuery.data || []).length === 0 ? (
            <Card tone="ice" className="border-mocha/55">
              <p className="text-sm font-medium text-steel-blue">
                No weekly proctor test submissions match this filter.
              </p>
            </Card>
          ) : (
            <div className="space-y-4">
              {(testsQuery.data || []).map((t) => {
                const draft = getDraft(
                  t.id,
                  t.clarity_score,
                  t.fluency_score,
                  t.overall_score,
                  t.proctor_remarks
                );
                return (
                  <Card key={t.id} tone="ice" className="space-y-4 border-mocha/55">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge tone={t.status === 'passed' ? 'sky' : 'steel'}>
                            Week {t.week_number} • {t.status}
                          </Badge>
                          <span className="text-sm font-extrabold text-espresso">
                            {t.student_name || 'Learner'}
                          </span>
                          <span className="text-xs font-medium text-steel-blue">
                            {t.student_email}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-semibold text-steel-blue">
                          Submitted {new Date(t.submitted_at).toLocaleString()} • {t.clips.length}{' '}
                          recorded sentence clip(s)
                        </p>
                      </div>
                    </div>

                    {/* Playable Oral Clips */}
                    <div className="grid gap-3 md:grid-cols-2">
                      {t.clips.map((c, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-mocha/50 bg-espresso p-3 space-y-2 text-ice-white"
                        >
                          <p className="text-xs font-bold text-sky-blue">
                            Sentence #{c.sentence_number} ({Math.round(c.duration_seconds)}s)
                          </p>
                          <p className="text-xs font-medium">“{c.english_text}”</p>
                          {c.audio_url && (
                            <audio
                              controls
                              crossOrigin="use-credentials"
                              src={`${BACKEND_ORIGIN}${c.audio_url}`}
                              className="w-full"
                            />
                          )}
                        </div>
                      ))}
                    </div>

                    {t.quiz_answers.length > 0 && (
                      <div className="rounded-xl border border-sky-blue bg-sky-blue/20 p-3 space-y-1 text-xs text-espresso">
                        <p className="font-bold text-steel-blue">
                          Tamil Match &amp; Answer Confidence:
                        </p>
                        {t.quiz_answers.map((qa, qi) => (
                          <p key={qi}>
                            #{qi + 1}: {qa.is_correct ? 'Correct' : 'Incorrect'} —{' '}
                            {qa.confidence ? `Confidence: ${qa.confidence}/5` : 'No rating'}
                          </p>
                        ))}
                      </div>
                    )}

                    {t.student_notes && (
                      <p className="text-xs font-semibold text-espresso">
                        Student note: “{t.student_notes}”
                      </p>
                    )}

                    {/* Grading Form */}
                    <div className="rounded-xl border border-mocha/50 bg-sky-blue/15 p-4 space-y-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-xs font-bold text-espresso">
                            Clarity (0–100)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={draft.clarity}
                            onChange={(e) => setDraftField(t.id, 'clarity', Number(e.target.value))}
                            className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-sm font-bold text-espresso"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-bold text-espresso">
                            Fluency (0–100)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={draft.fluency}
                            onChange={(e) => setDraftField(t.id, 'fluency', Number(e.target.value))}
                            className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-sm font-bold text-espresso"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-bold text-espresso">
                            Overall (0–100)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={draft.overall}
                            onChange={(e) => setDraftField(t.id, 'overall', Number(e.target.value))}
                            className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-1.5 text-sm font-bold text-espresso"
                          />
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={draft.remarks}
                        onChange={(e) => setDraftField(t.id, 'remarks', e.target.value)}
                        placeholder="Write clear proctor feedback on pronunciation, pace, and sentence endings..."
                        className="w-full rounded-xl border border-mocha bg-ice-white p-2.5 text-xs font-semibold text-espresso"
                      />

                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          loading={gradingId === t.id}
                          onClick={() => void handleGrade(t.id, 'passed')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pass Student
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          loading={gradingId === t.id}
                          onClick={() => void handleGrade(t.id, 'needs_retry')}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Request Retry
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: 100 SENTENCES TRACKER */}
      {tab === 'students' && (
        <Card tone="ice" className="space-y-4 border-mocha/55">
          <h2 className="text-lg font-bold text-espresso">
            Student 100-Sentence Read-Aloud Tracker
          </h2>
          {studentsQuery.isLoading ? (
            <LoadingState compact label="Loading student progress..." />
          ) : (
            <div className="space-y-3">
              {(studentsQuery.data || []).map((st) => (
                <div
                  key={st.user_id}
                  className="rounded-xl border border-mocha/50 bg-ice-white p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-espresso">{st.display_name}</p>
                      <p className="text-xs font-medium text-steel-blue">{st.email}</p>
                    </div>
                    <div className="flex gap-2">
                      <Badge tone="steel">{st.passed_weekly_tests} passed</Badge>
                      {st.pending_weekly_tests > 0 && (
                        <Badge tone="sky">{st.pending_weekly_tests} pending</Badge>
                      )}
                    </div>
                  </div>
                  <ProgressBar
                    value={st.sentences_read_count}
                    label={`${st.sentences_read_count} / 100 sentences read loudly`}
                    tone="steel"
                  />
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* TAB 3: SCHEDULE LIVE PROCTOR SESSIONS */}
      {tab === 'sessions' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card tone="ice" className="lg:col-span-5 space-y-4 border-mocha/55">
            <h2 className="text-lg font-bold text-espresso">Publish Weekly Live Proctor Session</h2>
            <form onSubmit={handleCreateSession} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">Week (1–10)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={sessWeek}
                    onChange={(e) => setSessWeek(Number(e.target.value))}
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-bold text-espresso"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">
                    Date &amp; Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={sessWhen}
                    onChange={(e) => setSessWhen(e.target.value)}
                    className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-xs font-bold text-espresso"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-espresso">Title *</label>
                <input
                  type="text"
                  required
                  value={sessTitle}
                  onChange={(e) => setSessTitle(e.target.value)}
                  placeholder="e.g. Week 2 Live Sentence Test Batch A"
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-espresso">Proctor Name</label>
                <input
                  type="text"
                  value={sessProctorName}
                  onChange={(e) => setSessProctorName(e.target.value)}
                  placeholder="Defaults to your display name"
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-espresso">
                  Room / Meeting Link
                </label>
                <input
                  type="text"
                  value={sessMeeting}
                  onChange={(e) => setSessMeeting(e.target.value)}
                  className="w-full rounded-xl border border-mocha bg-ice-white px-3 py-2 text-sm font-semibold text-espresso"
                />
              </div>
              <textarea
                rows={2}
                value={sessNotes}
                onChange={(e) => setSessNotes(e.target.value)}
                placeholder="Instructions for students joining..."
                className="w-full rounded-xl border border-mocha bg-ice-white p-2.5 text-xs font-semibold text-espresso"
              />
              <Button type="submit" variant="primary" loading={creatingSess} className="w-full">
                Create Live Proctor Session
              </Button>
            </form>
          </Card>

          <Card tone="ice" className="lg:col-span-7 space-y-3 border-mocha/55">
            <h2 className="text-lg font-bold text-espresso">Active Proctor Schedule</h2>
            {(sessionsQuery.data || []).map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-sky-blue bg-sky-blue/25 p-3.5 text-espresso space-y-1"
              >
                <div className="flex items-center justify-between">
                  <Badge tone="steel">Week {s.week_number}</Badge>
                  <span className="text-xs font-bold text-steel-blue">{s.proctor_name}</span>
                </div>
                <p className="text-sm font-bold">{s.title}</p>
                <p className="text-xs text-steel-blue">
                  {new Date(s.scheduled_at).toLocaleString()} • {s.meeting_info}
                </p>
              </div>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
};
