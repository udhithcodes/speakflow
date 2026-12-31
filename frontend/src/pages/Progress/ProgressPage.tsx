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
        <Card tone="ice" className="border-mocha/55">
          <p className="text-xs font-bold text-steel-blue">Days Completed</p>
          <p className="mt-1 text-3xl font-extrabold text-espresso">
            {data.completed_days}/{data.total_days}
          </p>
        </Card>
        <Card tone="ice" className="border-mocha/55">
          <p className="text-xs font-bold text-steel-blue">Current / Best Streak</p>
          <p className="mt-1 text-3xl font-extrabold text-espresso flex items-center gap-2">
            <Flame className="h-6 w-6 text-steel-blue" />
            {data.current_streak} / {data.longest_streak}d
          </p>
        </Card>
        <Card tone="espresso" className="border-mocha/60">
          <p className="text-xs font-bold text-sky-blue">Total XP Earned</p>
          <p className="mt-1 text-3xl font-extrabold text-ice-white flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-sky-blue" />
            {data.total_xp}
          </p>
        </Card>
        <Card tone="ice" className="border-mocha/55">
          <p className="text-xs font-bold text-steel-blue">Study Minutes</p>
          <p className="mt-1 text-3xl font-extrabold text-espresso">{data.total_study_minutes}m</p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card tone="ice" className="space-y-4 border-mocha/55">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-steel-blue" />
            <h2 className="text-lg font-bold text-espresso">Skill Breakdown</h2>
          </div>
          <ProgressBar
            value={data.skill_progress.overall_course}
            label="Overall 60-Day Course"
            tone="steel"
          />
          <ProgressBar value={data.skill_progress.speaking} label="Speaking" tone="steel" />
          <ProgressBar value={data.skill_progress.listening} label="Listening" tone="sky" />
          <ProgressBar value={data.skill_progress.writing} label="Writing" tone="sky" />
          <ProgressBar
            value={data.skill_progress.vocabulary}
            label="Vocabulary Mastery"
            tone="steel"
          />
        </Card>

        <Card tone="ice" className="space-y-4 border-mocha/55">
          <h2 className="text-lg font-bold text-espresso">Practice Volume</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-sky-blue bg-sky-blue/25 p-4 text-espresso">
              <p className="text-xs font-bold text-steel-blue">Speaking Recordings</p>
              <p className="mt-1 text-2xl font-extrabold text-espresso">
                {data.recent_speaking_count}
              </p>
            </div>
            <div className="rounded-xl border border-sky-blue bg-sky-blue/25 p-4 text-espresso">
              <p className="text-xs font-bold text-steel-blue">Listening Sessions</p>
              <p className="mt-1 text-2xl font-extrabold text-espresso">
                {data.recent_listening_count}
              </p>
            </div>
            <div className="rounded-xl border border-sky-blue bg-sky-blue/25 p-4 text-espresso">
              <p className="text-xs font-bold text-steel-blue">Writing Submissions</p>
              <p className="mt-1 text-2xl font-extrabold text-espresso">
                {data.recent_writing_count}
              </p>
            </div>
            <div className="rounded-xl border border-sky-blue bg-sky-blue/25 p-4 text-espresso">
              <p className="text-xs font-bold text-steel-blue">Mastered Words</p>
              <p className="mt-1 text-2xl font-extrabold text-espresso">
                {data.mastered_vocabulary_count}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Card tone="ice" className="space-y-4 border-mocha/55">
        <h2 className="text-lg font-bold text-espresso">Assessment History</h2>
        {data.assessment_history.length === 0 ? (
          <p className="text-sm font-medium text-steel-blue">
            No assessments recorded yet. Complete Day 10, 20, 30, 40, 50, or 60 milestones to track
            progress here!
          </p>
        ) : (
          <div className="space-y-3">
            {data.assessment_history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-mocha/50 bg-ice-white p-4 text-espresso"
              >
                <div>
                  <p className="text-sm font-bold capitalize text-espresso">
                    {item.assessment_type} Assessment
                  </p>
                  <p className="text-xs font-medium text-steel-blue">
                    Recommended level: {item.recommended_level.replace('_', ' ')} •{' '}
                    {new Date(item.created_at).toLocaleDateString()}
                  </p>
                </div>
                <Badge tone="sky">{Math.round(item.overall_score)}%</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
