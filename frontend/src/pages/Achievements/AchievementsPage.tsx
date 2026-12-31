import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, Lock } from 'lucide-react';
import { speakflowApi } from '../../services/api';
import { Badge, Card, LoadingState, PageHeader } from '../../components/ui';

export const AchievementsPage: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['achievements'],
    queryFn: speakflowApi.getAchievements,
  });

  if (isLoading || !data) {
    return <LoadingState label="Loading achievements..." />;
  }

  const unlockedCount = data.filter((a) => a.unlocked).length;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Achievements"
        subtitle={`${unlockedCount} of ${data.length} milestones unlocked on your SpeakFlow journey.`}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((ach) => (
          <Card
            key={ach.id}
            tone={ach.unlocked ? 'sky' : 'ice'}
            className={`space-y-3 ${
              ach.unlocked ? 'border-steel-blue shadow-soft' : 'border-mocha/55 opacity-90'
            }`}
          >
            <div className="flex items-center justify-between">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                  ach.unlocked
                    ? 'bg-steel-blue text-ice-white border-steel-blue'
                    : 'bg-ice-white text-mocha border-mocha/60'
                }`}
              >
                {ach.unlocked ? <Award className="h-5 w-5 text-sky-blue" /> : <Lock className="h-4 w-4" />}
              </div>
              <Badge tone={ach.unlocked ? 'espresso' : 'ice'}>+{ach.xp_reward} XP</Badge>
            </div>

            <div>
              <h2 className="text-lg font-bold text-espresso">{ach.title}</h2>
              <p className="mt-1 text-sm font-medium text-steel-blue">{ach.description}</p>
            </div>

            <p className="text-xs font-bold text-espresso">
              {ach.unlocked && ach.unlocked_at
                ? `Unlocked ${new Date(ach.unlocked_at).toLocaleDateString()}`
                : 'Keep practicing to unlock'}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
};
