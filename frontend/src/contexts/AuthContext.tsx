import React, { createContext, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { speakflowApi } from '../services/api';
import type { AuthMeResponse, IntegrationStatus } from '../types/api';

interface AuthContextValue {
  auth: AuthMeResponse | null;
  integrations: IntegrationStatus | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  refreshAuth: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();

  const authQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: speakflowApi.getMe,
    retry: false,
    staleTime: 60_000,
  });

  const integrationQuery = useQuery({
    queryKey: ['integrations-status'],
    queryFn: speakflowApi.getIntegrationStatus,
    enabled: !authQuery.isLoading && !authQuery.data?.user,
    staleTime: 120_000,
  });

  const refreshAuth = async () => {
    await queryClient.invalidateQueries({ queryKey: ['auth-me'] });
  };

  const signOut = async () => {
    await speakflowApi.logout();
    queryClient.clear();
    await queryClient.invalidateQueries({ queryKey: ['auth-me'] });
  };

  return (
    <AuthContext.Provider
      value={{
        auth: authQuery.data ?? null,
        integrations: integrationQuery.data ?? null,
        isLoading: authQuery.isLoading,
        isAuthenticated: Boolean(authQuery.data?.user),
        refreshAuth,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
