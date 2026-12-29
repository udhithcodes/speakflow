import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { extractErrorMessage, speakflowApi } from '../../services/api';
import { Badge, Button, Card, LoadingState, PageHeader } from '../../components/ui';

export const AdminPage: React.FC = () => {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    queryFn: speakflowApi.getAdminOverview,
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
        subtitle="Platform health, curriculum metrics, and community safety moderation."
        action={
          <Badge tone="primary">
            <Shield className="h-3.5 w-3.5" />
            Admin Access
          </Badge>
        }
      />

      {ov && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card tone="warm">
            <p className="text-xs font-bold text-secondary">Total Users</p>
            <p className="mt-1 text-2xl font-extrabold text-primary">{ov.total_users}</p>
          </Card>
          <Card tone="warm">
            <p className="text-xs font-bold text-secondary">Completed Lessons</p>
            <p className="mt-1 text-2xl font-extrabold text-primary">
              {ov.total_completed_lessons}
            </p>
          </Card>
          <Card tone="warm">
            <p className="text-xs font-bold text-secondary">Speaking Recordings</p>
            <p className="mt-1 text-2xl font-extrabold text-primary">
              {ov.total_speaking_recordings}
            </p>
          </Card>
          <Card tone="warm">
            <p className="text-xs font-bold text-secondary">Open Safety Reports</p>
            <p className="mt-1 text-2xl font-extrabold text-primary">{ov.open_reports}</p>
          </Card>
        </div>
      )}

      <Card tone="cream" className="space-y-4">
        <h2 className="text-lg font-bold text-primary">Safety Moderation Reports</h2>
        {reports.length === 0 ? (
          <p className="text-sm font-medium text-secondary">No user reports to review.</p>
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-muted-sage bg-warm-neutral/40 p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone="soft">{rep.status}</Badge>
                    <span className="text-sm font-bold text-primary">{rep.reason}</span>
                  </div>
                  {rep.details && (
                    <p className="mt-1 text-xs font-medium text-secondary">{rep.details}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleReportStatus(rep.id, 'resolved')}
                  >
                    Resolve
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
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
