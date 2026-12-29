import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Flame, Sparkles } from 'lucide-react';
import { speakflowApi } from '../../services/api';
import { Badge, Card, LoadingState, PageHeader, ProgressBar } from '../../components/ui';

export const ProgressPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['progress-report'],
    queryFn: speakflowApi.getProgressReport,
  });

  if (isLoading || !data) {
    return <LoadingState label="Generating your progress report..." />;
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Progress & Reports"
        subtitle="Track your 60-day completion, study consistency, and skill growth over time."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card tone="midnight" className="border-soft-mauve">
          <p className="text-xs font-bold text-blush-pink">Days Completed</p>
          <p className="mt-1 text-3xl font-extrabold text-ivory">
            {data.completed_days}/{data.total_days}
          </p>
        </Card>
        <Card tone="midnight" className="border-soft-mauve">
          <p className="text-xs font-bold text-blush-pink">Current / Best Streak</p>
          <p className="mt-1 text-3xl font-extrabold text-ivory flex items-center gap-2">
            <Flame className="h-6 w-6 text-blush-pink" />
            {data.current_streak} / {data.longest_streak}d
          </p>
        </Card>
        <Card tone="midnight" className="border-soft-mauve">
          <p className="text-xs font-bold text-blush-pink">Total XP Earned</p>
          <p className="mt-1 text-3xl font-extrabold text-blush-pink flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-blush-pink" />
            {data.total_xp}
          </p>
        </Card>
        <Card tone="midnight" className="border-soft-mauve">
          <p className="text-xs font-bold text-blush-pink">Study Minutes</p>
          <p className="mt-1 text-3xl font-extrabold text-ivory">{data.total_study_minutes}m</p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card tone="ivory" className="space-y-4 border-soft-mauve">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-royal-plum" />
            <h2 className="text-lg font-bold text-royal-plum">Skill Breakdown</h2>
          </div>
          <ProgressBar
            value={data.skill_progress.overall_course}
            label="Overall 60-Day Course"
            tone="blush"
          />
          <ProgressBar value={data.skill_progress.speaking} label="Speaking" tone="plum" />
          <ProgressBar value={data.skill_progress.listening} label="Listening" tone="mauve" />
          <ProgressBar value={data.skill_progress.writing} label="Writing" tone="mauve" />
          <ProgressBar
            value={data.skill_progress.vocabulary}
            label="Vocabulary Mastery"
            tone="plum"
          />
        </Card>

        <Card tone="ivory" className="space-y-4 border-soft-mauve">
          <h2 className="text-lg font-bold text-royal-plum">Practice Volume</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-soft-mauve bg-midnight p-4 text-ivory">
              <p className="text-xs font-bold text-ivory/80">Speaking Recordings</p>
              <p className="mt-1 text-2xl font-extrabold text-blush-pink">
                {data.recent_speaking_count}
              </p>
            </div>
            <div className="rounded-xl border border-soft-mauve bg-midnight p-4 text-ivory">
              <p className="text-xs font-bold text-ivory/80">Listening Sessions</p>
              <p className="mt-1 text-2xl font-extrabold text-blush-pink">
                {data.recent_listening_count}
              </p>
            </div>
            <div className="rounded-xl border border-soft-mauve bg-midnight p-4 text-ivory">
              <p className="text-xs font-bold text-ivory/80">Writing Submissions</p>
              <p className="mt-1 text-2xl font-extrabold text-blush-pink">
                {data.recent_writing_count}
              </p>
            </div>
            <div className="rounded-xl border border-soft-mauve bg-midnight p-4 text-ivory">
              <p className="text-xs font-bold text-ivory/80">Mastered Words</p>
              <p className="mt-1 text-2xl font-extrabold text-blush-pink">
                {data.mastered_vocabulary_count}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card tone="ivory" className="space-y-4 border-soft-mauve">
        <h2 className="text-lg font-bold text-royal-plum">Assessment History</h2>
        {data.assessment_history.length === 0 ? (
          <p className="text-sm font-medium text-deep-night/80">
            No assessments recorded yet. Complete Day 10, 20, 30, 40, 50, or 60 milestones to track
            progress here!
          </p>
        ) : (
          <div className="space-y-3">
            {data.assessment_history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-soft-mauve bg-midnight p-4 text-ivory"
              >
                <div>
                  <p className="text-sm font-bold capitalize text-ivory">
                    {item.assessment_type} Assessment
                  </p>
                  <p className="text-xs font-medium text-ivory/80">
                    Recommended level: {item.recommended_level.replace('_', ' ')} •{' '}
                    {new Date(item.created_at).toLocaleDateString()}
                  </p>
                </div>
                <Badge tone="blush">{Math.round(item.overall_score)}%</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
