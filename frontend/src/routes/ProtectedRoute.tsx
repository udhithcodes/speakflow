import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LoadingState } from '../components/ui';

export const ProtectedRoute: React.FC<{
  requireOnboardingComplete?: boolean;
  requireAdmin?: boolean;
  requireProctor?: boolean;
}> = ({ requireOnboardingComplete = true, requireAdmin = false, requireProctor = false }) => {
  const { auth, isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-ice-white flex items-center justify-center">
        <LoadingState fullscreen label="Restoring your SpeakFlow session..." />
      </div>
    );
  }

  if (!isAuthenticated || !auth) {
    return <Navigate to="/login" replace />;
  }

  if (requireOnboardingComplete && !auth.user.onboarding_completed) {
    return <Navigate to="/onboarding" replace />;
  }

  if (requireAdmin && auth.user.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  if (requireProctor && !['admin', 'proctor'].includes(auth.user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
};
