import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Keyboard,
  Mic,
  Sparkles,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import type { LessonDetail, Level1DayState } from '../../types/api';
import { Badge, Button, Card, PageHeader } from '../ui';
import { VoiceListenButton } from '../TamilVoiceButton';
import {
  TypingPracticeTrainer,
  type TypingCompletionPayload,
} from './TypingPracticeTrainer';
import { SpeakingPracticeExercise } from './SpeakingPracticeExercise';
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
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [showTypingTrainer, setShowTypingTrainer] = useState(false);
  const [showSpeakingPractice, setShowSpeakingPractice] = useState(false);
  const [markingReading, setMarkingReading] = useState(false);
  const [savingTyping, setSavingTyping] = useState(false);
  const [completingDay, setCompletingDay] = useState(false);
  const [dayCompletionToast, setDayCompletionToast] = useState<string | null>(null);

  const refreshLesson = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['lesson', day] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['roadmap'] }),
      queryClient.invalidateQueries({ queryKey: ['progress-report'] }),
    ]);
  };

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
                <Badge tone="sky">{level1.reading_word_count} words</Badge>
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
                Read the passage below, select any unfamiliar word to save it to My Vocabulary, then
                type the complete summary cleanly.
              </p>
            </div>

            <VoiceListenButton
              itemId={`day-${day}-reading-audio`}
              language="en"
              text={level1.reading_passage}
              label="Listen to Passage"
            />
          </div>

          {/* Clean Reading Area */}
          <div className="rounded-2xl border border-mocha/45 bg-ice-white p-5 sm:p-7 space-y-4">
            <p className="text-base sm:text-lg font-medium text-espresso leading-relaxed">
              {level1.reading_passage}
            </p>
          </div>

          {/* Reading & Typing Completion Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mocha/40 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={level1.reading_completed ? 'highlight' : 'secondary'}
                loading={markingReading}
                onClick={() => void handleMarkReadingDone()}
              >
                <CheckCircle2 className="h-4 w-4" />
                {level1.reading_completed
                  ? 'Reading Completed'
                  : 'I Finished Reading This Passage'}
              </Button>

              <Button
                type="button"
                variant={showSpeakingPractice ? 'highlight' : 'secondary'}
                onClick={() => {
                  setShowSpeakingPractice((v) => !v);
                  setShowTypingTrainer(false);
                }}
              >
                <Mic className="h-4 w-4" />
                {showSpeakingPractice ? 'Hide Speaking Practice' : 'Practice Speaking'}
              </Button>

              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setShowTypingTrainer((v) => !v);
                  setShowSpeakingPractice(false);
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

        {showSpeakingPractice && (
          <SpeakingPracticeExercise
            dayNumber={day}
            readingTitle={level1.reading_title}
            passage={level1.reading_passage}
            onExit={() => setShowSpeakingPractice(false)}
          />
        )}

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
