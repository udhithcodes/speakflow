import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Compass,
  Headphones,
  Home,
  LayoutDashboard,
  LogOut,
  Mic,
  PenTool,
  Settings,
  Shield,
  Sparkles,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SpeakFlowLogo } from '../components/ui';

export const AppLayout: React.FC = () => {
  const { auth, signOut } = useAuth();
  const user = auth?.user;
  const profile = auth?.profile;

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/roadmap', label: 'My 60-Day Journey', icon: Compass },
    { to: '/speaking-lab', label: 'Speaking Lab', icon: Mic },
    { to: '/ai-tutor', label: 'AI Tutor', icon: Bot },
    { to: '/listening-lab', label: 'Listening Lab', icon: Headphones },
    { to: '/writing-lab', label: 'Writing Lab', icon: PenTool },
    { to: '/vocabulary', label: 'Vocabulary', icon: BookOpen },
    { to: '/conversation-room', label: 'Conversation Room', icon: Users },
    { to: '/progress', label: 'Progress', icon: BarChart3 },
    { to: '/achievements', label: 'Achievements', icon: Award },
    { to: '/profile', label: 'Profile and Settings', icon: Settings },
  ];

  if (user?.role === 'admin') {
    navItems.push({ to: '/admin', label: 'Admin Dashboard', icon: Shield });
  }

  const mobileNav = [
    { to: '/dashboard', label: 'Home', icon: Home },
    { to: '/roadmap', label: 'Learn', icon: Sparkles },
    { to: '/speaking-lab', label: 'Speak', icon: Mic },
    { to: '/profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-sand text-obsidian flex">
      {/* Desktop Sidebar — Dark Pine */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 border-r border-forest/60 bg-dark-pine px-4 py-6">
        <div className="px-2 mb-6">
          <SpeakFlowLogo tone="dark" />
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto pr-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-forest text-sand border-l-4 border-gold shadow-card'
                      : 'text-sand/90 hover:bg-forest/50 hover:text-sand'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-gold' : 'text-sage group-hover:text-sand'
                      }`}
                    />
                    <span className="flex-1">{item.label}</span>
                    {isActive && <span className="h-1.5 w-1.5 rounded-full bg-gold" />}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="mt-4 border-t border-forest/60 pt-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-obsidian/70 p-3 border border-forest/60">
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={profile?.display_name || user.full_name}
                className="h-9 w-9 rounded-full object-cover border border-gold"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-forest text-sand font-bold text-sm border border-gold">
                {(profile?.display_name || user?.full_name || 'S').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-sand">
                {profile?.display_name || user?.full_name}
              </p>
              <p className="truncate text-xs font-medium text-sage">
                {profile?.preferred_explanation_language === 'tamil' ? 'EN + தமிழ்' : 'English'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void signOut()}
            className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-sand hover:bg-forest/60 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4 text-sage" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area — Warm Sand */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Mobile & Tablet Top Bar — Dark Pine */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-forest bg-dark-pine px-4 py-3 lg:hidden">
          <SpeakFlowLogo tone="dark" />
          <NavLink
            to="/settings"
            className="rounded-xl border border-gold/70 bg-forest px-3 py-1.5 text-xs font-semibold text-sand hover:bg-gold hover:text-obsidian transition-colors"
          >
            Settings
          </NavLink>
        </header>

        <main className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-10 lg:py-8 lg:pb-10 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation — Dark Pine */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-forest bg-dark-pine px-2 py-2 lg:hidden"
      >
        {mobileNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-xl py-1.5 text-xs font-semibold transition-colors ${
                  isActive ? 'bg-forest text-gold border border-gold/50' : 'text-sand'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
