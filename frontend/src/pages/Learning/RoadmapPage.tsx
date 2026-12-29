import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Circle, Compass, PlayCircle } from 'lucide-react';
import { speakflowApi } from '../../services/api';
import { Badge, Button, Card, LoadingState, PageHeader, ProgressBar } from '../../components/ui';

export const RoadmapPage: React.FC = () => {
  const [selectedLevel, setSelectedLevel] = useState<number | 'all'>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['roadmap'],
    queryFn: speakflowApi.getRoadmap,
  });

  if (isLoading || !data) {
    return <LoadingState label="Loading your 60-day SpeakFlow roadmap..." />;
  }

  const visibleLevels =
    selectedLevel === 'all'
      ? data.levels
      : data.levels.filter((l) => l.level_number === selectedLevel);

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="My 60-Day Learning Journey"
        subtitle={data.description}
        action={
          <Link to={`/lessons/${data.current_day}`}>
            <Button variant="primary">
              <PlayCircle className="h-4 w-4" />
              Continue Day {data.current_day}
            </Button>
          </Link>
        }
      />

      <Card tone="midnight" className="space-y-3 border-soft-mauve">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-ivory">
            <Compass className="h-5 w-5 text-blush-pink" />
            <span className="font-bold">
              {data.completed_days} of {data.total_days} days completed
            </span>
          </div>
          <Badge tone="blush">Current Day: {data.current_day}</Badge>
        </div>
        <ProgressBar
          value={(data.completed_days / data.total_days) * 100}
          tone="blush"
          surface="dark"
        />
      </Card>

      {/* Level Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedLevel('all')}
          className={`rounded-xl px-4 py-2 text-xs font-bold border transition-all cursor-pointer ${
            selectedLevel === 'all'
              ? 'bg-midnight text-blush-pink border-blush-pink'
              : 'bg-ivory text-deep-night border-soft-mauve hover:border-royal-plum'
          }`}
        >
          All 6 Levels (60 Days)
        </button>
        {data.levels.map((lvl) => (
          <button
            type="button"
            key={lvl.id}
            onClick={() => setSelectedLevel(lvl.level_number)}
            className={`rounded-xl px-4 py-2 text-xs font-bold border transition-all cursor-pointer ${
              selectedLevel === lvl.level_number
                ? 'bg-midnight text-blush-pink border-blush-pink'
                : 'bg-ivory text-deep-night border-soft-mauve hover:bg-royal-plum hover:text-ivory'
            }`}
          >
            Level {lvl.level_number} ({lvl.day_start}–{lvl.day_end})
          </button>
        ))}
      </div>

      {/* Levels & 10 Days each */}
      <div className="space-y-6">
        {visibleLevels.map((level) => {
          const completedInLevel = level.lessons.filter((l) => l.status === 'completed').length;
          return (
            <Card key={level.id} tone="ivory" className="space-y-4 border-soft-mauve">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone="midnight">
                      Level {level.level_number} • Days {level.day_start}–{level.day_end}
                    </Badge>
                    <span className="text-xs font-bold text-soft-mauve">
                      {completedInLevel}/10 completed
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-bold text-royal-plum">{level.title}</h2>
                  <p className="text-sm font-medium text-deep-night/80">{level.description}</p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {level.lessons.map((lesson) => {
                  const isCurrent = lesson.day_number === data.current_day;
                  const isDone = lesson.status === 'completed';
                  return (
                    <Link
                      key={lesson.id}
                      to={`/lessons/${lesson.day_number}`}
                      className={`rounded-xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                        isCurrent
                          ? 'bg-midnight text-ivory border-blush-pink shadow-card'
                          : isDone
                            ? 'bg-royal-plum text-ivory border-soft-mauve hover:border-blush-pink'
                            : 'bg-ivory text-deep-night border-soft-mauve hover:border-royal-plum'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-extrabold uppercase ${
                            isCurrent
                              ? 'text-blush-pink'
                              : isDone
                                ? 'text-blush-pink'
                                : 'text-soft-mauve'
                          }`}
                        >
                          Day {lesson.day_number}
                        </span>
                        {isDone ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-blush-pink" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 opacity-60" />
                        )}
                      </div>
                      <div>
                        <h3 className="text-sm font-bold leading-snug">{lesson.title}</h3>
                        <p
                          className={`mt-1 text-xs font-medium ${
                            isCurrent || isDone ? 'text-ivory/80' : 'text-soft-mauve'
                          }`}
                        >
                          {lesson.is_assessment_day
                            ? 'Milestone Check'
                            : `${lesson.estimated_minutes} min`}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
};
