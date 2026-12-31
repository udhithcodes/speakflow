import React, { useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Award,
  BarChart3,
  BookmarkPlus,
  ClipboardCheck,
  Compass,
  Headphones,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PenTool,
  Settings,
  Shield,
  Sparkles,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { speakflowApi } from '../services/api';
import { SpeakFlowLogo } from '../components/ui';
import { WordSelectionSaver } from '../components/WordSelectionSaver';

export const AppLayout: React.FC = () => {
  const { auth, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mainContentRef = useRef<HTMLElement>(null);
  const user = auth?.user;
  const profile = auth?.profile;

  const prefetchRouteData = (to: string) => {
    const staleTime = 60_000;
    if (to === '/dashboard') {
      void queryClient.prefetchQuery({
        queryKey: ['dashboard'],
        queryFn: speakflowApi.getDashboard,
        staleTime,
      });
    } else if (to === '/roadmap') {
      void queryClient.prefetchQuery({
        queryKey: ['roadmap'],
        queryFn: speakflowApi.getRoadmap,
        staleTime,
      });
    } else if (to === '/my-vocabulary') {
      void queryClient.prefetchQuery({
        queryKey: ['my-dictionary', 'all', 'recent', ''],
        queryFn: () =>
          speakflowApi.getMyDictionary({ favourite_only: false, weak_only: false, sort: 'recent' }),
        staleTime,
      });
    } else if (to === '/listening-lab') {
      void queryClient.prefetchQuery({
        queryKey: ['listening-exercises', ''],
        queryFn: () => speakflowApi.listListeningExercises(undefined),
        staleTime,
      });
    } else if (to === '/progress') {
      void queryClient.prefetchQuery({
        queryKey: ['progress-report'],
        queryFn: speakflowApi.getProgressReport,
        staleTime,
      });
    } else if (to === '/achievements') {
      void queryClient.prefetchQuery({
        queryKey: ['achievements'],
        queryFn: speakflowApi.getAchievements,
        staleTime,
      });
    }
  };

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/roadmap', label: 'My 60-Day Journey', icon: Compass },
    { to: '/my-vocabulary', label: 'My Vocabulary', icon: BookmarkPlus },
    { to: '/speaking-lab', label: 'Speaking Lab', icon: Mic },
    { to: '/listening-lab', label: 'Listening Lab', icon: Headphones },
    { to: '/writing-lab', label: 'Writing Lab', icon: PenTool },
    { to: '/conversation-room', label: 'Conversation Room', icon: Users },
    { to: '/progress', label: 'Progress', icon: BarChart3 },
    { to: '/achievements', label: 'Achievements', icon: Award },
    { to: '/profile', label: 'Profile & Settings', icon: Settings },
  ];

  if (user?.role === 'proctor' || user?.role === 'admin') {
    navItems.push({ to: '/proctor', label: 'Proctor Console', icon: ClipboardCheck });
  }
  if (user?.role === 'admin') {
    navItems.push({ to: '/admin', label: 'Admin Dashboard', icon: Shield });
  }

  const mobileNav = [
    { to: '/dashboard', label: 'Home', icon: Home },
    { to: '/roadmap', label: 'Learn', icon: Sparkles },
    { to: '/speaking-lab', label: 'Speak', icon: Mic },
    { to: '/my-vocabulary', label: 'My Vocab', icon: BookmarkPlus },
    { to: '/profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-ice-white text-espresso flex">
      {/* Desktop Sidebar — Dark Espresso */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 border-r border-mocha/45 bg-espresso px-4 py-6">
        <div className="px-2 mb-6">
          <SpeakFlowLogo tone="dark" />
        </div>

        <nav
          className="sidebar-scroll flex-1 space-y-1 overflow-y-auto pr-1"
          aria-label="Main navigation"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onMouseEnter={() => prefetchRouteData(item.to)}
                onFocus={() => prefetchRouteData(item.to)}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${isActive
                    ? 'bg-steel-blue text-ice-white border-l-4 border-sky-blue shadow-card'
                    : 'text-ice-white/90 hover:bg-steel-blue/45 hover:text-ice-white'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${isActive
                        ? 'text-sky-blue'
                        : 'text-mocha group-hover:text-sky-blue'
                        }`}
                    />
                    <span className="flex-1">{item.label}</span>
                    {isActive && <span className="h-1.5 w-1.5 rounded-full bg-sky-blue" />}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="mt-4 border-t border-mocha/45 pt-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-steel-blue/25 p-3 border border-mocha/60">
            {user?.avatar_url && !avatarFailed ? (
              <img
                src={user.avatar_url}
                alt={profile?.display_name || user.full_name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-9 w-9 rounded-full object-cover border border-sky-blue"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-steel-blue text-ice-white font-bold text-sm border border-sky-blue">
                {(profile?.display_name || user?.full_name || 'S').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ice-white">
                {profile?.display_name || user?.full_name}
              </p>
              <p className="truncate text-xs font-medium text-sky-blue">
                {profile?.preferred_explanation_language === 'tamil'
                  ? 'English + Tamil Meanings'
                  : 'English'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void signOut()}
            className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ice-white hover:bg-steel-blue/60 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4 text-sky-blue" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area — Ice White */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Mobile & Tablet Top Bar — Dark Espresso */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-mocha/50 bg-espresso px-3.5 py-2.5 lg:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-mocha/60 bg-steel-blue/35 text-ice-white hover:border-sky-blue hover:bg-steel-blue transition-colors cursor-pointer"
            >
              <Menu className="h-5 w-5 text-sky-blue" />
            </button>
            <SpeakFlowLogo tone="dark" />
          </div>
          <NavLink
            to="/settings"
            className="shrink-0 rounded-xl border border-sky-blue/60 bg-steel-blue px-3 py-2 text-xs font-semibold text-ice-white hover:bg-sky-blue hover:text-espresso transition-colors"
          >
            Settings
          </NavLink>
        </header>

        {/* Mobile Full Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-espresso/75"
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-mocha/55 bg-espresso px-4 py-5 shadow-soft animate-fade-in">
              <div className="mb-5 flex items-center justify-between gap-2">
                <SpeakFlowLogo tone="dark" />
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-mocha/60 text-ice-white hover:border-sky-blue hover:text-sky-blue cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav
                className="sidebar-scroll flex-1 space-y-1 overflow-y-auto pr-1"
                aria-label="Mobile drawer navigation"
              >
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                          isActive
                            ? 'bg-steel-blue text-ice-white border-l-4 border-sky-blue shadow-card'
                            : 'text-ice-white/90 hover:bg-steel-blue/45 hover:text-ice-white'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-sky-blue' : 'text-mocha'
                            }`}
                          />
                          <span className="flex-1 truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </nav>

              <div className="mt-4 border-t border-mocha/45 pt-4 space-y-3">
                <div className="flex items-center gap-3 rounded-xl bg-steel-blue/25 p-3 border border-mocha/60">
                  {user?.avatar_url && !avatarFailed ? (
                    <img
                      src={user.avatar_url}
                      alt={profile?.display_name || user.full_name}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="h-9 w-9 rounded-full object-cover border border-sky-blue"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-steel-blue text-ice-white font-bold text-sm border border-sky-blue">
                      {(profile?.display_name || user?.full_name || 'S').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ice-white">
                      {profile?.display_name || user?.full_name}
                    </p>
                    <p className="truncate text-xs font-medium text-sky-blue">
                      {profile?.preferred_explanation_language === 'tamil'
                        ? 'English + Tamil Meanings'
                        : 'English'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void signOut();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ice-white hover:bg-steel-blue/60 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4 text-sky-blue" />
                  <span>Sign out</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        <main
          ref={mainContentRef}
          className="flex-1 px-3.5 py-5 pb-28 sm:px-6 lg:px-10 lg:py-8 lg:pb-10 max-w-6xl w-full mx-auto"
        >
          <Outlet />
          <WordSelectionSaver containerRef={mainContentRef} />
        </main>
      </div>

      {/* Mobile Bottom Navigation — Dark Espresso */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 gap-1 border-t border-mocha/50 bg-espresso px-1.5 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] lg:hidden"
      >
        {mobileNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition-colors min-w-0 ${isActive
                  ? 'bg-steel-blue text-sky-blue border border-sky-blue/60'
                  : 'text-ice-white'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="max-w-full truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
