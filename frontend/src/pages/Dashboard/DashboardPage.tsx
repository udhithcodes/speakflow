import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Compass,
  Flame,
  Headphones,
  Mic,
  PenTool,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import { speakflowApi } from '../../services/api';
import {
  Badge,
  Button,
  Card,
  LoadingState,
  PageHeader,
  ProgressBar,
} from '../../components/ui';

function timeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

export const DashboardPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: speakflowApi.getDashboard,
  });

  if (isLoading || !data) {
    return <LoadingState label="Loading your SpeakFlow dashboard..." />;
  }

  const maxWeeklyMinutes = Math.max(
    data.daily_study_minutes,
    ...data.weekly_activity.map((d) => d.minutes_spent),
    15
  );

  const quickActions = [
    {
      title: 'Continue Learning',
      desc: `Day ${data.current_day}: ${data.today_topic}`,
      to: `/lessons/${data.current_day}`,
      icon: Compass,
    },
    {
      title: 'My Vocabulary',
      desc: 'Save words & copy ChatGPT prompts',
      to: '/my-vocabulary',
      icon: BookmarkPlus,
    },
    {
      title: '15 Daily Words',
      desc: `${data.daily_words_spoken_count ?? 0}/15 spoken today`,
      to: '/vocabulary',
      icon: BookOpen,
    },
    {
      title: '100 Sentences & Proctor Test',
      desc: `${data.sentences_read_count ?? 0}/100 read loudly`,
      to: '/reading-practice',
      icon: Volume2,
    },
    {
      title: 'Practice Speaking',
      desc: 'Record & replay aloud',
      to: '/speaking-lab',
      icon: Mic,
    },
    {
      title: 'Listening & Writing',
      desc: 'Audio dialogues & journal',
      to: '/listening-lab',
      icon: Headphones,
    },
    {
      title: 'Conversation Room',
      desc: 'Practice with fellow learners',
      to: '/conversation-room',
      icon: Users,
    },
  ];

  return (
    <div className="space-y-7 animate-fade-in">
      <PageHeader
        title={`${timeGreeting()}, ${data.user_display_name}!`}
        subtitle="Ready to improve your English today? • SpeakFlow – 60 Days to Confident English"
        action={
          <div className="flex items-center gap-2">
            <Badge tone="midnight">
              <Flame className="h-3.5 w-3.5 text-blush-pink" />
              {data.current_streak} day streak
            </Badge>
            <Badge tone="blush">
              <Sparkles className="h-3.5 w-3.5" />
              {data.total_xp} XP
            </Badge>
          </div>
        }
      />

      {/* Today's Learning & Overall Progress */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card
          tone="midnight"
          className="lg:col-span-7 flex flex-col justify-between space-y-6 border-soft-mauve"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone="plum">
                Level {data.current_level_number}: {data.current_level_title}
              </Badge>
              <Badge tone="blush" className="capitalize">
                {data.today_lesson_status.replace('_', ' ')}
              </Badge>
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blush-pink">
                Today’s Lesson • Day {data.current_day} of {data.total_days}
              </p>
              <h2 className="mt-1 text-2xl font-extrabold text-ivory sm:text-3xl">
                {data.today_topic}
              </h2>
            </div>
            <p className="text-sm font-medium text-ivory/80">
              Goal: {data.learning_goal} • Target: {data.daily_study_minutes} mins/day
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link to={`/lessons/${data.current_day}`}>
              <Button variant="primary" size="lg">
                Continue Learning
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/roadmap">
              <Button variant="outlineDark">View 60-Day Roadmap</Button>
            </Link>
          </div>
        </Card>

        <Card tone="ivory" className="lg:col-span-5 space-y-4 border-soft-mauve">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-royal-plum">Progress Overview</h2>
            <span className="text-xs font-bold text-soft-mauve">
              {data.completed_days} / {data.total_days} days
            </span>
          </div>
          <ProgressBar value={data.progress.overall_course} label="60-Day Course" tone="blush" />
          <ProgressBar value={data.progress.speaking} label="Speaking" tone="plum" />
          <ProgressBar value={data.progress.listening} label="Listening" tone="mauve" />
          <ProgressBar value={data.progress.writing} label="Writing" tone="mauve" />
          <ProgressBar
            value={Math.min(100, data.sentences_read_count ?? 0)}
            label={`100 Read-Aloud Sentences (${data.sentences_read_count ?? 0}/100)`}
            tone="blush"
          />
          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-deep-night/80">
            <Link
              to="/my-vocabulary"
              className="inline-flex items-center gap-1 font-bold text-royal-plum underline hover:text-soft-mauve"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              My Vocabulary
            </Link>
            <Link
              to="/vocabulary?tab=mydict"
              className="inline-flex items-center gap-1 font-bold text-royal-plum underline hover:text-soft-mauve"
            >
              Weak Points ({data.weak_points_count ?? 0})
            </Link>
            <Link
              to="/reading-practice"
              className="inline-flex items-center gap-1 font-bold text-royal-plum underline hover:text-soft-mauve"
            >
              <PenTool className="h-3.5 w-3.5" />
              Weekly Proctor Test
            </Link>
            <Link to="/progress" className="font-bold text-royal-plum underline hover:text-soft-mauve">
              Full Report
            </Link>
          </div>
        </Card>
      </div>

      {/* Quick Access */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-royal-plum">Quick Access</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {quickActions.map((act) => {
            const Icon = act.icon;
            return (
              <Link key={act.to} to={act.to} className="group">
                <Card
                  tone="ivory"
                  className="h-full p-4 border-soft-mauve hover:border-blush-pink hover:bg-midnight hover:text-ivory transition-all space-y-2"
                >
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-royal-plum text-blush-pink border border-soft-mauve">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold text-royal-plum group-hover:text-ivory">
                    {act.title}
                  </h3>
                  <p className="text-xs font-medium text-deep-night/80 group-hover:text-ivory/80 line-clamp-2">
                    {act.desc}
                  </p>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Weekly Progress */}
      <Card tone="ivory" className="space-y-4 border-soft-mauve">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-royal-plum">Weekly Study Activity</h2>
            <p className="text-xs font-medium text-deep-night/75">
              Minutes practiced each day over the last 7 days
            </p>
          </div>
          <Badge tone="blush">Best streak: {data.longest_streak} days</Badge>
        </div>

        <div className="grid grid-cols-7 gap-2 sm:gap-4 pt-3 items-end h-44">
          {data.weekly_activity.map((day) => {
            const heightPct = Math.max(
              10,
              Math.round((day.minutes_spent / maxWeeklyMinutes) * 100)
            );
            return (
              <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end">
                <span className="text-xs font-bold text-royal-plum">
                  {day.minutes_spent > 0 ? `${day.minutes_spent}m` : '0m'}
                </span>
                <div className="w-full max-w-10 flex-1 flex items-end rounded-xl bg-royal-plum/10 border border-soft-mauve/60 p-1">
                  <div
                    className={`w-full rounded-lg transition-all duration-500 ${
                      day.minutes_spent > 0 ? 'bg-royal-plum' : 'bg-soft-mauve/35'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-xs font-bold text-deep-night">{day.day_label}</span>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
