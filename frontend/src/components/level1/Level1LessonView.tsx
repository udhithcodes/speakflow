import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Keyboard,
  Languages,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useWordByWordSpeaking } from '../../hooks/useWordByWordSpeaking';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import type {
  LessonDetail,
  Level1DayState,
  Level1ReadingPoint,
  ReadingDifficulty,
} from '../../types/api';
import { Badge, Button, Card, PageHeader } from '../ui';
import { TamilVoiceButton, VoiceListenButton } from '../TamilVoiceButton';
import {
  TypingPracticeTrainer,
  type TypingCompletionPayload,
} from './TypingPracticeTrainer';
import { Part2ConversationSection } from './Part2ConversationSection';
import { Part3SpeakingReflectionSection } from './Part3SpeakingReflectionSection';

interface Level1LessonViewProps {
  lesson: LessonDetail;
  level1: Level1DayState;
  day: number;
}

export const Level1LessonView: React.FC<Level1LessonViewProps> = ({
  lesson,
  level1,
  day,
}) => {
  const { auth } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [showTypingTrainer, setShowTypingTrainer] = useState(false);
  const [speakingMode, setSpeakingMode] = useState(false);
  const [markingReading, setMarkingReading] = useState(false);
  const [savingTyping, setSavingTyping] = useState(false);
  const [completingDay, setCompletingDay] = useState(false);
  const [dayCompletionToast, setDayCompletionToast] = useState<string | null>(null);
  const [visibleTamilPoints, setVisibleTamilPoints] = useState<Record<number, boolean>>({});
  const [visibleTanglishPoints, setVisibleTanglishPoints] = useState<Record<number, boolean>>({});
  const [difficultyFilter, setDifficultyFilter] = useState<
    'all' | 'easy' | 'medium' | 'hard' | 'unrated'
  >('all');

  const ratingsStorageKey = useMemo(() => {
    const uid = auth?.user?.id || 'guest';
    return `speakflow:reading_point_ratings:v1:${uid}:day-${day}`;
  }, [auth?.user?.id, day]);

  const parseRatingsMap = (raw: Record<string, string> | undefined | null) => {
    const next: Record<number, ReadingDifficulty> = {};
    if (!raw || typeof raw !== 'object') return next;
    Object.entries(raw).forEach(([k, v]) => {
      const num = Number(k);
      if (Number.isFinite(num) && (v === 'easy' || v === 'medium' || v === 'hard')) {
        next[num] = v;
      }
    });
    return next;
  };

  const [pointRatings, setPointRatings] = useState<Record<number, ReadingDifficulty>>(() => {
    const fromBackend = parseRatingsMap(level1.reading_point_ratings);
    if (Object.keys(fromBackend).length > 0) return fromBackend;
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(ratingsStorageKey);
      if (!raw) return {};
      return parseRatingsMap(JSON.parse(raw) as Record<string, string>);
    } catch {
      return {};
    }
  });
  const activeWordRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const fromBackend = parseRatingsMap(level1.reading_point_ratings);
    if (Object.keys(fromBackend).length > 0) {
      setPointRatings(fromBackend);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            ratingsStorageKey,
            JSON.stringify(level1.reading_point_ratings)
          );
        } catch {
          // Ignore storage quota errors
        }
      }
      return;
    }
    if (typeof window === 'undefined') {
      setPointRatings({});
      return;
    }
    try {
      const raw = window.localStorage.getItem(ratingsStorageKey);
      setPointRatings(raw ? parseRatingsMap(JSON.parse(raw) as Record<string, string>) : {});
    } catch {
      setPointRatings({});
    }
  }, [level1.reading_point_ratings, ratingsStorageKey]);

  const readingPoints = useMemo<Level1ReadingPoint[]>(() => {
    if (level1.reading_points && level1.reading_points.length > 0) {
      return level1.reading_points;
    }
    const sentences = level1.reading_passage
      .replace(/\s+/g, ' ')
      .trim()
      .match(/[^.!?]+[.!?]+/g) || [level1.reading_passage];
    return sentences.map((s, idx) => ({
      point_number: idx + 1,
      english: s.trim(),
      tamil: '',
      tanglish: '',
    }));
  }, [level1.reading_passage, level1.reading_points]);

  const allTamilShown =
    readingPoints.length > 0 &&
    readingPoints.every((pt) => !pt.tamil || Boolean(visibleTamilPoints[pt.point_number]));
  const allTanglishShown =
    readingPoints.length > 0 &&
    readingPoints.every((pt) => !pt.tanglish || Boolean(visibleTanglishPoints[pt.point_number]));

  const toggleAllTamil = () => {
    if (allTamilShown) {
      setVisibleTamilPoints({});
      return;
    }
    const next: Record<number, boolean> = {};
    readingPoints.forEach((pt) => {
      if (pt.tamil) next[pt.point_number] = true;
    });
    setVisibleTamilPoints(next);
  };

  const toggleAllTanglish = () => {
    if (allTanglishShown) {
      setVisibleTanglishPoints({});
      return;
    }
    const next: Record<number, boolean> = {};
    readingPoints.forEach((pt) => {
      if (pt.tanglish) next[pt.point_number] = true;
    });
    setVisibleTanglishPoints(next);
  };

  const easyCount = readingPoints.filter((pt) => pointRatings[pt.point_number] === 'easy').length;
  const mediumCount = readingPoints.filter((pt) => pointRatings[pt.point_number] === 'medium').length;
  const hardCount = readingPoints.filter((pt) => pointRatings[pt.point_number] === 'hard').length;
  const unratedCount = Math.max(0, readingPoints.length - easyCount - mediumCount - hardCount);

  const handleSelectDifficulty = (pointNumber: number, level: ReadingDifficulty) => {
    setPointRatings((prev) => {
      const next: Record<number, ReadingDifficulty> = { ...prev };
      if (next[pointNumber] === level) {
        delete next[pointNumber];
      } else {
        next[pointNumber] = level;
      }

      const serialized: Record<string, ReadingDifficulty> = {};
      Object.entries(next).forEach(([k, v]) => {
        serialized[k] = v;
      });

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(ratingsStorageKey, JSON.stringify(serialized));
        } catch {
          // Ignore storage quota errors
        }
      }

      queryClient.setQueryData<LessonDetail>(['lesson', day], (existing) => {
        if (!existing?.level1_data) return existing;
        return {
          ...existing,
          level1_data: {
            ...existing.level1_data,
            reading_point_ratings: serialized,
          },
        };
      });

      void speakflowApi
        .submitLessonActivity(day, {
          activity_type: 'part1_reading_diff',
          user_response: {
            ratings: serialized,
            total_points: readingPoints.length,
          },
        })
        .catch(() => undefined);

      return next;
    });
  };

  const refreshLesson = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['lesson', day] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['roadmap'] }),
      queryClient.invalidateQueries({ queryKey: ['progress-report'] }),
    ]);
  };

  const speakingCompletedOnBackend = lesson.completed_sections.includes('part1_speaking');
  const wordSpeech = useWordByWordSpeaking({
    dayNumber: day,
    passage: level1.reading_passage,
    isBackendCompleted: speakingCompletedOnBackend,
    onBackendCompleted: async () => {
      pushToast('Word-by-word speaking completed and saved!', 'success');
      await refreshLesson();
    },
  });

  const pointTokenRanges = useMemo(() => {
    let cursor = 0;
    return readingPoints.map((pt) => {
      const count = pt.english.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).length;
      const start = cursor;
      cursor += count;
      return { pointNumber: pt.point_number, start, count };
    });
  }, [readingPoints]);

  useEffect(() => {
    setSpeakingMode(false);
    setShowTypingTrainer(false);
    setVisibleTamilPoints({});
    setVisibleTanglishPoints({});
    setDifficultyFilter('all');
  }, [day]);

  useEffect(() => {
    if (speakingMode && activeWordRef.current) {
      activeWordRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [speakingMode, wordSpeech.currentSpeakableIdx]);

  const handleMarkReadingDone = async () => {
    setMarkingReading(true);
    try {
      await speakflowApi.markLevel1ReadingComplete(day);
      pushToast('Reading passage marked complete! Now complete Typing Practice.', 'success');
      await refreshLesson();
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setMarkingReading(false);
    }
  };

  const handleSaveTyping = async (payload: TypingCompletionPayload) => {
    setSavingTyping(true);
    try {
      await speakflowApi.saveLevel1TypingResult(day, payload);
      pushToast(
        `Saved typing result: ${payload.wpm} WPM at ${payload.accuracy}% accuracy!`,
        'success'
      );
      await refreshLesson();
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setSavingTyping(false);
    }
  };

  const handleCompletePart2 = async (payload: {
    lines_practiced: number;
    role_play_completed: boolean;
  }) => {
    try {
      await speakflowApi.completeLevel1Conversation(day, payload);
      pushToast('Part 2 Conversation Practice completed!', 'success');
      await refreshLesson();
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  const handleCompleteDay = async () => {
    if (!level1.part1_completed || !level1.part2_completed || !level1.part3_completed) {
      const pending: string[] = [];
      if (!level1.part1_completed) pending.push('Part 1 (Reading & Typing)');
      if (!level1.part2_completed) pending.push('Part 2 (Conversation Practice)');
      if (!level1.part3_completed)
        pending.push('Part 3 (Recording, Reflection & Handwritten Notes)');
      pushToast(`Complete ${pending.join(', ')} before finishing Day ${day}.`);
      return;
    }

    setCompletingDay(true);
    try {
      const res = await speakflowApi.completeLesson(day, {
        time_spent_seconds: lesson.estimated_minutes * 60,
        quiz_answers: [],
      });
      setDayCompletionToast(
        "Congratulations! You have successfully completed today's English learning journey."
      );
      pushToast(`Day ${day} Completed! +40 XP`, 'success');
      await refreshLesson();
      if (res.newly_unlocked_achievements?.length > 0) {
        pushToast(`Achievement unlocked: ${res.newly_unlocked_achievements.join(', ')}`, 'success');
      }
    } catch (err) {
      pushToast(extractErrorMessage(err));
    } finally {
      setCompletingDay(false);
    }
  };

  const completedPartsCount =
    (level1.part1_completed ? 1 : 0) +
    (level1.part2_completed ? 1 : 0) +
    (level1.part3_completed ? 1 : 0);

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
        <Badge tone="espresso">
          Level {lesson.level_number} • Day {lesson.day_number}
        </Badge>
      </div>

      <PageHeader
        title={`Day ${lesson.day_number}: ${lesson.title}`}
        subtitle={`${lesson.level_title} • 3 Compulsory Practice Parts`}
      />

      {/* 3-Part Completion Overview Banner */}
      <Card tone="espresso" className="space-y-4 border-mocha/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Badge tone="sky">
              Day Progress: {completedPartsCount} / 3 Parts Completed
            </Badge>
            <p className="mt-2 text-sm font-semibold text-ice-white">{lesson.objective}</p>
          </div>
          {level1.day_completed && (
            <Badge tone="steel">
              <Sparkles className="h-3.5 w-3.5 text-sky-blue" />
              DAY COMPLETED
            </Badge>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-3 text-xs font-bold">
          <div
            className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between ${
              level1.part1_completed
                ? 'border-sky-blue bg-steel-blue text-ice-white'
                : 'border-mocha/55 bg-steel-blue/20 text-ice-white/85'
            }`}
          >
            <span>Part 1 – Reading &amp; Typing</span>
            <span>{level1.part1_completed ? 'Completed' : 'Required'}</span>
          </div>
          <div
            className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between ${
              level1.part2_completed
                ? 'border-sky-blue bg-steel-blue text-ice-white'
                : 'border-mocha/55 bg-steel-blue/20 text-ice-white/85'
            }`}
          >
            <span>Part 2 – Conversation</span>
            <span>{level1.part2_completed ? 'Completed' : 'Required'}</span>
          </div>
          <div
            className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between ${
              level1.part3_completed
                ? 'border-sky-blue bg-steel-blue text-ice-white'
                : 'border-mocha/55 bg-steel-blue/20 text-ice-white/85'
            }`}
          >
            <span>Part 3 – Speaking &amp; Notes</span>
            <span>{level1.part3_completed ? 'Completed' : 'Required'}</span>
          </div>
        </div>
      </Card>

      {/* PART 1 – READING & TYPING PRACTICE */}
      <section className="space-y-4">
        <Card tone="ice" className="space-y-5 border-mocha/55">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-mocha/35 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="steel">PART 1 – READING &amp; TYPING</Badge>
                <Badge tone="sky">
                  {readingPoints.length} Points • {level1.reading_word_count} Words
                </Badge>
                {level1.part1_completed && (
                  <Badge tone="espresso">
                    <CheckCircle2 className="h-3.5 w-3.5 text-sky-blue" /> Completed
                  </Badge>
                )}
              </div>
              <h2 className="text-xl font-extrabold text-espresso flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-steel-blue" />
                {level1.reading_title}
              </h2>
              <p className="text-xs font-medium text-steel-blue">
                Read point by point below. Use Listen, Tamil, or Tanglish beside each point to
                understand easily, or select any English word to save it to My Vocabulary.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 w-full sm:w-auto">
              <VoiceListenButton
                itemId={`day-${day}-reading-audio`}
                language="en"
                text={level1.reading_passage}
                label="Full Audio"
                className="w-full sm:w-auto"
              />
              {readingPoints.some((p) => p.tamil) && (
                <button
                  type="button"
                  onClick={toggleAllTamil}
                  className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    allTamilShown
                      ? 'border-steel-blue bg-sky-blue/40 text-espresso'
                      : 'border-mocha bg-ice-white text-espresso hover:border-steel-blue hover:bg-sky-blue/25'
                  }`}
                >
                  {allTamilShown ? <EyeOff className="h-3.5 w-3.5 shrink-0" /> : <Eye className="h-3.5 w-3.5 shrink-0" />}
                  <span className="truncate">{allTamilShown ? 'Hide Tamil' : 'All Tamil'}</span>
                </button>
              )}
              {readingPoints.some((p) => p.tanglish) && (
                <button
                  type="button"
                  onClick={toggleAllTanglish}
                  className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    allTanglishShown
                      ? 'border-steel-blue bg-steel-blue text-ice-white'
                      : 'border-mocha bg-ice-white text-espresso hover:border-steel-blue hover:bg-sky-blue/25'
                  }`}
                >
                  <Languages className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{allTanglishShown ? 'Hide Tanglish' : 'All Tanglish'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Difficulty Summary & Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mocha/40 bg-sky-blue/15 p-2.5 sm:p-3">
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
              {(
                [
                  { id: 'all', label: `All (${readingPoints.length})` },
                  { id: 'easy', label: `Easy (${easyCount})` },
                  { id: 'medium', label: `Medium (${mediumCount})` },
                  { id: 'hard', label: `Hard (${hardCount})` },
                  { id: 'unrated', label: `Unrated (${unratedCount})` },
                ] as const
              ).map((tab) => {
                const active = difficultyFilter === tab.id;
                let activeClass = 'border-steel-blue bg-steel-blue text-ice-white shadow-card';
                if (active && tab.id === 'easy') {
                  activeClass = 'border-steel-blue bg-sky-blue text-espresso shadow-card';
                } else if (active && tab.id === 'hard') {
                  activeClass = 'border-espresso bg-espresso text-ice-white shadow-card';
                }

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDifficultyFilter(tab.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] sm:text-xs font-bold transition-colors cursor-pointer text-center ${
                      active
                        ? activeClass
                        : 'border-mocha/60 bg-ice-white text-espresso hover:border-steel-blue hover:bg-sky-blue/25'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <span className="hidden sm:inline text-[11px] font-semibold text-steel-blue">
              Rate any line Easy, Medium, or Hard to review it easily
            </span>
          </div>

          {/* Point-by-Point Reading Area (switches smoothly to inline word-by-word speaking mode when enabled) */}
          <div className="space-y-3">
            {(() => {
              const visiblePointEntries = readingPoints
                .map((pt, idx) => ({ pt, idx }))
                .filter(({ pt }) => {
                  const rating = pointRatings[pt.point_number];
                  if (difficultyFilter === 'all') return true;
                  if (difficultyFilter === 'unrated') return !rating;
                  return rating === difficultyFilter;
                });

              if (visiblePointEntries.length === 0) {
                return (
                  <div className="rounded-2xl border border-mocha/45 bg-ice-white p-6 text-center space-y-3">
                    <p className="text-sm font-bold text-espresso">
                      No lines marked as {difficultyFilter} yet.
                    </p>
                    <p className="text-xs font-medium text-steel-blue">
                      Tap Easy, Medium, or Hard underneath any line to sort your reading points here.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setDifficultyFilter('all')}
                    >
                      Show All Points
                    </Button>
                  </div>
                );
              }

              return visiblePointEntries.map(({ pt, idx }) => {
              const range = pointTokenRanges[idx];
              const sliceTokens = range
                ? wordSpeech.tokens.slice(range.start, range.start + range.count)
                : [];
              const speakableInSlice = sliceTokens.filter((t) => t.isSpeakable);
              const isPointCompleted =
                speakingMode &&
                speakableInSlice.length > 0 &&
                speakableInSlice.every((t) => t.speakableIndex < wordSpeech.currentSpeakableIdx);
              const isPointActive =
                speakingMode &&
                speakableInSlice.some((t) => t.speakableIndex === wordSpeech.currentSpeakableIdx);

              const showTamil = Boolean(visibleTamilPoints[pt.point_number]);
              const showTanglish = Boolean(visibleTanglishPoints[pt.point_number]);
              const rating = pointRatings[pt.point_number];

              return (
                <div
                  key={pt.point_number}
                  className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 transition-colors ${
                    isPointActive
                      ? 'border-2 border-steel-blue bg-sky-blue/15 shadow-card'
                      : rating === 'hard'
                        ? 'border-2 border-espresso/80 bg-mocha/10'
                        : rating === 'medium'
                          ? 'border-steel-blue/80 bg-sky-blue/10'
                          : isPointCompleted || rating === 'easy'
                            ? 'border-steel-blue/60 bg-sky-blue/20'
                            : 'border-mocha/45 bg-ice-white'
                  }`}
                >
                  <div className="flex flex-col gap-2.5 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <span
                        className={`mt-0.5 flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-extrabold ${
                          rating === 'hard'
                            ? 'border-espresso bg-espresso text-ice-white'
                            : isPointActive || isPointCompleted || rating === 'medium'
                              ? 'border-steel-blue bg-steel-blue text-ice-white'
                              : rating === 'easy'
                                ? 'border-steel-blue bg-sky-blue text-espresso'
                                : 'border-mocha/60 bg-sky-blue/30 text-espresso'
                        }`}
                      >
                        {pt.point_number}
                      </span>

                      <div className="flex-1 min-w-0">
                        {speakingMode && sliceTokens.length > 0 ? (
                          <p
                            className="text-[15px] sm:text-lg font-medium text-espresso leading-relaxed"
                            aria-label={`Point ${pt.point_number} word-by-word speaking practice`}
                          >
                            {sliceTokens.map((tok, tokenOffset) => {
                              const isSpeakable = tok.isSpeakable;
                              const isCompleted =
                                isSpeakable && tok.speakableIndex < wordSpeech.currentSpeakableIdx;
                              const isCurrent =
                                isSpeakable &&
                                tok.speakableIndex === wordSpeech.currentSpeakableIdx;

                              let spanClass = 'inline transition-colors duration-150';
                              if (isCompleted) {
                                spanClass = 'inline word-speech-correct text-espresso';
                              } else if (isCurrent) {
                                spanClass = wordSpeech.isCurrentIncorrect
                                  ? 'inline word-speech-incorrect text-espresso'
                                  : 'inline bg-sky-blue/55 outline outline-2 outline-steel-blue outline-offset-1 rounded-xs text-espresso';
                              }

                              return (
                                <React.Fragment key={tok.index}>
                                  <span
                                    ref={isCurrent ? activeWordRef : undefined}
                                    className={spanClass}
                                  >
                                    {tok.raw}
                                  </span>
                                  {tokenOffset < sliceTokens.length - 1 ? ' ' : ''}
                                </React.Fragment>
                              );
                            })}
                          </p>
                        ) : (
                          <p className="text-[15px] sm:text-lg font-medium text-espresso leading-relaxed">
                            {pt.english}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Per-Point Listen + Translation Buttons (compact ordered bar) */}
                    <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 shrink-0 sm:pl-9 lg:pl-0">
                      <VoiceListenButton
                        itemId={`day-${day}-point-${pt.point_number}-en`}
                        language="en"
                        text={pt.english}
                        label="Listen"
                        className="w-full sm:w-auto"
                      />

                      {pt.tamil && (
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleTamilPoints((prev) => ({
                              ...prev,
                              [pt.point_number]: !prev[pt.point_number],
                            }))
                          }
                          className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                            showTamil
                              ? 'border-steel-blue bg-sky-blue/40 text-espresso'
                              : 'border-mocha bg-ice-white text-espresso hover:border-steel-blue hover:bg-sky-blue/25'
                          }`}
                        >
                          <Languages className="h-3.5 w-3.5 text-steel-blue shrink-0" />
                          <span className="truncate">{showTamil ? 'Hide Tamil' : 'Tamil'}</span>
                        </button>
                      )}

                      {pt.tanglish && (
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleTanglishPoints((prev) => ({
                              ...prev,
                              [pt.point_number]: !prev[pt.point_number],
                            }))
                          }
                          className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                            showTanglish
                              ? 'border-steel-blue bg-steel-blue text-ice-white'
                              : 'border-mocha bg-ice-white text-espresso hover:border-steel-blue hover:bg-sky-blue/25'
                          }`}
                        >
                          <Languages
                            className={`h-3.5 w-3.5 shrink-0 ${
                              showTanglish ? 'text-sky-blue' : 'text-steel-blue'
                            }`}
                          />
                          <span className="truncate">
                            {showTanglish ? 'Hide Tanglish' : 'Tanglish'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Revealed Translations (excluded from English WordSelectionSaver) */}
                  {(showTamil || showTanglish) && (
                    <div
                      data-no-word-saver="true"
                      className="grid gap-2 sm:pl-10"
                    >
                      {showTamil && pt.tamil && (
                        <div className="rounded-xl border border-mocha/45 bg-sky-blue/20 p-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5 flex-1 min-w-0">
                            <span className="block text-[11px] font-extrabold uppercase tracking-wide text-steel-blue">
                              Tamil Meaning
                            </span>
                            <p className="text-sm font-semibold text-espresso leading-relaxed">
                              {pt.tamil}
                            </p>
                          </div>
                          <TamilVoiceButton
                            itemId={`day-${day}-point-${pt.point_number}-ta`}
                            text={pt.tamil}
                            label="Listen Tamil"
                          />
                        </div>
                      )}

                      {showTanglish && pt.tanglish && (
                        <div className="rounded-xl border border-steel-blue/50 bg-espresso p-3 space-y-0.5">
                          <span className="block text-[11px] font-extrabold uppercase tracking-wide text-sky-blue">
                            Tanglish (Easy Spoken Meaning)
                          </span>
                          <p className="text-sm font-semibold text-ice-white leading-relaxed">
                            {pt.tanglish}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                  {/* Dedicated Easy / Medium / Hard Rating Row (aligned grid on mobile) */}
                  <div className="flex items-center gap-2 sm:pl-9 pt-2 border-t border-mocha/25">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-steel-blue shrink-0">
                      Level:
                    </span>
                    <div
                      className="grid grid-cols-3 gap-1.5 flex-1 sm:flex sm:flex-none sm:items-center"
                      role="group"
                      aria-label={`Difficulty rating for point ${pt.point_number}`}
                    >
                      {(
                        [
                          { id: 'easy', label: 'Easy' },
                          { id: 'medium', label: 'Medium' },
                          { id: 'hard', label: 'Hard' },
                        ] as const
                      ).map((opt) => {
                        const selected = rating === opt.id;
                        let selectedClass = '';
                        if (selected && opt.id === 'easy') {
                          selectedClass = 'border-steel-blue bg-sky-blue text-espresso shadow-card';
                        } else if (selected && opt.id === 'medium') {
                          selectedClass = 'border-steel-blue bg-steel-blue text-ice-white shadow-card';
                        } else if (selected && opt.id === 'hard') {
                          selectedClass = 'border-espresso bg-espresso text-ice-white shadow-card';
                        }

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => handleSelectDifficulty(pt.point_number, opt.id)}
                            className={`min-h-[30px] rounded-lg border px-2.5 py-1 text-[11px] sm:text-xs font-bold transition-colors cursor-pointer text-center ${
                              selected
                                ? selectedClass
                                : 'border-mocha/55 bg-ice-white text-espresso hover:border-steel-blue hover:bg-sky-blue/25'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
              });
            })()}

            {speakingMode && (
              <div className="rounded-2xl border border-mocha/45 bg-ice-white p-4 sm:p-5 space-y-4">
                {/* Inline Word Legend & Live Listening Status */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3 font-semibold text-steel-blue">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-4 rounded-xs bg-sky-blue/65 border border-steel-blue" />
                      Current word
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="word-speech-correct text-espresso font-bold">Word</span>
                      Correctly pronounced
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="word-speech-incorrect px-1 text-espresso font-bold">Word</span>
                      Incorrect / try again
                    </span>
                  </div>

                  {wordSpeech.status === 'listening' && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-steel-blue bg-sky-blue/35 px-3 py-1 font-extrabold text-espresso">
                      <span className="h-2 w-2 rounded-full bg-steel-blue animate-pulse" />
                      Listening continuously...
                    </span>
                  )}
                  {wordSpeech.status === 'paused' && (
                    <Badge tone="mocha">Speaking Paused</Badge>
                  )}
                </div>

                {/* Browser Compatibility or Permission Error */}
                {!wordSpeech.speechSupported && (
                  <div className="rounded-xl border border-mocha bg-mocha/20 px-4 py-3 text-xs font-semibold text-espresso flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-espresso" />
                    <span>
                      Your current browser does not support automatic Web Speech Recognition. Open
                      SpeakFlow in Google Chrome, Microsoft Edge, or Safari to practise real-time
                      word-by-word pronunciation.
                    </span>
                  </div>
                )}

                {wordSpeech.errorMessage && (
                  <div className="rounded-xl border border-mocha bg-mocha/20 px-4 py-3 text-xs font-semibold text-espresso flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-espresso" />
                    <span>{wordSpeech.errorMessage}</span>
                  </div>
                )}

                {/* Incorrect Pronunciation Guidance + Listen to Correct Pronunciation */}
                {wordSpeech.status !== 'completed' && wordSpeech.currentWord && (
                  <div
                    className={`rounded-xl border px-4 py-3 space-y-2 ${
                      wordSpeech.isCurrentIncorrect
                        ? 'border-mocha bg-mocha/15'
                        : 'border-mocha/40 bg-sky-blue/15'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs sm:text-sm space-y-0.5">
                        <p className="font-extrabold text-espresso">
                          Current word:{' '}
                          <span className="rounded-md bg-sky-blue/60 px-2 py-0.5 border border-steel-blue/50">
                            {wordSpeech.currentWord.cleanDisplay}
                          </span>
                        </p>
                        {wordSpeech.statusDetail ? (
                          <p className="text-xs font-semibold text-espresso/85">
                            {wordSpeech.statusDetail}
                          </p>
                        ) : (
                          <p className="text-xs font-medium text-steel-blue">
                            Click Start Speaking and read smoothly. The highlight moves automatically
                            as each word is pronounced clearly.
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          loading={wordSpeech.listeningWordTts}
                          onClick={wordSpeech.listenToCurrentWord}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          Listen to &ldquo;{wordSpeech.currentWord.cleanDisplay}&rdquo;
                        </Button>
                        {wordSpeech.isCurrentIncorrect && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={wordSpeech.retryCurrentWord}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Try Again
                          </Button>
                        )}
                      </div>
                    </div>

                    {wordSpeech.status === 'listening' && wordSpeech.liveTranscript && (
                      <p className="text-[11px] font-semibold text-steel-blue truncate">
                        Recognised speech: &ldquo;{wordSpeech.liveTranscript}&rdquo;
                      </p>
                    )}
                  </div>
                )}

                {/* Passage Completion Summary Banner */}
                {wordSpeech.status === 'completed' && (
                  <div className="rounded-xl border-2 border-steel-blue bg-sky-blue/25 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-steel-blue" />
                        <h3 className="text-sm sm:text-base font-extrabold text-espresso">
                          Speaking Practice Completed! You read every word in the passage aloud.
                        </h3>
                      </div>
                      <Badge tone="steel">100% Completed</Badge>
                    </div>
                    <p className="text-xs font-semibold text-steel-blue">
                      Correctly pronounced words: <strong className="text-espresso">{wordSpeech.correctCount}</strong>
                      {' • '}
                      Speaking accuracy: <strong className="text-espresso">{wordSpeech.accuracyPct}%</strong>
                      {' • '}
                      Progress: <strong className="text-espresso">{wordSpeech.progressPct}%</strong>
                      {wordSpeech.savingCompletion
                        ? ' • Saving completion...'
                        : wordSpeech.completionSaved
                          ? ' • Saved to your progress'
                          : ''}
                    </p>
                  </div>
                )}

                {/* Progress Bar & Word Counts */}
                <div className="space-y-2">
                  <div className="h-2.5 w-full overflow-hidden rounded-full border border-mocha/40 bg-mocha/20">
                    <div
                      className="h-full rounded-full bg-steel-blue transition-all duration-200"
                      style={{ width: `${wordSpeech.progressPct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-lg border border-mocha/40 bg-sky-blue/15 px-3 py-1.5">
                      <span className="text-steel-blue font-semibold">Correct words: </span>
                      <strong className="text-espresso">{wordSpeech.correctCount}</strong>
                    </div>
                    <div className="rounded-lg border border-mocha/40 bg-sky-blue/15 px-3 py-1.5">
                      <span className="text-steel-blue font-semibold">Remaining words: </span>
                      <strong className="text-espresso">{wordSpeech.remainingCount}</strong>
                    </div>
                    <div className="rounded-lg border border-mocha/40 bg-sky-blue/15 px-3 py-1.5">
                      <span className="text-steel-blue font-semibold">Progress: </span>
                      <strong className="text-espresso">{wordSpeech.progressPct}%</strong>
                    </div>
                    <div className="rounded-lg border border-mocha/40 bg-sky-blue/15 px-3 py-1.5">
                      <span className="text-steel-blue font-semibold">Accuracy: </span>
                      <strong className="text-espresso">{wordSpeech.accuracyPct}%</strong>
                    </div>
                  </div>
                </div>

                {/* Microphone Controls: Start / Pause / Resume / Stop / Restart */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {(wordSpeech.status === 'idle' || wordSpeech.status === 'completed') && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={wordSpeech.startSpeaking}
                        disabled={!wordSpeech.speechSupported}
                      >
                        <Mic className="h-4 w-4" />
                        {wordSpeech.status === 'completed' ? 'Practise Again' : 'Start Speaking'}
                      </Button>
                    )}

                    {wordSpeech.status === 'listening' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={wordSpeech.pauseSpeaking}
                      >
                        <Pause className="h-4 w-4" />
                        Pause Speaking
                      </Button>
                    )}

                    {(wordSpeech.status === 'paused' || wordSpeech.status === 'error') && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={wordSpeech.resumeSpeaking}
                        disabled={!wordSpeech.speechSupported}
                      >
                        <Play className="h-4 w-4" />
                        Resume Speaking
                      </Button>
                    )}

                    {(wordSpeech.status === 'listening' ||
                      wordSpeech.status === 'paused' ||
                      wordSpeech.status === 'error') && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={wordSpeech.stopSpeaking}
                      >
                        <Square className="h-4 w-4" />
                        Stop Speaking
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {wordSpeech.correctCount > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={wordSpeech.resetProgress}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        wordSpeech.stopSpeaking();
                        setSpeakingMode(false);
                      }}
                    >
                      Close Speaking Mode
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Reading & Typing Completion Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-mocha/40 pt-4">
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <Button
                type="button"
                variant={level1.reading_completed ? 'highlight' : 'secondary'}
                loading={markingReading}
                onClick={() => void handleMarkReadingDone()}
                className="w-full sm:w-auto"
              >
                <CheckCircle2 className="h-4 w-4" />
                {level1.reading_completed
                  ? 'Reading Completed'
                  : 'I Finished Reading This Passage'}
              </Button>

              <Button
                type="button"
                variant={speakingMode ? 'highlight' : 'secondary'}
                className="w-full sm:w-auto"
                onClick={() => {
                  setSpeakingMode((v) => {
                    const next = !v;
                    if (next) {
                      setDifficultyFilter('all');
                    } else {
                      wordSpeech.stopSpeaking();
                    }
                    return next;
                  });
                  setShowTypingTrainer(false);
                }}
              >
                <Mic className="h-4 w-4" />
                {speakingMode ? 'Hide Speaking Mode' : 'Practice Speaking'}
              </Button>

              <Button
                type="button"
                variant="primary"
                className="w-full sm:w-auto"
                onClick={() => {
                  wordSpeech.stopSpeaking();
                  setSpeakingMode(false);
                  setShowTypingTrainer((v) => !v);
                }}
              >
                <Keyboard className="h-4 w-4" />
                {showTypingTrainer
                  ? 'Hide Typing Practice'
                  : 'Practice Typing This Summary'}
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-steel-blue">
              <span>Reading: {level1.reading_completed ? 'Done' : 'Pending'}</span>
              <span>
                • Speaking:{' '}
                {wordSpeech.completionSaved || speakingCompletedOnBackend
                  ? 'Done'
                  : `${wordSpeech.progressPct}%`}
              </span>
              <span>• Typing: {level1.typing_results.length > 0 ? 'Done' : 'Pending'}</span>
            </div>
          </div>

          {level1.typing_results.length > 0 && (
            <div className="rounded-xl border border-sky-blue bg-sky-blue/20 p-3 space-y-1.5">
              <p className="text-xs font-extrabold text-espresso">
                Saved Typing Results ({level1.typing_results.length} attempt(s))
              </p>
              <div className="flex flex-wrap gap-2">
                {level1.typing_results.slice(0, 4).map((tr) => (
                  <Badge key={tr.id} tone="steel">
                    {tr.wpm} WPM • {tr.accuracy}% accuracy • {tr.total_mistakes} mistake(s)
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </Card>

        {showTypingTrainer && (
          <TypingPracticeTrainer
            title={level1.reading_title}
            passage={level1.reading_passage}
            saving={savingTyping}
            onComplete={handleSaveTyping}
            onClose={() => setShowTypingTrainer(false)}
          />
        )}
      </section>

      {/* PART 2 – CONVERSATION PRACTICE */}
      <Part2ConversationSection
        dayNumber={day}
        speakers={level1.speakers}
        lines={level1.conversation_lines}
        completed={level1.part2_completed}
        savedLinesPracticed={level1.conversation_lines_practiced}
        onMarkComplete={handleCompletePart2}
      />

      {/* PART 3 – SPEAKING & REFLECTION */}
      <Part3SpeakingReflectionSection
        lessonId={lesson.id}
        dayNumber={day}
        dayTitle={lesson.title}
        speakingPrompt={level1.speaking_prompt}
        reflectionQuestions={level1.reflection_questions}
        recordings={level1.recordings}
        savedReflection={level1.reflection}
        handwrittenNotes={level1.handwritten_notes}
        part3Completed={level1.part3_completed}
        onRefreshLesson={refreshLesson}
      />

      {/* Day 10 Level 1 Assessment Summary */}
      {day === 10 && level1.level1_summary && (
        <Card tone="steel" className="space-y-4 border-sky-blue shadow-soft">
          <div className="flex items-center gap-2">
            <Award className="h-6 w-6 text-sky-blue" />
            <div>
              <h2 className="text-xl font-extrabold text-ice-white">
                Day 10 Level 1 Progress Assessment Summary
              </h2>
              <p className="text-xs font-medium text-sky-blue">
                Your cumulative communication, typing, speaking, and notebook progress across Days
                1–10.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="rounded-xl border border-sky-blue/50 bg-espresso/40 p-3">
              <span className="block text-sky-blue font-semibold">Days Completed</span>
              <strong className="text-base font-extrabold text-ice-white">
                {level1.level1_summary.days_completed} / 10
              </strong>
            </div>
            <div className="rounded-xl border border-sky-blue/50 bg-espresso/40 p-3">
              <span className="block text-sky-blue font-semibold">Avg Typing Speed</span>
              <strong className="text-base font-extrabold text-ice-white">
                {level1.level1_summary.average_wpm} WPM
              </strong>
            </div>
            <div className="rounded-xl border border-sky-blue/50 bg-espresso/40 p-3">
              <span className="block text-sky-blue font-semibold">Avg Accuracy</span>
              <strong className="text-base font-extrabold text-ice-white">
                {level1.level1_summary.average_accuracy}%
              </strong>
            </div>
            <div className="rounded-xl border border-sky-blue/50 bg-espresso/40 p-3">
              <span className="block text-sky-blue font-semibold">Voice Clips</span>
              <strong className="text-base font-extrabold text-ice-white">
                {level1.level1_summary.recordings_count}
              </strong>
            </div>
            <div className="rounded-xl border border-sky-blue/50 bg-espresso/40 p-3">
              <span className="block text-sky-blue font-semibold">Reflections</span>
              <strong className="text-base font-extrabold text-ice-white">
                {level1.level1_summary.reflections_count} / 10
              </strong>
            </div>
            <div className="rounded-xl border border-sky-blue/50 bg-espresso/40 p-3">
              <span className="block text-sky-blue font-semibold">Notebook Pages</span>
              <strong className="text-base font-extrabold text-ice-white">
                {level1.level1_summary.handwritten_pages_count}
              </strong>
            </div>
          </div>
        </Card>
      )}

      {/* Final Day Completion Gate */}
      <Card tone="ice" className="space-y-4 border-mocha/55">
        {level1.day_completed || dayCompletionToast ? (
          <div className="rounded-2xl border border-steel-blue bg-sky-blue/25 p-5 space-y-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-steel-blue" />
              <span className="text-base font-extrabold text-espresso">DAY COMPLETED</span>
            </div>
            <p className="text-sm font-bold text-espresso">
              {dayCompletionToast ||
                "Congratulations! You have successfully completed today's English learning journey."}
            </p>
          </div>
        ) : (
          <p className="text-xs font-semibold text-steel-blue">
            Complete all three required parts above (Reading &amp; Typing, Conversation Practice, and
            Voice Recording + Reflection + Handwritten Notes) to finish Day {day}.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            size="lg"
            variant="primary"
            loading={completingDay}
            onClick={() => void handleCompleteDay()}
          >
            <CheckCircle2 className="h-4 w-4" />
            {level1.day_completed ? `Day ${day} Completed` : `Complete Day ${day}`}
          </Button>

          {day < 60 && (
            <Link to={`/lessons/${day + 1}`}>
              <Button variant="secondary">
                Next: Day {day + 1}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
};
