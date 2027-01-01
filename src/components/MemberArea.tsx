import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Palette,
  Search,
  Settings,
  ShieldPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, ApiError } from '../lib/api';
import { formatDateTime, formatShortDate } from '../lib/constants';
import type { ActivityFeedItem, AnnouncementItem, RoleSummary, UserProfile } from '../types';
import { Avatar } from './Avatar';
import { AvatarPicker } from './AvatarPicker';
import { CommunityHub } from './CommunityHub';
import { FanArtGallery } from './FanArtGallery';
import { PWAInstallButton } from './PWAInstallButton';
import { RoleApplyPanel } from './RoleApplyPanel';
import { RoleTag } from './RoleTag';

type MemberTab = 'community' | 'fan-art' | 'dashboard' | 'mod-apply' | 'directory' | 'announcements' | 'activity' | 'roles' | 'settings';

interface DirectoryMember {
  id: number;
  username: string;
  displayName: string;
  discordUsername: string;
  avatarUrl: string;
  bio: string;
  status: 'ACTIVE' | 'SUSPENDED';
  isPrimaryOwner: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  roles: RoleSummary[];
}

interface SessionItem {
  id: number;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export function MemberArea() {
  const { user, openAuthModal, refreshAuth, logout, navigate, notify } = useApp();
  const [tab, setTab] = useState<MemberTab>('community');

  const [members, setMembers] = useState<DirectoryMember[]>([]);
  const [discordVisible, setDiscordVisible] = useState(true);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [feed, setFeed] = useState<ActivityFeedItem[]>([]);
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [selectedProfile, setSelectedProfile] = useState<DirectoryMember | null>(null);

  // Settings form state
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [discordUsername, setDiscordUsername] = useState(user?.discordUsername || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setDiscordUsername(user.discordUsername);
      setBio(user.bio);
      setAvatarUrl(user.avatarUrl);
    }
  }, [user]);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [mRes, aRes, fRes, rRes, sRes] = await Promise.all([
        apiFetch<{ members: DirectoryMember[]; discordVisible: boolean }>('/api/members'),
        apiFetch<{ announcements: AnnouncementItem[] }>('/api/announcements'),
        apiFetch<{ feed: ActivityFeedItem[] }>('/api/activity'),
        apiFetch<{ roles: RoleSummary[] }>('/api/roles'),
        apiFetch<{ sessions: SessionItem[] }>('/api/auth/sessions'),
      ]);
      setMembers(mRes.members);
      setDiscordVisible(mRes.discordVisible);
      setAnnouncements(aRes.announcements);
      setFeed(fRes.feed);
      setRoles(rRes.roles);
      setSessions(sRes.sessions);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not load Member Area.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-5 py-24 text-center space-y-5">
        <div className="w-12 h-12 mx-auto rounded-xl bg-[#181222] border border-[#2f2441] flex items-center justify-center">
          <Lock className="w-5 h-5 text-[#F472B6]" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#F3EEF9]">Member Area</h1>
        <p className="text-sm text-[#847798]">
          Approved members can sign in to view the directory, community announcements, role badges, and profile settings.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => openAuthModal('login')}
            className="px-5 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="px-5 py-2.5 rounded-lg border border-[#392c4e] text-[#b9adc9] hover:text-[#F3EEF9] text-sm font-medium transition-colors cursor-pointer"
          >
            Back Home
          </button>
        </div>
      </div>
    );
  }

  const filteredMembers = members.filter((m) => {
    if (roleFilter !== 'all' && !m.roles.some((r) => r.slug === roleFilter)) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.username.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        (discordVisible && m.discordUsername.toLowerCase().includes(q)) ||
        m.roles.some((r) => r.name.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, discordUsername, bio, avatarUrl }),
      });
      await refreshAuth();
      await loadData();
      notify('Profile updated.', 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPass(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      notify(res.message, 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not change password.', 'error');
    } finally {
      setSavingPass(false);
    }
  };

  const handleRevokeSession = async (id: number) => {
    try {
      await apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
      notify('Session revoked.', 'success');
      const current = sessions.find((s) => s.id === id);
      if (current?.isCurrent) {
        await refreshAuth();
        navigate('home');
      } else {
        loadData();
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to revoke session.', 'error');
    }
  };

  const navItems: { id: MemberTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'community', label: 'Community & Chat', icon: MessageSquare },
    { id: 'fan-art', label: 'Fan Art', icon: Palette },
    { id: 'mod-apply', label: 'Mod Apply', icon: ShieldPlus },
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'directory', label: 'Directory', icon: Users },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'activity', label: 'Activity Feed', icon: Activity },
    { id: 'roles', label: 'Role Badges', icon: Award },
    { id: 'settings', label: 'Account Settings', icon: Settings },
  ];

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 lg:py-10">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Sidebar Navigation */}
        <aside className="lg:w-60 shrink-0 space-y-6">
          <div className="flex items-center gap-3.5 pb-5 border-b border-[#261e34]">
            <Avatar src={user.avatarUrl} name={user.displayName} size="md" />
            <div className="min-w-0">
              <p className="font-display font-semibold text-[#F3EEF9] truncate">{user.displayName}</p>
              <p className="text-xs text-[#847798] truncate">@{user.username}</p>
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
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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

          <div className="hidden lg:flex flex-col gap-2 pt-4 border-t border-[#261e34]">
            <PWAInstallButton variant="sidebar" />
            {user.isOwner && (
              <button
                type="button"
                onClick={() => navigate('owner')}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-[#F472B6] hover:bg-[#181222] transition-colors cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Owner Panel</span>
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-[#847798] hover:text-rose-300 hover:bg-[#181222] transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 animate-fade-in">
          {loading ? (
            <div className="space-y-4 py-4">
              <div className="h-8 w-56 rounded bg-[#181222]" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="h-24 rounded-xl bg-[#110d18] border border-[#261e34]" />
                <div className="h-24 rounded-xl bg-[#110d18] border border-[#261e34]" />
                <div className="h-24 rounded-xl bg-[#110d18] border border-[#261e34]" />
              </div>
              <div className="h-56 rounded-xl bg-[#110d18] border border-[#261e34]" />
            </div>
          ) : tab === 'community' ? (
            <CommunityHub members={members} onOpenFanArt={() => setTab('fan-art')} />
          ) : tab === 'fan-art' ? (
            <FanArtGallery />
          ) : tab === 'mod-apply' ? (
            <RoleApplyPanel roles={roles} />
          ) : tab === 'dashboard' ? (
            <div className="space-y-8">
              <div>
                <p className="text-xs text-[#847798]">Member Area / Dashboard</p>
                <h1 className="mt-1 font-display text-3xl font-bold text-[#F3EEF9]">
                  Welcome back, {user.displayName}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {user.roles.map((r) => (
                    <RoleTag key={r.id} name={r.name} color={r.color} />
                  ))}
                  <span className="text-xs text-[#847798] font-mono-tabular">
                    Joined {formatShortDate(user.createdAt)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-5 rounded-xl bg-[#110d18] border border-[#261e34]">
                  <p className="text-xs text-[#847798]">Active Members</p>
                  <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#F3EEF9]">
                    {members.length}
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-[#110d18] border border-[#261e34]">
                  <p className="text-xs text-[#847798]">Announcements</p>
                  <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#C084FC]">
                    {announcements.length}
                  </p>
                </div>
                <div className="p-5 rounded-xl bg-[#110d18] border border-[#261e34]">
                  <p className="text-xs text-[#847798]">Account Status</p>
                  <p className="mt-1 text-lg font-semibold text-[#F472B6] pt-0.5">
                    {user.status === 'ACTIVE' ? 'Active Member' : 'Suspended'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
                <div className="xl:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
                      Recent Announcements
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('announcements')}
                      className="text-xs text-[#C084FC] hover:text-[#F472B6] cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
                    {announcements.slice(0, 3).map((ann) => (
                      <article key={ann.id} className="py-4">
                        <div className="text-xs text-[#847798] flex items-center gap-2">
                          <span className="text-[#C084FC]">{ann.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{formatShortDate(ann.created_at)}</span>
                          {ann.is_pinned === 1 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#F472B6]">Pinned</span>
                            </>
                          )}
                        </div>
                        <h3 className="mt-1 font-display font-semibold text-[#F3EEF9]">{ann.title}</h3>
                        <p className="mt-1 text-sm text-[#b9adc9] line-clamp-2">{ann.body}</p>
                      </article>
                    ))}
                  </div>
                </div>

                <div className="xl:col-span-5 space-y-4">
                  <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
                    Community Activity
                  </h2>
                  <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
                    {feed.slice(0, 5).map((item) => (
                      <div key={item.id} className="py-3.5 flex items-start gap-3">
                        {item.avatarUrl ? (
                          <Avatar src={item.avatarUrl} name={item.title} size="xs" />
                        ) : (
                          <div className="w-7 h-7 rounded-md bg-[#181222] border border-[#2f2441] flex items-center justify-center shrink-0">
                            <Megaphone className="w-3.5 h-3.5 text-[#F472B6]" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm text-[#F3EEF9] truncate">{item.title}</p>
                          <p className="text-xs text-[#847798] font-mono-tabular">
                            {item.subtitle} · {formatShortDate(item.createdAt)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : tab === 'directory' ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs text-[#847798]">Member Area / Directory</p>
                <h1 className="mt-1 font-display text-2xl font-bold text-[#F3EEF9]">
                  Member Directory
                </h1>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#847798] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by username, role, or Discord…"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#110d18] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="px-3.5 py-2.5 rounded-lg bg-[#110d18] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                >
                  <option value="all">All Roles</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              {filteredMembers.length === 0 ? (
                <div className="py-12 text-center border border-[#261e34] rounded-xl bg-[#110d18]">
                  <p className="text-sm text-[#847798]">No members match your current filter.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedProfile(m)}
                      className="text-left p-5 rounded-xl bg-[#110d18] hover:bg-[#181222] border border-[#261e34] hover:border-[#392c4e] transition-colors cursor-pointer space-y-3"
                    >
                      <div className="flex items-center gap-3.5">
                        <Avatar src={m.avatarUrl} name={m.displayName} size="md" />
                        <div className="min-w-0">
                          <p className="font-display font-semibold text-[#F3EEF9] truncate">
                            {m.displayName}
                          </p>
                          <p className="text-xs text-[#847798] truncate">
                            @{m.username}
                            {discordVisible && m.discordUsername ? ` · ${m.discordUsername}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        {m.roles.map((r) => (
                          <RoleTag key={r.id} name={r.name} color={r.color} />
                        ))}
                      </div>
                      {m.bio && (
                        <p className="text-xs text-[#b9adc9] line-clamp-2 leading-relaxed">{m.bio}</p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'announcements' ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs text-[#847798]">Member Area / News</p>
                <h1 className="mt-1 font-display text-2xl font-bold text-[#F3EEF9]">
                  Announcements &amp; Community News
                </h1>
              </div>

              <div className="space-y-5">
                {announcements.length === 0 ? (
                  <p className="text-sm text-[#847798] py-8">No announcements yet.</p>
                ) : (
                  announcements.map((ann) => (
                    <article
                      key={ann.id}
                      className="rounded-xl overflow-hidden bg-[#110d18] border border-[#261e34]"
                    >
                      {ann.image_url && (
                        <img
                          src={ann.image_url}
                          alt={ann.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-48 object-cover border-b border-[#261e34]"
                        />
                      )}
                      <div className="p-6 space-y-2">
                        <div className="flex items-center gap-2 text-xs text-[#847798]">
                          <span className="text-[#C084FC]">{ann.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>By {ann.author_name}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{formatShortDate(ann.created_at)}</span>
                          {ann.is_pinned === 1 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#F472B6]">Pinned</span>
                            </>
                          )}
                        </div>
                        <h2 className="font-display text-xl font-bold text-[#F3EEF9]">
                          {ann.title}
                        </h2>
                        <p className="text-sm text-[#b9adc9] leading-relaxed whitespace-pre-line">
                          {ann.body}
                        </p>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </div>
          ) : tab === 'activity' ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs text-[#847798]">Member Area / Feed</p>
                <h1 className="mt-1 font-display text-2xl font-bold text-[#F3EEF9]">
                  Community Activity Feed
                </h1>
              </div>

              <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
                {feed.length === 0 ? (
                  <p className="text-sm text-[#847798] py-8">No recent activity yet.</p>
                ) : (
                  feed.map((item) => (
                    <div key={item.id} className="py-4 flex items-center gap-4">
                      {item.avatarUrl ? (
                        <Avatar src={item.avatarUrl} name={item.title} size="sm" />
                      ) : (
                        <div className="w-9 h-9 rounded-md bg-[#181222] border border-[#2f2441] flex items-center justify-center shrink-0">
                          <Megaphone className="w-4 h-4 text-[#F472B6]" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#F3EEF9]">{item.title}</p>
                        <p className="text-xs text-[#847798]">{item.subtitle}</p>
                      </div>
                      <span className="text-xs font-mono-tabular text-[#847798] shrink-0">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : tab === 'roles' ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs text-[#847798]">Member Area / Ranks</p>
                <h1 className="mt-1 font-display text-2xl font-bold text-[#F3EEF9]">
                  Community Role Badges
                </h1>
                <p className="mt-1.5 text-sm text-[#847798]">
                  Community roles are assigned exclusively by authorized Owners. Members cannot assign roles to themselves.
                </p>
              </div>

              <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
                {roles.map((r) => (
                  <div key={r.id} className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <RoleTag name={r.name} color={r.color} className="text-sm" />
                      <p className="text-sm text-[#b9adc9]">{r.description || 'Community rank inside Malt\'s Army.'}</p>
                    </div>
                    <span className="text-xs font-mono-tabular text-[#847798] whitespace-nowrap">
                      {r.member_count ?? r.memberCount ?? 0} member{(r.member_count ?? r.memberCount ?? 0) === 1 ? '' : 's'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              <div>
                <p className="text-xs text-[#847798]">Member Area / Settings</p>
                <h1 className="mt-1 font-display text-2xl font-bold text-[#F3EEF9]">
                  Account Settings
                </h1>
              </div>

              <form
                onSubmit={handleSaveProfile}
                className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-5"
              >
                <div className="flex items-center justify-between pb-4 border-b border-[#261e34]">
                  <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Profile Details</h2>
                  <div className="flex flex-wrap gap-2.5">
                    {user.roles.map((r) => (
                      <RoleTag key={r.id} name={r.name} color={r.color} />
                    ))}
                  </div>
                </div>

                <AvatarPicker
                  value={avatarUrl}
                  onChange={setAvatarUrl}
                  nameForFallback={displayName || user.username}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                      Display name
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                      Discord username
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={discordUsername}
                      onChange={(e) => setDiscordUsername(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                    Profile description
                  </label>
                  <textarea
                    rows={3}
                    maxLength={800}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] resize-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-5 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {savingProfile ? 'Saving…' : 'Save Profile'}
                  </button>
                </div>
              </form>

              <form
                onSubmit={handleChangePassword}
                className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4"
              >
                <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Change Password</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (8+ characters)"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingPass}
                    className="px-5 py-2.5 rounded-lg border border-[#392c4e] hover:border-[#A855F7] text-[#F3EEF9] text-sm font-medium transition-colors cursor-pointer"
                  >
                    {savingPass ? 'Updating…' : 'Update Password'}
                  </button>
                </div>
              </form>

              <div className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4">
                <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Active Sessions</h2>
                <div className="divide-y divide-[#261e34]">
                  {sessions.map((s) => (
                    <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="text-[#F3EEF9] truncate">
                          {s.isCurrent ? 'Current session' : 'Active device'} ·{' '}
                          <span className="font-mono-tabular text-[#847798]">{s.ipAddress}</span>
                        </p>
                        <p className="text-xs text-[#847798] truncate">
                          Last active {formatDateTime(s.lastSeenAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.id)}
                        className="text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
                      >
                        {s.isCurrent ? 'Sign out' : 'Revoke'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Member Public Profile Modal */}
      {selectedProfile && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#110d18] border border-[#2f2441] p-6 space-y-5 animate-fade-in">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <Avatar src={selectedProfile.avatarUrl} name={selectedProfile.displayName} size="xl" />
                <div>
                  <h2 className="font-display text-2xl font-bold text-[#F3EEF9]">
                    {selectedProfile.displayName}
                  </h2>
                  <p className="text-sm text-[#847798]">@{selectedProfile.username}</p>
                  <div className="mt-2 flex flex-wrap gap-2.5">
                    {selectedProfile.roles.map((r) => (
                      <RoleTag key={r.id} name={r.name} color={r.color} />
                    ))}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                aria-label="Close profile"
                className="p-1.5 rounded-lg text-[#847798] hover:text-[#F3EEF9] hover:bg-[#181222] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 pt-4 border-t border-[#261e34] text-sm">
              <div>
                <p className="text-xs text-[#847798]">About</p>
                <p className="mt-1 text-[#b9adc9] leading-relaxed">
                  {selectedProfile.bio || 'No profile description yet.'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#261e34]">
                <div>
                  <p className="text-xs text-[#847798]">Discord username</p>
                  <p className="mt-0.5 text-[#F3EEF9] font-mono-tabular">
                    {selectedProfile.discordUsername || 'Hidden'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#847798]">Registered</p>
                  <p className="mt-0.5 text-[#F3EEF9] font-mono-tabular">
                    {formatShortDate(selectedProfile.createdAt)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#847798]">Status</p>
                  <p className="mt-0.5 text-[#F472B6]">{selectedProfile.status}</p>
                </div>
                <div>
                  <p className="text-xs text-[#847798]">Standing</p>
                  <p className="mt-0.5 text-[#F3EEF9]">
                    {selectedProfile.isPrimaryOwner ? 'Primary Owner' : 'Member'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
