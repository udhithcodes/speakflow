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
            <Button>
              <PlayCircle className="h-4 w-4" />
              Continue Day {data.current_day}
            </Button>
          </Link>
        }
      />

      <Card tone="warm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-primary" />
            <span className="font-bold text-primary">
              {data.completed_days} of {data.total_days} days completed
            </span>
          </div>
          <Badge tone="primary">Current Day: {data.current_day}</Badge>
        </div>
        <ProgressBar value={(data.completed_days / data.total_days) * 100} />
      </Card>

      {/* Level Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedLevel('all')}
          className={`rounded-2xl px-4 py-2 text-xs font-bold border transition-all cursor-pointer ${
            selectedLevel === 'all'
              ? 'bg-primary text-cream border-primary'
              : 'bg-warm-neutral/60 text-primary border-muted-sage'
          }`}
        >
          All 6 Levels (60 Days)
        </button>
        {data.levels.map((lvl) => (
          <button
            type="button"
            key={lvl.id}
            onClick={() => setSelectedLevel(lvl.level_number)}
            className={`rounded-2xl px-4 py-2 text-xs font-bold border transition-all cursor-pointer ${
              selectedLevel === lvl.level_number
                ? 'bg-primary text-cream border-primary'
                : 'bg-warm-neutral/60 text-primary border-muted-sage hover:bg-soft-teal/35'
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
            <Card key={level.id} tone="cream" className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone="soft">
                      Level {level.level_number} • Days {level.day_start}–{level.day_end}
                    </Badge>
                    <span className="text-xs font-bold text-secondary">
                      {completedInLevel}/10 completed
                    </span>
                  </div>
                  <h2 className="mt-1.5 text-xl font-bold text-primary">{level.title}</h2>
                  <p className="text-sm font-medium text-secondary">{level.description}</p>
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
                      className={`rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                        isCurrent
                          ? 'bg-primary text-cream border-primary shadow-card'
                          : isDone
                            ? 'bg-soft-teal/30 text-primary border-muted-sage hover:border-primary'
                            : 'bg-warm-neutral/60 text-primary border-muted-sage hover:bg-soft-teal/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-extrabold uppercase ${
                            isCurrent ? 'text-cream/90' : 'text-secondary'
                          }`}
                        >
                          Day {lesson.day_number}
                        </span>
                        {isDone ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 opacity-60" />
                        )}
                      </div>
                      <div>
                        <h3 className="text-sm font-bold leading-snug">{lesson.title}</h3>
                        <p
                          className={`mt-1 text-xs font-medium ${
                            isCurrent ? 'text-cream/85' : 'text-secondary'
                          }`}
                        >
                          {lesson.is_assessment_day ? 'Milestone Check' : `${lesson.estimated_minutes} min`}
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
