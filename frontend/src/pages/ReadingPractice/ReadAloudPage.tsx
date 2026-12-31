import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ClipboardCheck, Mic, ShieldCheck, Volume2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { BACKEND_ORIGIN, extractErrorMessage, speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  ConfidenceSelector,
  LoadingState,
  PageHeader,
  ProgressBar,
  SpeakAloudButton,
} from '../../components/ui';
import { LoudVoiceRecorder } from '../../components/LoudVoiceRecorder';
import type { WeeklyTestClipMeta } from '../../types/api';

export const ReadAloudPage: React.FC = () => {
  const { auth, refreshAuth } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const showTamil = auth?.profile.preferred_explanation_language === 'tamil';
  const [tab, setTab] = useState<'sentences' | 'weeklytest'>('sentences');
  const [weekFilter, setWeekFilter] = useState<number>(1);
  const [showAll100, setShowAll100] = useState<boolean>(false);
  const [consentChecked, setConsentChecked] = useState<boolean>(
    Boolean(auth?.preferences.recording_consent_given)
  );
  const [savingSentenceNum, setSavingSentenceNum] = useState<number | null>(null);

  // Weekly Proctor Test state
  const [testWeek, setTestWeek] = useState<number>(1);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [uploadedClips, setUploadedClips] = useState<WeeklyTestClipMeta[]>([]);
  const [uploadingClipNum, setUploadingClipNum] = useState<number | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizConfidences, setQuizConfidences] = useState<Record<string, number>>({});
  const [studentNotes, setStudentNotes] = useState('');
  const [submittingTest, setSubmittingTest] = useState(false);

  const sentencesQuery = useQuery({
    queryKey: ['read-aloud-sentences', showAll100 ? 'all' : weekFilter],
    queryFn: () => speakflowApi.listReadAloudSentences(showAll100 ? undefined : weekFilter),
  });

  const weeklyTestsQuery = useQuery({
    queryKey: ['weekly-proctor-tests', testWeek],
    queryFn: () => speakflowApi.getWeeklyTests(testWeek),
  });

  const handleSentenceRecordComplete = async (
    sentenceNumber: number,
    res: { blob: Blob; durationSeconds: number; peakVolume: number }
  ) => {
    setSavingSentenceNum(sentenceNumber);
    try {
      const formData = new FormData();
      formData.append('audio', res.blob, `sentence-${sentenceNumber}.webm`);
      formData.append('peak_volume', String(res.peakVolume));
      formData.append('duration_seconds', String(res.durationSeconds));
      formData.append('consent_confirmed', String(consentChecked));
      await speakflowApi.practiceReadAloudSentence(sentenceNumber, formData);
      pushToast(`Sentence #${sentenceNumber} recorded aloud!`, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['read-aloud-sentences'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        refreshAuth(),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSavingSentenceNum(null);
    }
  };

  const handleMarkLoudRead = async (sentenceNumber: number) => {
    setSavingSentenceNum(sentenceNumber);
    try {
      const formData = new FormData();
      formData.append('peak_volume', '60');
      formData.append('duration_seconds', '4');
      formData.append('consent_confirmed', String(consentChecked));
      await speakflowApi.practiceReadAloudSentence(sentenceNumber, formData);
      pushToast(`Sentence #${sentenceNumber} marked read loudly!`, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['read-aloud-sentences'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSavingSentenceNum(null);
    }
  };

  const handleWeeklyClipUpload = async (
    sentenceNumber: number,
    res: { blob: Blob; durationSeconds: number; peakVolume: number }
  ) => {
    setUploadingClipNum(sentenceNumber);
    try {
      const formData = new FormData();
      formData.append('sentence_number', String(sentenceNumber));
      formData.append('duration_seconds', String(res.durationSeconds));
      formData.append('consent_confirmed', String(consentChecked));
      formData.append('audio', res.blob, `week-${testWeek}-s-${sentenceNumber}.webm`);
      const meta = await speakflowApi.uploadWeeklyTestClip(testWeek, formData);
      setUploadedClips((prev) => [
        ...prev.filter((c) => c.sentence_number !== sentenceNumber),
        meta,
      ]);
      pushToast(`Recorded Sentence #${sentenceNumber} for proctor review!`, 'success');
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setUploadingClipNum(null);
    }
  };

  const handleSubmitWeeklyTest = async () => {
    if (uploadedClips.length === 0) {
      pushToast('Record at least one sentence aloud for your proctor before submitting.');
      return;
    }
    const answeredIds = Object.keys(quizAnswers);
    if (answeredIds.some((qid) => !quizConfidences[qid])) {
      pushToast('Please select how confident you are for each answered Tamil question.');
      return;
    }

    const weeklyData = weeklyTestsQuery.data;
    setSubmittingTest(true);
    try {
      await speakflowApi.submitWeeklyTest(testWeek, {
        session_id: selectedSessionId || undefined,
        sentence_numbers: (weeklyData?.sentences || []).map((s) => s.sentence_number),
        clips: uploadedClips,
        quiz_answers: answeredIds.map((qid) => ({
          question_id: qid,
          selected_tamil: quizAnswers[qid],
          confidence: quizConfidences[qid],
        })),
        student_notes: studentNotes.trim() || undefined,
      });
      setUploadedClips([]);
      setQuizAnswers({});
      setQuizConfidences({});
      setStudentNotes('');
      pushToast(`Week ${testWeek} oral test submitted to Proctor! +25 XP`, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['weekly-proctor-tests'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSubmittingTest(false);
    }
  };

  const overview = sentencesQuery.data;
  const weeklyOverview = weeklyTestsQuery.data;
  const progressPct = overview
    ? (overview.completed_count / Math.max(1, overview.total_sentences)) * 100
    : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="100 Read-Aloud Sentences & Weekly Proctor Test"
        subtitle="Build vocal clarity and speaking rhythm by reading 100 sentences loudly, then pass weekly oral evaluations with a SpeakFlow proctor."
      />

      {/* Overall 100 Sentences Progress */}
      <Card tone="espresso" className="space-y-4 border-mocha/60">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Volume2 className="h-5 w-5 text-sky-blue" />
            <h2 className="text-lg font-bold text-ice-white">
              100-Sentence Loud Reading Challenge
            </h2>
          </div>
          <Badge tone="sky">
            {overview?.completed_count ?? 0} / {overview?.total_sentences ?? 100} Completed
          </Badge>
        </div>
        <ProgressBar
          value={progressPct}
          label="Loud Speaking Progress"
          surface="dark"
          tone="sky"
        />

        <label className="flex items-start gap-2.5 rounded-xl border border-mocha/50 bg-steel-blue/25 p-3 text-xs font-semibold text-ice-white cursor-pointer">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-sky-blue"
          />
          <span>
            I consent to SpeakFlow recording my practice sentences privately so I can replay them
            and submit my weekly oral test to a proctor.
          </span>
        </label>
      </Card>

      {/* Main Mode Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('sentences')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold cursor-pointer ${
            tab === 'sentences'
              ? 'border-steel-blue bg-steel-blue text-ice-white shadow-card'
              : 'border-mocha/70 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
          }`}
        >
          <Mic className="h-4 w-4" />
          100 Sentences Practice
        </button>
        <button
          type="button"
          onClick={() => setTab('weeklytest')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold cursor-pointer ${
            tab === 'weeklytest'
              ? 'border-steel-blue bg-steel-blue text-ice-white shadow-card'
              : 'border-mocha/70 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
          }`}
        >
          <ClipboardCheck className="h-4 w-4" />
          Weekly Test by Proctor
        </button>
      </div>

      {/* TAB 1: 100 SENTENCES TO READ LOUDLY */}
      {tab === 'sentences' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAll100(true)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                showAll100
                  ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                  : 'border-mocha/70 bg-ice-white text-espresso hover:border-steel-blue'
              }`}
            >
              All 100
            </button>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((w) => (
              <button
                type="button"
                key={w}
                onClick={() => {
                  setShowAll100(false);
                  setWeekFilter(w);
                }}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  !showAll100 && weekFilter === w
                    ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                    : 'border-mocha/70 bg-ice-white text-espresso hover:border-steel-blue'
                }`}
              >
                Week {w} (#{(w - 1) * 10 + 1}–{w * 10})
              </button>
            ))}
          </div>

          {sentencesQuery.isLoading ? (
            <LoadingState compact label="Loading read-aloud sentences..." />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {(overview?.sentences || []).map((s) => (
                <Card
                  key={s.id}
                  tone="ice"
                  className={`space-y-3 border-mocha/55 ${
                    s.is_completed ? 'border-l-4 border-l-steel-blue' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone={s.is_completed ? 'sky' : 'steel'}>
                        Sentence #{s.sentence_number}
                      </Badge>
                      <Badge tone="ice">{s.category}</Badge>
                    </div>
                    {s.is_completed && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-steel-blue">
                        <CheckCircle2 className="h-4 w-4 text-steel-blue" />
                        Read {s.read_aloud_count}x
                      </span>
                    )}
                  </div>

                  <p className="text-base font-extrabold text-espresso leading-snug">
                    “{s.english_text}”
                  </p>
                  <p className="text-xs font-semibold text-steel-blue">{s.tamil_meaning}</p>
                  {s.pronunciation_tip && (
                    <p className="rounded-xl bg-sky-blue/25 p-2.5 text-xs font-medium text-espresso border border-sky-blue">
                      <strong className="text-steel-blue">Speech Tip:</strong>{' '}
                      {s.pronunciation_tip}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <SpeakAloudButton text={s.english_text} label="Hear First" />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={savingSentenceNum === s.sentence_number}
                      onClick={() => void handleMarkLoudRead(s.sentence_number)}
                    >
                      Quick Check ✓
                    </Button>
                  </div>

                  <LoudVoiceRecorder
                    consentChecked={consentChecked}
                    saving={savingSentenceNum === s.sentence_number}
                    onRequireConsent={() =>
                      pushToast('Check recording consent & allow mic permission to record loudly.')
                    }
                    onComplete={(res) => handleSentenceRecordComplete(s.sentence_number, res)}
                    idleLabel="Record Read Aloud"
                  />

                  {s.audio_url && (
                    <audio
                      controls
                      crossOrigin="use-credentials"
                      src={`${BACKEND_ORIGIN}${s.audio_url}`}
                      className="w-full"
                    />
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: WEEKLY PROCTOR TEST */}
      {tab === 'weeklytest' && (
        <div className="space-y-6">
          <Card tone="espresso" className="flex flex-wrap items-center justify-between gap-3 border-mocha/60">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-sky-blue" />
                <h2 className="text-lg font-bold text-ice-white">
                  Week {testWeek} Proctored Sentence Test
                </h2>
              </div>
              <p className="text-xs font-medium text-sky-blue mt-1">
                Record this week&apos;s sentences loudly and answer the Tamil translation check. Your
                SpeakFlow Proctor will listen, verify, and send clarity &amp; fluency scores.
              </p>
            </div>
            <select
              value={testWeek}
              onChange={(e) => {
                setTestWeek(Number(e.target.value));
                setUploadedClips([]);
                setQuizAnswers({});
                setQuizConfidences({});
              }}
              className="rounded-xl border border-mocha bg-ice-white px-3 py-2 text-xs font-bold text-espresso focus:border-steel-blue focus:outline-none"
            >
              {Array.from({ length: 10 }, (_, i) => i + 1).map((w) => (
                <option key={w} value={w}>
                  Week {w} (#{(w - 1) * 10 + 1}–{w * 10})
                </option>
              ))}
            </select>
          </Card>

          {weeklyTestsQuery.isLoading || !weeklyOverview ? (
            <LoadingState label="Loading weekly proctor test..." />
          ) : (
            <>
              {/* Live Proctor Slots */}
              {weeklyOverview.sessions.filter((s) => s.week_number === testWeek).length > 0 && (
                <Card tone="ice" className="space-y-3 border-mocha/55">
                  <h3 className="text-sm font-bold text-espresso">
                    Scheduled Live Proctor Sessions (Week {testWeek})
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {weeklyOverview.sessions
                      .filter((s) => s.week_number === testWeek)
                      .map((sess) => (
                        <button
                          type="button"
                          key={sess.id}
                          onClick={() => setSelectedSessionId(sess.id)}
                          className={`rounded-xl border p-3.5 text-left cursor-pointer ${
                            selectedSessionId === sess.id
                              ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                              : 'border-mocha/60 bg-ice-white text-espresso hover:border-steel-blue'
                          }`}
                        >
                          <p className="text-xs font-bold text-steel-blue">
                            Proctor: {sess.proctor_name}
                          </p>
                          <p className="text-sm font-bold mt-0.5">{sess.title}</p>
                          <p className="text-xs opacity-80 mt-1">
                            {new Date(sess.scheduled_at).toLocaleString()} • {sess.meeting_info}
                          </p>
                        </button>
                      ))}
                  </div>
                </Card>
              )}

              {/* Step 1: Record Test Sentences for Proctor */}
              <Card tone="ice" className="space-y-4 border-mocha/55">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-espresso">
                    1. Record Week {testWeek} Sentences Aloud ({uploadedClips.length} /{' '}
                    {weeklyOverview.sentences.length} recorded)
                  </h3>
                  <Badge tone="sky">Min 1 clip required (10 recommended)</Badge>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {weeklyOverview.sentences.map((s) => {
                    const clip = uploadedClips.find(
                      (c) => c.sentence_number === s.sentence_number
                    );
                    return (
                      <div
                        key={s.id}
                        className="rounded-xl border border-mocha/50 bg-ice-white p-4 space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <Badge tone={clip ? 'sky' : 'steel'}>
                            #{s.sentence_number}
                          </Badge>
                          {clip && (
                            <span className="text-xs font-bold text-steel-blue">
                              Recorded ({Math.round(clip.duration_seconds)}s) ✓
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-espresso">“{s.english_text}”</p>
                        <LoudVoiceRecorder
                          consentChecked={consentChecked}
                          saving={uploadingClipNum === s.sentence_number}
                          onRequireConsent={() =>
                            pushToast('Check recording consent & enable mic first.')
                          }
                          onComplete={(res) => handleWeeklyClipUpload(s.sentence_number, res)}
                          idleLabel={clip ? 'Re-Record for Test' : 'Record for Test'}
                        />
                      </div>
                    );
                  })}
                </div>
              </Card>

              {/* Step 2: English -> Tamil Quiz with Confidence */}
              <Card tone="ice" className="space-y-4 border-mocha/55">
                <h3 className="text-lg font-bold text-espresso">
                  2. Meaning Check: Choose the Best Tamil Sentence + Rate Confidence
                </h3>
                {weeklyOverview.translation_quiz.map((q, idx) => (
                  <div
                    key={q.id}
                    className="space-y-2 rounded-xl border border-mocha/50 bg-ice-white p-4"
                  >
                    <p className="text-sm font-bold text-espresso">
                      {idx + 1}. “{q.english_sentence}”
                    </p>
                    <div className="space-y-1.5">
                      {q.options.map((opt) => (
                        <button
                          type="button"
                          key={opt}
                          onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          className={`w-full rounded-xl border px-3.5 py-2 text-left text-xs font-semibold cursor-pointer ${
                            quizAnswers[q.id] === opt
                              ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                              : 'border-mocha/60 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                    <ConfidenceSelector
                      value={quizConfidences[q.id]}
                      showTamil={showTamil}
                      onChange={(lvl) =>
                        setQuizConfidences((prev) => ({ ...prev, [q.id]: lvl }))
                      }
                    />
                  </div>
                ))}

                <div>
                  <label className="mb-1 block text-xs font-bold text-espresso">
                    Note for Your Proctor (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={studentNotes}
                    onChange={(e) => setStudentNotes(e.target.value)}
                    placeholder="Mention any words you struggled to pronounce..."
                    className="w-full rounded-xl border border-mocha bg-ice-white p-3 text-sm font-medium text-espresso focus:border-steel-blue focus:outline-none"
                  />
                </div>

                <Button
                  type="button"
                  size="lg"
                  variant="primary"
                  loading={submittingTest}
                  onClick={() => void handleSubmitWeeklyTest()}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Submit Week {testWeek} Test for Proctor Evaluation
                </Button>
              </Card>

              {/* Step 3: Submitted Tests & Proctor Results */}
              <Card tone="ice" className="space-y-4 border-mocha/55">
                <h3 className="text-lg font-bold text-espresso">My Weekly Proctor Evaluations</h3>
                {weeklyOverview.my_tests.length === 0 ? (
                  <p className="text-sm font-medium text-steel-blue">
                    No weekly tests submitted yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {weeklyOverview.my_tests.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl border border-mocha/50 bg-ice-white p-4 space-y-2.5 text-espresso"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge tone={t.status === 'passed' ? 'sky' : 'steel'}>
                              Week {t.week_number} •{' '}
                              {t.status === 'passed'
                                ? 'Proctor Passed'
                                : t.status === 'needs_retry'
                                ? 'Retry Requested'
                                : 'Pending Proctor Review'}
                            </Badge>
                            <span className="text-xs text-steel-blue">
                              {new Date(t.submitted_at).toLocaleString()}
                            </span>
                          </div>
                          {t.overall_score !== null && t.overall_score !== undefined && (
                            <span className="text-sm font-extrabold text-steel-blue">
                              Overall: {t.overall_score}%
                            </span>
                          )}
                        </div>

                        {t.proctor_remarks && (
                          <div className="rounded-xl bg-sky-blue/25 p-3 border border-sky-blue text-xs space-y-1">
                            <p className="font-bold text-espresso">
                              Proctor ({t.proctor_name || 'SpeakFlow Proctor'}):
                            </p>
                            <p>{t.proctor_remarks}</p>
                            <p className="text-steel-blue font-semibold">
                              Clarity: {t.clarity_score ?? '—'}% • Fluency: {t.fluency_score ?? '—'}
                              %
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      )}
    </div>
  );
};
