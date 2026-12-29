import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LoadingState } from '../components/ui';

export const ProtectedRoute: React.FC<{
  requireOnboardingComplete?: boolean;
  requireAdmin?: boolean;
}> = ({ requireOnboardingComplete = true, requireAdmin = false }) => {
  const { auth, isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-ivory flex items-center justify-center">
        <LoadingState />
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

  return <Outlet />;
};
