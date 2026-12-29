import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, Lock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { speakflowApi } from '../../services/api';
import { Badge, Card, LoadingState, PageHeader } from '../../components/ui';

export const AchievementsPage: React.FC = () => {
  const { auth } = useAuth();
  const isTamil = auth?.profile.preferred_explanation_language === 'tamil';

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
            tone={ach.unlocked ? 'teal' : 'cream'}
            className={`space-y-3 ${ach.unlocked ? '' : 'opacity-80'}`}
          >
            <div className="flex items-center justify-between">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                  ach.unlocked
                    ? 'bg-primary text-cream'
                    : 'bg-warm-neutral text-secondary border border-muted-sage'
                }`}
              >
                {ach.unlocked ? <Award className="h-5 w-5" /> : <Lock className="h-4 w-4" />}
              </div>
              <Badge tone={ach.unlocked ? 'primary' : 'warm'}>+{ach.xp_reward} XP</Badge>
            </div>

            <div>
              <h2 className="text-lg font-bold text-primary">{ach.title}</h2>
              <p className="mt-1 text-sm font-medium text-primary/90">{ach.description}</p>
              {isTamil && ach.description_tamil && (
                <p className="mt-1 text-xs font-medium text-secondary">{ach.description_tamil}</p>
              )}
            </div>

            <p className="text-xs font-bold text-secondary">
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
