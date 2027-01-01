import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Compass, PlayCircle } from 'lucide-react';
import { speakflowApi } from '../../services/api';
import { Badge, Button, Card, LoadingState, PageHeader, ProgressBar } from '../../components/ui';

export const RoadmapPage: React.FC = () => {
  const [selectedLevel, setSelectedLevel] = useState<number | 'all'>('all');
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['roadmap'],
    queryFn: speakflowApi.getRoadmap,
  });

  const prefetchDay = (dayNum: number) => {
    void queryClient.prefetchQuery({
      queryKey: ['lesson', dayNum],
      queryFn: () => speakflowApi.getLesson(dayNum),
      staleTime: 180_000,
    });
  };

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

      <Card tone="espresso" className="space-y-3 border-mocha/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-ice-white">
            <Compass className="h-5 w-5 text-sky-blue" />
            <span className="font-bold">
              {data.completed_days} of {data.total_days} days completed
            </span>
          </div>
          <Badge tone="sky">Current Day: {data.current_day}</Badge>
        </div>
        <ProgressBar
          value={(data.completed_days / data.total_days) * 100}
          tone="sky"
          surface="dark"
        />
      </Card>

      {/* Level Filter Tabs — Clean Ordered Grid */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedLevel('all')}
          className={`col-span-2 sm:col-span-1 rounded-xl px-3.5 py-2 text-xs font-bold border transition-colors cursor-pointer ${selectedLevel === 'all'
            ? 'bg-steel-blue text-ice-white border-steel-blue shadow-card'
            : 'bg-ice-white text-espresso border-mocha/70 hover:border-steel-blue'
            }`}
        >
          All 6 Levels (60 Days)
        </button>
        {data.levels.map((lvl) => (
          <button
            type="button"
            key={lvl.id}
            onClick={() => setSelectedLevel(lvl.level_number)}
            className={`rounded-xl px-3 py-2 text-xs font-bold border transition-colors cursor-pointer text-center ${selectedLevel === lvl.level_number
              ? 'bg-steel-blue text-ice-white border-steel-blue shadow-card'
              : 'bg-ice-white text-espresso border-mocha/70 hover:bg-sky-blue/30 hover:border-steel-blue'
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
            <Card key={level.id} tone="ice" className="space-y-4 border-mocha/55">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone="steel">
                      Level {level.level_number} • Days {level.day_start}–{level.day_end}
                    </Badge>
                    <span className="text-xs font-bold text-steel-blue">
                      {completedInLevel}/10 completed
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-bold text-espresso">{level.title}</h2>
                  <p className="text-sm font-medium text-steel-blue">{level.description}</p>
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
                      onMouseEnter={() => prefetchDay(lesson.day_number)}
                      onTouchStart={() => prefetchDay(lesson.day_number)}
                      className={`rounded-xl border p-3.5 sm:p-4 transition-colors flex flex-col justify-between gap-2.5 ${isCurrent
                        ? 'bg-steel-blue text-ice-white border-steel-blue shadow-card'
                        : isDone
                          ? 'bg-sky-blue/35 text-espresso border-steel-blue hover:bg-sky-blue/50'
                          : 'bg-ice-white text-espresso border-mocha/60 hover:border-steel-blue hover:bg-sky-blue/15'
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-extrabold uppercase ${isCurrent
                            ? 'text-sky-blue'
                            : isDone
                              ? 'text-steel-blue'
                              : 'text-mocha'
                            }`}
                        >
                          Day {lesson.day_number}
                        </span>
                        {isDone ? (
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${isCurrent ? 'text-sky-blue' : 'text-steel-blue'
                              }`}
                          />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 opacity-60" />
                        )}
                      </div>
                      <div>
                        <h3 className="text-sm font-bold leading-snug">{lesson.title}</h3>
                        <p
                          className={`mt-1 text-xs font-medium ${isCurrent ? 'text-ice-white/85' : 'text-steel-blue'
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
