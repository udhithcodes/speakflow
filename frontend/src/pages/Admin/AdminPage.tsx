import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Shield, Users } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import { Badge, Button, Card, LoadingState, PageHeader } from '../../components/ui';

interface AdminUserRow {
  id: string;
  email: string;
  full_name: string;
  display_name: string;
  avatar_url?: string | null;
  role: string;
  onboarding_completed: boolean;
  current_level: string;
  preferred_explanation_language: string;
  current_day: number;
  completed_days: number;
  current_streak: number;
  total_xp: number;
  total_study_minutes: number;
  speaking_recordings_count: number;
  last_login_at?: string | null;
  created_at: string;
}

export const AdminPage: React.FC = () => {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [userSearch, setUserSearch] = useState('');

  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    queryFn: speakflowApi.getAdminOverview,
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users', userSearch],
    queryFn: () => speakflowApi.getAdminUsers(userSearch.trim() || undefined),
  });

  const reportsQuery = useQuery({
    queryKey: ['admin-reports'],
    queryFn: speakflowApi.getAdminReports,
  });

  const handleReportStatus = async (id: string, status: string) => {
    try {
      await speakflowApi.updateAdminReport(id, status);
      pushToast(`Report marked as ${status}`, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-reports'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
      ]);
    } catch (err) {
      pushToast(extractErrorMessage(err));
    }
  };

  if (overviewQuery.isLoading) {
    return <LoadingState label="Loading SpeakFlow Admin Console..." />;
  }

  const ov = overviewQuery.data;
  const users = (usersQuery.data || []) as AdminUserRow[];
  const reports = (reportsQuery.data || []) as Array<{
    id: string;
    reason: string;
    details?: string;
    status: string;
    created_at: string;
  }>;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Admin Dashboard"
        subtitle="Track learner progress, platform metrics, and community safety moderation."
        action={
          <Badge tone="gold">
            <Shield className="h-3.5 w-3.5" />
            Admin Access
          </Badge>
        }
      />

      {ov && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card tone="dark" className="border-forest">
            <p className="text-xs font-bold text-sage">Total / Onboarded Users</p>
            <p className="mt-1 text-2xl font-extrabold text-sand">
              {ov.total_users} / {ov.onboarded_users}
            </p>
          </Card>
          <Card tone="dark" className="border-forest">
            <p className="text-xs font-bold text-sage">Completed Lessons</p>
            <p className="mt-1 text-2xl font-extrabold text-sand">
              {ov.total_completed_lessons}
            </p>
          </Card>
          <Card tone="dark" className="border-forest">
            <p className="text-xs font-bold text-sage">Speaking Recordings</p>
            <p className="mt-1 text-2xl font-extrabold text-gold">
              {ov.total_speaking_recordings}
            </p>
          </Card>
          <Card tone="dark" className="border-forest">
            <p className="text-xs font-bold text-sage">Open Safety Reports</p>
            <p className="mt-1 text-2xl font-extrabold text-gold">{ov.open_reports}</p>
          </Card>
        </div>
      )}

      {/* User Tracking Section */}
      <Card tone="sand" className="space-y-4 border-sage">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-forest" />
            <h2 className="text-lg font-bold text-forest">
              Learner Tracking ({users.length})
            </h2>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-forest" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search name or Gmail..."
              className="w-full rounded-xl border border-sage bg-sand pl-9 pr-3 py-2 text-xs font-semibold text-obsidian focus:border-forest focus:outline-none"
            />
          </div>
        </div>

        {usersQuery.isLoading ? (
          <LoadingState label="Loading learners..." />
        ) : users.length === 0 ? (
          <p className="text-sm font-medium text-obsidian/80">No users matched your search.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-sage text-forest uppercase">
                  <th className="py-2.5 pr-4 font-bold">Learner</th>
                  <th className="py-2.5 pr-4 font-bold">Status</th>
                  <th className="py-2.5 pr-4 font-bold">Level & Lang</th>
                  <th className="py-2.5 pr-4 font-bold">60-Day Progress</th>
                  <th className="py-2.5 pr-4 font-bold">Streak / XP</th>
                  <th className="py-2.5 pr-4 font-bold">Recordings</th>
                  <th className="py-2.5 font-bold">Joined / Last Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sage/40">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-dark-pine/5">
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5">
                        {u.avatar_url ? (
                          <img
                            src={u.avatar_url}
                            alt={u.display_name}
                            className="h-8 w-8 rounded-full border border-sage object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-dark-pine text-gold font-bold">
                            {u.display_name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-bold text-obsidian">{u.display_name}</p>
                          <p className="text-forest font-medium">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 space-y-1">
                      <Badge tone={u.role === 'admin' ? 'gold' : 'forest'}>{u.role}</Badge>
                      <span className="block font-semibold text-obsidian/75">
                        {u.onboarding_completed ? 'Onboarded' : 'Onboarding'}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-bold capitalize text-obsidian">
                        {u.current_level.replace('_', ' ')}
                      </p>
                      <p className="text-forest capitalize">
                        {u.preferred_explanation_language}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-bold text-obsidian">Day {u.current_day} / 60</p>
                      <p className="text-forest">{u.completed_days} completed</p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="font-bold text-obsidian">{u.current_streak}d streak</p>
                      <p className="text-forest">{u.total_xp} XP ({u.total_study_minutes}m)</p>
                    </td>
                    <td className="py-3 pr-4 font-bold text-obsidian">
                      {u.speaking_recordings_count}
                    </td>
                    <td className="py-3">
                      <p className="font-semibold text-obsidian">
                        Joined {new Date(u.created_at).toLocaleDateString()}
                      </p>
                      <p className="text-forest">
                        {u.last_login_at
                          ? `Active ${new Date(u.last_login_at).toLocaleDateString()}`
                          : 'Session created'}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card tone="sand" className="space-y-4 border-sage">
        <h2 className="text-lg font-bold text-forest">Safety Moderation Reports</h2>
        {reports.length === 0 ? (
          <p className="text-sm font-medium text-obsidian/80">No user reports to review.</p>
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest bg-dark-pine p-4 text-sand"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone="gold">{rep.status}</Badge>
                    <span className="text-sm font-bold text-sand">{rep.reason}</span>
                  </div>
                  {rep.details && (
                    <p className="mt-1 text-xs font-medium text-sage">{rep.details}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void handleReportStatus(rep.id, 'resolved')}
                  >
                    Resolve
                  </Button>
                  <Button
                    size="sm"
                    variant="outlineDark"
                    onClick={() => void handleReportStatus(rep.id, 'dismissed')}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
