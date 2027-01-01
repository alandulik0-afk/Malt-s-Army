import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Crown,
  FileEdit,
  Hash,
  Inbox,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageSquarePlus,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, ApiError } from '../../lib/api';
import { SITE_ASSETS } from '../../lib/constants';
import type { OwnerTab, UserProfile } from '../../types';
import { Avatar } from '../Avatar';
import { AvatarPicker } from '../AvatarPicker';
import {
  OwnerAccountsSection,
  OwnerApplicationsSection,
  OwnerDashboardSection,
  OwnerManagementSection,
  OwnerRolesSection,
} from './OwnerSectionsA';
import {
  OwnerAuditLogsSection,
  OwnerDiscordSection,
  OwnerEditorSection,
  OwnerSecuritySection,
  OwnerSettingsSection,
  OwnerStatisticsSection,
} from './OwnerSectionsB';
import { OwnerChannelsSection } from './OwnerChannelsSection';

export function OwnerPanel() {
  const {
    user,
    isOwnerUnlocked,
    setAuthState,
    refreshAuth,
    refreshSite,
    openAuthModal,
    navigate,
    notify,
  } = useApp();

  const [tab, setTab] = useState<OwnerTab>('dashboard');
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  // First-run Alan setup state
  const [setupCode, setSetupCode] = useState('');
  const [setupUsername, setSetupUsername] = useState('Alan');
  const [setupDisplayName, setSetupDisplayName] = useState('Alan');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupDiscord, setSetupDiscord] = useState('');
  const [setupAvatar, setSetupAvatar] = useState(SITE_ASSETS.avatarAlan);
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Existing Owner unlock state
  const [unlockCode, setUnlockCode] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  const loadBootstrap = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await apiFetch<{
        needsSetup: boolean;
        isAuthenticated: boolean;
        isOwner: boolean;
        isUnlocked: boolean;
      }>('/api/owner/bootstrap-status');
      setNeedsSetup(res.needsSetup);
    } catch {
      notify('Could not check Owner Panel status.', 'error');
    } finally {
      setStatusLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    setSetupBusy(true);
    try {
      const res = await apiFetch<{
        user: UserProfile;
        csrfToken: string;
        isOwnerUnlocked: boolean;
      }>('/api/owner/setup', {
        method: 'POST',
        body: JSON.stringify({
          securityCode: setupCode,
          username: setupUsername,
          displayName: setupDisplayName || setupUsername,
          password: setupPassword,
          discordUsername: setupDiscord,
          avatarUrl: setupAvatar,
        }),
      });
      setAuthState(res.user, res.csrfToken, res.isOwnerUnlocked);
      setNeedsSetup(false);
      setSetupCode('');
      setSetupPassword('');
      await refreshSite();
      notify(`Primary Owner account created for ${res.user.displayName}.`, 'success');
    } catch (err) {
      setSetupError(err instanceof ApiError ? err.message : 'Setup failed.');
    } finally {
      setSetupBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    setUnlockBusy(true);
    try {
      await apiFetch('/api/owner/unlock', {
        method: 'POST',
        body: JSON.stringify({ securityCode: unlockCode }),
      });
      setUnlockCode('');
      await refreshAuth();
      notify('Owner Panel unlocked.', 'success');
    } catch (err) {
      setUnlockError(err instanceof ApiError ? err.message : 'Invalid security code.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleLock = async () => {
    try {
      await apiFetch('/api/owner/lock', { method: 'POST' });
      await refreshAuth();
      notify('Owner Panel locked.', 'info');
    } catch {
      notify('Could not lock panel.', 'error');
    }
  };

  if (statusLoading) {
    return (
      <div className="max-w-md mx-auto px-5 py-24 text-center text-sm text-[#847798]">
        Loading Owner Panel…
      </div>
    );
  }

  // Case 1: First-run Alan Primary Owner Setup
  if (needsSetup) {
    return (
      <div className="max-w-xl mx-auto px-5 py-12 lg:py-16 animate-fade-in">
        <div className="rounded-xl bg-[#110d18] border border-[#2f2441] p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-lg bg-[#A855F7]/15 border border-[#A855F7]/30 flex items-center justify-center">
              <Crown className="w-5 h-5 text-[#F472B6]" />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
              Primary Owner Setup
            </h1>
            <p className="text-sm text-[#847798] leading-relaxed">
              Welcome, Alan. Enter the Owner security code and configure your Primary Owner account. Once created, you can add or approve Malt and manually assign the Owner role.
            </p>
          </div>

          {setupError && (
            <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">
              {setupError}
            </div>
          )}

          <form onSubmit={handleInitialSetup} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                Owner Panel security code *
              </label>
              <input
                type="password"
                required
                value={setupCode}
                onChange={(e) => setSetupCode(e.target.value)}
                placeholder="Enter security code"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#F472B6] focus:outline-none text-sm font-mono-tabular text-[#F3EEF9]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Username *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  value={setupUsername}
                  onChange={(e) => setSetupUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Display name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={setupDisplayName}
                  onChange={(e) => setSetupDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Discord username (optional)
                </label>
                <input
                  type="text"
                  value={setupDiscord}
                  onChange={(e) => setSetupDiscord(e.target.value)}
                  placeholder="e.g. alan_owner"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                />
              </div>
            </div>

            <AvatarPicker
              value={setupAvatar}
              onChange={setSetupAvatar}
              nameForFallback={setupDisplayName || 'Alan'}
              label="Primary Owner portrait"
            />

            <button
              type="submit"
              disabled={setupBusy}
              className="w-full py-3 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {setupBusy ? 'Creating Primary Owner…' : 'Create Primary Owner Account'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Case 2: Not logged in
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-5 py-24 text-center space-y-5 animate-fade-in">
        <div className="w-12 h-12 mx-auto rounded-xl bg-[#181222] border border-[#2f2441] flex items-center justify-center">
          <Lock className="w-5 h-5 text-[#F472B6]" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#F3EEF9]">Owner Panel</h1>
        <p className="text-sm text-[#847798]">
          Access requires signing in with an authorized Owner account and verifying the server security code.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => openAuthModal('login')}
            className="px-5 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer"
          >
            Sign In as Owner
          </button>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="px-5 py-2.5 rounded-lg border border-[#392c4e] text-[#b9adc9] text-sm cursor-pointer"
          >
            Back Home
          </button>
        </div>
      </div>
    );
  }

  // Case 3: Logged in, but NOT an Owner
  if (!user.isOwner) {
    return (
      <div className="max-w-md mx-auto px-5 py-24 text-center space-y-4 animate-fade-in">
        <div className="w-12 h-12 mx-auto rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center">
          <Lock className="w-5 h-5 text-rose-400" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#F3EEF9]">Restricted Access</h1>
        <p className="text-sm text-[#847798]">
          Your account (@{user.username}) does not have Owner privileges. Only authorized Owners can unlock the Owner Panel.
        </p>
        <button
          type="button"
          onClick={() => navigate('members')}
          className="px-5 py-2.5 rounded-lg border border-[#392c4e] text-[#F3EEF9] text-sm font-medium cursor-pointer"
        >
          Return to Member Area
        </button>
      </div>
    );
  }

  // Case 4: Logged in as Owner, awaiting security code verification
  if (!isOwnerUnlocked) {
    return (
      <div className="max-w-md mx-auto px-5 py-20 animate-fade-in">
        <form
          onSubmit={handleUnlock}
          className="rounded-xl bg-[#110d18] border border-[#2f2441] p-7 space-y-5"
        >
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[#A855F7]/15 border border-[#A855F7]/30 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-[#F472B6]" />
            </div>
            <h1 className="font-display text-2xl font-bold text-[#F3EEF9]">Verify Owner Access</h1>
            <p className="text-sm text-[#847798]">
              Signed in as <span className="text-[#F3EEF9] font-medium">{user.displayName}</span>. Enter the Owner Panel security code to continue.
            </p>
          </div>

          {unlockError && (
            <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300 text-center">
              {unlockError}
            </div>
          )}

          <input
            type="password"
            required
            autoFocus
            value={unlockCode}
            onChange={(e) => setUnlockCode(e.target.value)}
            placeholder="Security code"
            className="w-full px-4 py-3 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#F472B6] focus:outline-none text-center text-lg font-mono-tabular tracking-widest text-[#F3EEF9]"
          />

          <button
            type="submit"
            disabled={unlockBusy}
            className="w-full py-3 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {unlockBusy ? 'Verifying…' : 'Unlock Owner Panel'}
          </button>
        </form>
      </div>
    );
  }

  // Case 5: Unlocked Full 12-Section Owner Control Room
  const navItems: { id: OwnerTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'applications', label: 'Applications', icon: Inbox },
    { id: 'accounts', label: 'Accounts', icon: Users },
    { id: 'roles', label: 'Role Management', icon: Award },
    { id: 'owners', label: 'Owner Management', icon: Crown },
    { id: 'members', label: 'Member Management', icon: UserCheck },
    { id: 'editor', label: 'Website Editor', icon: FileEdit },
    { id: 'channels', label: 'Channels', icon: MessageSquarePlus },
    { id: 'discord', label: 'Discord Info', icon: Hash },
    { id: 'statistics', label: 'Statistics', icon: BarChart3 },
    { id: 'security', label: 'Security', icon: ShieldCheck },
    { id: 'logs', label: 'Activity Logs', icon: Activity },
    { id: 'settings', label: 'Website Settings', icon: Settings },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        <aside className="lg:w-64 shrink-0 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-[#261e34]">
            <Avatar src={user.avatarUrl} name={user.displayName} size="md" />
            <div className="min-w-0">
              <p className="font-display font-semibold text-[#F3EEF9] truncate">
                {user.displayName}
              </p>
              <p className="text-xs text-[#F472B6]">
                {user.isPrimaryOwner ? 'Primary Owner' : 'Owner'} · Unlocked
              </p>
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#181222] text-[#F3EEF9] border border-[#392c4e]'
                      : 'text-[#847798] hover:text-[#F3EEF9] hover:bg-[#110d18] border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:flex flex-col gap-1.5 pt-4 border-t border-[#261e34]">
            <button
              type="button"
              onClick={handleLock}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#b9adc9] hover:text-[#F472B6] hover:bg-[#181222] cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>Lock Owner Panel</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('members')}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#847798] hover:text-[#F3EEF9] hover:bg-[#181222] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Exit to Member Area</span>
            </button>
          </div>
        </aside>

        <main className="flex-1 min-w-0 animate-fade-in">
          <div className="mb-6 flex items-center justify-between gap-4 pb-3 border-b border-[#261e34]">
            <p className="text-xs text-[#847798]">
              Owner Panel /{' '}
              <span className="text-[#F3EEF9]">
                {navItems.find((n) => n.id === tab)?.label}
              </span>
            </p>
            <button
              type="button"
              onClick={handleLock}
              className="lg:hidden inline-flex items-center gap-1.5 text-xs text-[#F472B6] cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock</span>
            </button>
          </div>

          {tab === 'dashboard' && <OwnerDashboardSection onJump={setTab} />}
          {tab === 'applications' && <OwnerApplicationsSection />}
          {tab === 'accounts' && <OwnerAccountsSection />}
          {tab === 'roles' && <OwnerRolesSection />}
          {tab === 'owners' && <OwnerManagementSection />}
          {tab === 'members' && <OwnerAccountsSection membersView />}
          {tab === 'editor' && <OwnerEditorSection />}
          {tab === 'channels' && <OwnerChannelsSection />}
          {tab === 'discord' && <OwnerDiscordSection />}
          {tab === 'statistics' && <OwnerStatisticsSection />}
          {tab === 'security' && <OwnerSecuritySection />}
          {tab === 'logs' && <OwnerAuditLogsSection />}
          {tab === 'settings' && <OwnerSettingsSection />}
        </main>
      </div>
    </div>
  );
}
