import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  Headphones,
  Languages,
  Mic,
  PenTool,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  ConfidenceSelector,
  LoadingState,
  PageHeader,
  SpeakAloudButton,
} from '../../components/ui';
import {
  OrderedSentenceList,
  TamilVoiceButton,
  VoiceListenButton,
} from '../../components/TamilVoiceButton';
import { Level1LessonView } from '../../components/level1/Level1LessonView';

export const LessonClassroomPage: React.FC = () => {
  const { dayNumber } = useParams();
  const day = Math.max(1, Math.min(60, Number(dayNumber) || 1));
  const { auth } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [showTamil, setShowTamil] = useState(
    auth?.profile.preferred_explanation_language === 'tamil'
  );
  const [showAllLessonVocab, setShowAllLessonVocab] = useState(false);
  const [selectedTokens, setSelectedTokens] = useState<string[]>([]);
  const [sentenceFeedback, setSentenceFeedback] = useState<string | null>(null);
  const [listeningChoice, setListeningChoice] = useState('');
  const [listeningConfidence, setListeningConfidence] = useState<number | undefined>();
  const [listeningFeedback, setListeningFeedback] = useState<string | null>(null);
  const [translationChoices, setTranslationChoices] = useState<Record<string, string>>({});
  const [translationConfidences, setTranslationConfidences] = useState<Record<string, number>>({});
  const [translationFeedback, setTranslationFeedback] = useState<{
    message: string;
    results: Array<{
      question_id: string;
      english_sentence: string;
      selected_tamil: string;
      correct_tamil: string;
      is_correct: boolean;
      confidence?: number | null;
    }>;
  } | null>(null);
  const [writingDraft, setWritingDraft] = useState('');
  const [quizChoices, setQuizChoices] = useState<Record<string, string>>({});
  const [quizConfidences, setQuizConfidences] = useState<Record<string, number>>({});
  const [completionResult, setCompletionResult] = useState<{
    score: number;
    xp_earned: number;
    current_streak: number;
    newly_unlocked_achievements: string[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSelectedTokens([]);
    setSentenceFeedback(null);
    setListeningChoice('');
    setListeningConfidence(undefined);
    setListeningFeedback(null);
    setTranslationChoices({});
    setTranslationConfidences({});
    setTranslationFeedback(null);
    setQuizChoices({});
    setQuizConfidences({});
    setCompletionResult(null);
  }, [day]);

  const lessonQuery = useQuery({
    queryKey: ['lesson', day],
    queryFn: () => speakflowApi.getLesson(day),
  });

  const lesson = lessonQuery.data;

  const sentenceActivity = useMemo(
    () => lesson?.activities.find((a) => a.activity_type === 'sentence_formation'),
    [lesson]
  );

  const scrambledTokens: string[] = useMemo(() => {
    const raw = sentenceActivity?.payload?.scrambled_tokens;
    return Array.isArray(raw) ? raw.map(String) : [];
  }, [sentenceActivity]);

  const remainingTokens = useMemo(() => {
    const usedCounts: Record<string, number> = {};
    for (const tok of selectedTokens) {
      usedCounts[tok] = (usedCounts[tok] || 0) + 1;
    }
    const list: string[] = [];
    for (const tok of scrambledTokens) {
      if ((usedCounts[tok] || 0) > 0) {
        usedCounts[tok] -= 1;
      } else {
        list.push(tok);
      }
    }
    return list;
  }, [scrambledTokens, selectedTokens]);

  if (lessonQuery.isLoading || !lesson) {
    return <LoadingState label={`Loading Day ${day} classroom...`} />;
  }

  if (lesson.day_number <= 10 && lesson.level1_data) {
    return <Level1LessonView lesson={lesson} level1={lesson.level1_data} day={day} />;
  }

  const tamil = lesson.translation_tamil;

  const handleSentenceCheck = async () => {
    if (!sentenceActivity || selectedTokens.length === 0) return;
    try {
      const res = await speakflowApi.submitLessonActivity(day, {
        activity_id: sentenceActivity.id,
        activity_type: 'sentence_formation',
        user_response: { sentence: selectedTokens.join(' ') },
      });
      setSentenceFeedback(res.feedback?.message || 'Checked!');
      await queryClient.invalidateQueries({ queryKey: ['lesson', day] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleListeningCheck = async () => {
    if (!listeningChoice) return;
    if (!listeningConfidence) {
      pushToast('Please select how confident you are with your listening answer.');
      return;
    }
    try {
      const act = lesson.activities.find((a) => a.activity_type === 'listening');
      const res = await speakflowApi.submitLessonActivity(day, {
        activity_id: act?.id,
        activity_type: 'listening',
        user_response: { answer: listeningChoice, confidence: listeningConfidence },
      });
      setListeningFeedback(res.feedback?.message || 'Submitted!');
      await queryClient.invalidateQueries({ queryKey: ['lesson', day] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleTranslationQuizCheck = async () => {
    const answeredIds = Object.keys(translationChoices);
    if (answeredIds.length === 0) {
      pushToast('Select at least one Tamil translation option first.');
      return;
    }
    if (answeredIds.some((qid) => !translationConfidences[qid])) {
      pushToast('Please select how confident you are for each answered Tamil question.');
      return;
    }
    try {
      const answers = answeredIds.map((qid) => ({
        question_id: qid,
        selected_tamil: translationChoices[qid],
        confidence: translationConfidences[qid],
      }));
      const res = await speakflowApi.submitLessonActivity(day, {
        activity_type: 'english_to_tamil',
        user_response: { answers },
      });
      setTranslationFeedback({
        message: res.feedback?.message || 'Checked!',
        results: Array.isArray(res.feedback?.results) ? res.feedback.results : [],
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lesson', day] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleVocabSpeak = async (vocabId: string) => {
    try {
      await speakflowApi.reviewVocabulary(vocabId, { spoken_practiced: true });
      pushToast('Spoken aloud recorded! +3 XP', 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lesson', day] }),
        queryClient.invalidateQueries({ queryKey: ['daily-words'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleVocabWeakPointToggle = async (vocabId: string, nextWeak: boolean) => {
    try {
      await speakflowApi.reviewVocabulary(vocabId, { is_weak_point: nextWeak });
      pushToast(
        nextWeak ? 'Saved to My Weak Points for frequent practice!' : 'Removed from Weak Points.',
        'success'
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lesson', day] }),
        queryClient.invalidateQueries({ queryKey: ['my-dictionary'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleMarkSpeakingPracticed = async () => {
    try {
      const act = lesson.activities.find((a) => a.activity_type === 'speaking');
      await speakflowApi.submitLessonActivity(day, {
        activity_id: act?.id,
        activity_type: 'speaking',
        user_response: { completed_aloud: true },
      });
      pushToast('Speaking practice recorded! +15 XP', 'success');
      await queryClient.invalidateQueries({ queryKey: ['lesson', day] });
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleCompleteLesson = async () => {
    const answeredIds = Object.keys(quizChoices);
    if (answeredIds.some((qid) => !quizConfidences[qid])) {
      pushToast('Please rate your confidence for each answered assessment question.');
      return;
    }
    setSubmitting(true);
    try {
      const quiz_answers = Object.entries(quizChoices).map(([question_id, selected_answer]) => ({
        question_id,
        selected_answer,
        confidence: quizConfidences[question_id],
      }));
      const res = await speakflowApi.completeLesson(day, {
        time_spent_seconds: lesson.estimated_minutes * 60,
        quiz_answers,
      });
      setCompletionResult(res);
      pushToast(`Day ${day} completed!`, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['lesson', day] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['roadmap'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fullListeningDialogue = lesson.listening_script.lines
    .map((l) => `${l.speaker} says: ${l.text}`)
    .join('. ');

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/roadmap"
          className="inline-flex items-center gap-2 text-sm font-bold text-steel-blue hover:text-espresso"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to 60-Day Roadmap
        </Link>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={showTamil ? 'highlight' : 'secondary'}
            size="sm"
            onClick={() => setShowTamil((v) => !v)}
          >
            <Languages className="h-4 w-4" />
            {showTamil ? 'Tamil Meanings: ON' : 'Show Tamil Meanings'}
          </Button>
          <Badge tone="espresso">
            Level {lesson.level_number} • Day {lesson.day_number}
          </Badge>
        </div>
      </div>

      <PageHeader
        title={`Day ${lesson.day_number}: ${lesson.title}`}
        subtitle={`${lesson.level_title} • ${lesson.estimated_minutes} min guided session`}
      />

      {/* 1–2: Objective & Concept */}
      <Card tone="espresso" className="space-y-4 border-mocha/60">
        <div className="space-y-1">
          <Badge tone="sky">1. Today’s Learning Objective</Badge>
          <p className="pt-2 text-base font-bold text-ice-white">{lesson.objective}</p>
        </div>

        <div className="rounded-xl border border-sky-blue/50 bg-steel-blue/25 p-5 space-y-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wide text-sky-blue">
            2. Simple Concept Explanation
          </h2>
          <p className="text-sm sm:text-base font-medium text-ice-white leading-relaxed">
            {lesson.concept_explanation}
          </p>
          {showTamil && tamil && (
            <p className="pt-2 border-t border-mocha/50 text-sm font-medium text-sky-blue leading-relaxed">
              Tamil explanation: {tamil.concept_explanation}
            </p>
          )}
        </div>
      </Card>

      {/* 3: Useful Sentences */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-espresso">3. Useful Everyday Sentences</h2>
          <span className="text-xs font-bold text-steel-blue">Listen & repeat aloud</span>
        </div>
        <div className="space-y-3">
          {lesson.useful_sentences.map((s, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-mocha/50 bg-ice-white p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <Badge tone="sky">{s.context}</Badge>
                <p className="text-base font-bold text-espresso">{s.en}</p>
                {showTamil && <p className="text-sm font-medium text-steel-blue">{s.ta}</p>}
              </div>
              <SpeakAloudButton text={s.en} />
            </div>
          ))}
        </div>
      </Card>

      {/* 4: Lesson Vocabulary */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-steel-blue" />
            <h2 className="text-lg font-bold text-espresso">
              4. Today&apos;s Vocabulary &amp; Meanings
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="sky">
              {lesson.vocabulary_items.filter((v) => v.spoken_count > 0).length} /{' '}
              {lesson.vocabulary_items.length} spoken
            </Badge>
            <Link to="/my-vocabulary">
              <Button type="button" size="sm" variant="secondary">
                Open My Vocabulary
              </Button>
            </Link>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(showAllLessonVocab
            ? lesson.vocabulary_items
            : lesson.vocabulary_items.slice(0, 12)
          ).map((v) => (
            <div
              key={v.id}
              className="rounded-xl border border-mocha/50 bg-ice-white p-4 space-y-2 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-base font-extrabold text-espresso">{v.word}</span>
                    {v.phonetic && (
                      <span className="block text-xs font-medium text-steel-blue">
                        {v.part_of_speech} • {v.phonetic}
                      </span>
                    )}
                  </div>
                  <VoiceListenButton
                    itemId={`lesson-en-word-${v.id}`}
                    language="en"
                    text={v.word}
                  />
                </div>
                <p className="text-xs font-semibold text-espresso">{v.meaning_english}</p>
                {v.meaning_tamil && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-mocha/40 bg-ice-white px-2.5 py-2">
                    <span className="text-xs font-semibold text-steel-blue">{v.meaning_tamil}</span>
                    <TamilVoiceButton
                      itemId={`lesson-ta-meaning-${v.id}`}
                      text={v.meaning_tamil}
                    />
                  </div>
                )}
                {v.example_sentence && (
                  <div className="rounded-xl bg-sky-blue/25 px-3 py-2 space-y-1 border border-sky-blue">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-bold uppercase text-steel-blue">
                        English Example
                      </span>
                      <VoiceListenButton
                        itemId={`lesson-en-example-${v.id}`}
                        language="en"
                        orderedSentences
                        text={v.example_sentence}
                      />
                    </div>
                    <OrderedSentenceList text={v.example_sentence} />
                  </div>
                )}
                {v.example_tamil && (
                  <div className="rounded-xl border border-mocha/40 bg-ice-white px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-bold uppercase text-steel-blue">
                        Tamil Example
                      </span>
                      <TamilVoiceButton
                        itemId={`lesson-ta-example-${v.id}`}
                        orderedSentences
                        text={v.example_tamil}
                      />
                    </div>
                    <OrderedSentenceList text={v.example_tamil} />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2">
                <Button
                  type="button"
                  size="sm"
                  variant={v.spoken_count > 0 ? 'primary' : 'secondary'}
                  onClick={() => void handleVocabSpeak(v.id)}
                >
                  <Mic className="h-3 w-3" />
                  {v.spoken_count > 0 ? `Spoke (${v.spoken_count})` : 'Mark Spoke'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={v.is_weak_point ? 'highlight' : 'outline'}
                  onClick={() => void handleVocabWeakPointToggle(v.id, !v.is_weak_point)}
                >
                  <BookmarkPlus className="h-3 w-3" />
                  {v.is_weak_point ? 'Weak Point' : '+ Weak'}
                </Button>
              </div>
            </div>
          ))}
        </div>
        {lesson.vocabulary_items.length > 12 && (
          <div className="flex justify-center pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowAllLessonVocab((prev) => !prev)}
            >
              {showAllLessonVocab
                ? 'Show First 12 Words'
                : `Show All ${lesson.vocabulary_items.length} Words`}
            </Button>
          </div>
        )}
      </Card>

      {/* English -> Tamil: Choose the Best Answer */}
      {lesson.translation_quiz && lesson.translation_quiz.length > 0 && (
        <Card tone="ice" className="space-y-4 border-mocha/55">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Languages className="h-5 w-5 text-steel-blue" />
              <h2 className="text-lg font-bold text-espresso">
                English → Tamil: Choose the Best Answer
              </h2>
            </div>
            <Badge tone="steel">Sentence Meaning Check</Badge>
          </div>

          {lesson.translation_quiz.map((tq, idx) => (
            <div key={tq.id} className="space-y-2 rounded-xl border border-mocha/50 bg-ice-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-espresso">
                  {idx + 1}. “{tq.english_sentence}”
                </p>
                <SpeakAloudButton text={tq.english_sentence} />
              </div>
              <div className="space-y-1.5">
                {tq.options.map((opt) => (
                  <button
                    type="button"
                    key={opt}
                    onClick={() => setTranslationChoices((prev) => ({ ...prev, [tq.id]: opt }))}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold cursor-pointer ${
                      translationChoices[tq.id] === opt
                        ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                        : 'border-mocha/60 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <ConfidenceSelector
                value={translationConfidences[tq.id]}
                showTamil={showTamil}
                onChange={(lvl) =>
                  setTranslationConfidences((prev) => ({ ...prev, [tq.id]: lvl }))
                }
              />
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" variant="primary" onClick={handleTranslationQuizCheck}>
              Check Tamil Translations
            </Button>
            {translationFeedback && (
              <span className="text-sm font-bold text-steel-blue">
                {translationFeedback.message}
              </span>
            )}
          </div>

          {translationFeedback && translationFeedback.results.length > 0 && (
            <div className="rounded-xl border border-sky-blue bg-sky-blue/20 p-4 space-y-2 text-xs text-espresso">
              {translationFeedback.results.map((r, i) => (
                <p key={r.question_id}>
                  <strong className="text-steel-blue">#{i + 1}:</strong>{' '}
                  {r.is_correct ? 'Correct Tamil match!' : `Best Tamil match: "${r.correct_tamil}"`}
                  {r.confidence ? ` • Confidence: ${r.confidence}/5` : ''}
                </p>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* 5: Sentence Formation Practice */}
      {sentenceActivity && (
        <Card tone="ice" className="space-y-4 border-mocha/55">
          <h2 className="text-lg font-bold text-espresso">5. Sentence Formation Practice</h2>
          <p className="text-sm font-semibold text-steel-blue">{sentenceActivity.instructions}</p>

          <div className="min-h-14 rounded-xl border border-mocha/50 bg-sky-blue/15 p-3 flex flex-wrap gap-2 items-center">
            {selectedTokens.length === 0 ? (
              <span className="text-xs font-semibold text-steel-blue">
                Tap the words below in order to build the sentence...
              </span>
            ) : (
              selectedTokens.map((tok, idx) => (
                <button
                  type="button"
                  key={`${tok}-${idx}`}
                  onClick={() =>
                    setSelectedTokens((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="rounded-xl bg-steel-blue px-3 py-1.5 text-sm font-bold text-ice-white cursor-pointer"
                >
                  {tok}
                </button>
              ))
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {remainingTokens.map((tok, idx) => (
              <button
                type="button"
                key={`${tok}-${idx}`}
                onClick={() => setSelectedTokens((prev) => [...prev, tok])}
                className="rounded-xl border border-mocha/70 bg-ice-white px-3 py-1.5 text-sm font-semibold text-espresso hover:bg-sky-blue/35 hover:border-steel-blue cursor-pointer"
              >
                {tok}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" variant="primary" onClick={handleSentenceCheck}>
              Check Sentence
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setSelectedTokens([]);
                setSentenceFeedback(null);
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
            {sentenceFeedback && (
              <span className="text-sm font-bold text-steel-blue">{sentenceFeedback}</span>
            )}
          </div>
        </Card>
      )}

      {/* 6: Grammar Through Real Examples */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <h2 className="text-lg font-bold text-espresso">6. Grammar Through Real Examples</h2>
        <p className="text-sm font-semibold text-steel-blue">{lesson.grammar_tip}</p>
        {showTamil && tamil && (
          <p className="text-sm font-semibold text-espresso">
            Tamil grammar tip: {tamil.grammar_tip}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {lesson.grammar_examples.map((ex, i) => (
            <div
              key={i}
              className="rounded-xl border border-sky-blue bg-sky-blue/20 p-4 space-y-2 text-espresso"
            >
              <Badge tone="steel">{ex.pattern}</Badge>
              <p className="text-sm font-bold text-espresso">Say: “{ex.example}”</p>
              <p className="text-xs font-semibold text-mocha">Avoid: “{ex.avoid}”</p>
              <p className="text-xs font-medium text-steel-blue">{ex.why}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* 7: Listening Activity */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Headphones className="h-5 w-5 text-steel-blue" />
            <h2 className="text-lg font-bold text-espresso">
              7. Listening Practice: {lesson.listening_script.title}
            </h2>
          </div>
          <SpeakAloudButton text={fullListeningDialogue} rate={0.95} label="Play Dialogue" />
        </div>
        <p className="text-sm font-medium text-steel-blue">{lesson.listening_script.situation}</p>
        <div className="space-y-2 rounded-xl border border-mocha/50 bg-espresso p-4 text-ice-white">
          {lesson.listening_script.lines.map((line, i) => (
            <p key={i} className="text-sm font-medium">
              <span className="font-extrabold text-sky-blue">{line.speaker}:</span> {line.text}
            </p>
          ))}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold text-espresso">{lesson.listening_script.question}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {lesson.listening_script.options.map((opt) => (
              <button
                type="button"
                key={opt}
                onClick={() => setListeningChoice(opt)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold cursor-pointer ${
                  listeningChoice === opt
                    ? 'border-steel-blue bg-sky-blue text-espresso shadow-card'
                    : 'border-mocha/60 bg-ice-white text-espresso hover:bg-sky-blue/25 hover:border-steel-blue'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          <ConfidenceSelector
            value={listeningConfidence}
            showTamil={showTamil}
            onChange={setListeningConfidence}
          />
          <div className="flex items-center gap-3 pt-1">
            <Button type="button" size="sm" variant="primary" onClick={handleListeningCheck}>
              Check Listening Answer
            </Button>
            {listeningFeedback && (
              <span className="text-sm font-bold text-steel-blue">{listeningFeedback}</span>
            )}
          </div>
        </div>
      </Card>

      {/* 8 & 9: Guided Speaking Practice & Daily Speaking Challenge */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card tone="espresso" className="space-y-4 border-mocha/60">
          <div className="flex items-center gap-2">
            <Mic className="h-5 w-5 text-sky-blue" />
            <h2 className="text-lg font-bold text-ice-white">8. Guided Speaking Practice</h2>
          </div>
          <p className="text-sm font-semibold text-ice-white/95">{lesson.speaking_prompt}</p>
          <div className="flex flex-wrap gap-2">
            <Link to={`/speaking-lab?topic=${encodeURIComponent(lesson.title)}&lessonId=${lesson.id}`}>
              <Button size="sm" variant="highlight">
                Open Speaking Lab
              </Button>
            </Link>
            <Button
              type="button"
              size="sm"
              variant="outlineDark"
              onClick={handleMarkSpeakingPracticed}
            >
              Mark Aloud Practice Done
            </Button>
          </div>
        </Card>

        <Card tone="ice" className="space-y-4 border-mocha/55">
          <div className="flex items-center gap-2">
            <Mic className="h-5 w-5 text-steel-blue" />
            <h2 className="text-lg font-bold text-espresso">9. Daily Speaking Challenge</h2>
          </div>
          <p className="text-sm font-semibold text-steel-blue">{lesson.daily_challenge_prompt}</p>
          <Link to={`/speaking-lab?topic=${encodeURIComponent(lesson.title)}&lessonId=${lesson.id}`}>
            <Button size="sm" variant="primary">
              Open Speaking Lab Recorder
            </Button>
          </Link>
        </Card>
      </div>

      {/* 10: Quick Writing Warmup */}
      <Card tone="ice" className="space-y-3 border-mocha/55">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <PenTool className="h-5 w-5 text-steel-blue" />
            <h2 className="text-lg font-bold text-espresso">10. Practical Writing Prompt</h2>
          </div>
          <Link
            to={`/writing-lab?prompt=${encodeURIComponent(lesson.writing_prompt)}&lessonId=${lesson.id}`}
          >
            <Button size="sm" variant="secondary">
              Open Writing Lab
            </Button>
          </Link>
        </div>
        <p className="text-sm font-medium text-steel-blue">{lesson.writing_prompt}</p>
        <textarea
          rows={3}
          value={writingDraft}
          onChange={(e) => setWritingDraft(e.target.value)}
          placeholder="Draft your sentences here before checking in Writing Lab..."
          className="w-full rounded-xl border border-mocha bg-ice-white p-3 text-sm font-medium text-espresso focus:border-steel-blue focus:outline-none"
        />
      </Card>

      {/* 11: Short Assessment */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        <h2 className="text-lg font-bold text-espresso">11. Short Lesson Assessment</h2>
        {lesson.assessment_questions.map((q, idx) => (
          <div key={q.id} className="space-y-2 rounded-xl border border-mocha/50 bg-ice-white p-4">
            <p className="text-sm font-bold text-espresso">
              {idx + 1}. {q.prompt}
            </p>
            <div className="space-y-1.5">
              {q.options.map((opt) => (
                <button
                  type="button"
                  key={opt}
                  onClick={() => setQuizChoices((prev) => ({ ...prev, [q.id]: opt }))}
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold cursor-pointer ${
                    quizChoices[q.id] === opt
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
              onChange={(lvl) => setQuizConfidences((prev) => ({ ...prev, [q.id]: lvl }))}
            />
          </div>
        ))}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <Button type="button" size="lg" variant="primary" loading={submitting} onClick={handleCompleteLesson}>
            <CheckCircle2 className="h-4 w-4" />
            Complete Day {lesson.day_number} Lesson
          </Button>
          {lesson.day_number < 60 && (
            <Link to={`/lessons/${lesson.day_number + 1}`}>
              <Button variant="secondary">
                Next: Day {lesson.day_number + 1}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          )}
        </div>
      </Card>

      {/* 12: Lesson Completion Summary */}
      {(completionResult || lesson.progress_status === 'completed') && (
        <Card tone="steel" className="space-y-3 shadow-soft border-sky-blue">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-sky-blue" />
            <h2 className="text-xl font-bold text-ice-white">Lesson Completion Summary</h2>
          </div>
          <p className="text-sm font-medium text-ice-white">
            Day {lesson.day_number} score: {completionResult?.score ?? lesson.score ?? 100}% • XP
            earned: {completionResult?.xp_earned ?? lesson.xp_earned}
            {completionResult
              ? ` • Current streak: ${completionResult.current_streak} day(s)`
              : ''}
          </p>
          {completionResult && completionResult.newly_unlocked_achievements.length > 0 && (
            <p className="text-sm font-bold text-sky-blue">
              Unlocked: {completionResult.newly_unlocked_achievements.join(', ')}
            </p>
          )}
        </Card>
      )}
    </div>
  );
};
