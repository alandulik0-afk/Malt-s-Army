import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  KeyRound,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, ApiError } from '../../lib/api';
import { formatDateTime, formatShortDate, SITE_ASSETS } from '../../lib/constants';
import type {
  ApplicationRecord,
  OwnerTab,
  PermissionDef,
  RoleRequestRecord,
  RoleSummary,
} from '../../types';
import { Avatar } from '../Avatar';
import { AvatarPicker } from '../AvatarPicker';
import { RoleTag } from '../RoleTag';

export interface OwnerAccount {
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
  permissions: string[];
  isOwner: boolean;
}

export interface FullRole extends RoleSummary {
  memberCount: number;
  permissions: string[];
}

export function OwnerDashboardSection({
  onJump,
}: {
  onJump: (tab: OwnerTab) => void;
}) {
  const { notify } = useApp();
  const [data, setData] = useState<{
    metrics: {
      totalMembers: number;
      activeMembers: number;
      pendingApps: number;
      approvedApps: number;
      rejectedApps: number;
      pendingResets: number;
    };
    recentAccounts: {
      id: number;
      username: string;
      display_name: string;
      discord_username: string;
      avatar_url: string;
      status: string;
      is_primary_owner: number;
      created_at: string;
      roles: RoleSummary[];
    }[];
    recentLogs: {
      id: number;
      actor_username: string;
      action: string;
      details: string;
      created_at: string;
    }[];
    recentApps: {
      id: number;
      reference_code: string;
      username: string;
      discord_username: string;
      avatar_url: string;
      created_at: string;
    }[];
  } | null>(null);

  useEffect(() => {
    apiFetch<typeof data>('/api/owner/dashboard')
      .then(setData)
      .catch((err) => notify(err instanceof ApiError ? err.message : 'Failed to load dashboard.', 'error'));
  }, [notify]);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-[#110d18] border border-[#261e34]" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-[#110d18] border border-[#261e34]" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
          Command Overview
        </h1>
        <p className="mt-1 text-sm text-[#847798]">
          Live overview of memberships, pending reviews, and administrative activity.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-[#110d18] border border-[#261e34]">
          <p className="text-xs text-[#847798]">Total Accounts</p>
          <p className="mt-1 font-mono-tabular text-3xl font-semibold text-[#F3EEF9]">
            {data.metrics.totalMembers}
          </p>
          <p className="mt-1 text-xs text-[#847798]">{data.metrics.activeMembers} active</p>
        </div>
        <button
          type="button"
          onClick={() => onJump('applications')}
          className="text-left p-5 rounded-xl bg-[#110d18] hover:bg-[#181222] border border-[#261e34] hover:border-[#F472B6]/50 transition-colors cursor-pointer"
        >
          <p className="text-xs text-[#847798]">Pending Applications</p>
          <p className="mt-1 font-mono-tabular text-3xl font-semibold text-[#F472B6]">
            {data.metrics.pendingApps}
          </p>
          <p className="mt-1 text-xs text-[#F472B6]">Review queue</p>
        </button>
        <div className="p-5 rounded-xl bg-[#110d18] border border-[#261e34]">
          <p className="text-xs text-[#847798]">Approved Applications</p>
          <p className="mt-1 font-mono-tabular text-3xl font-semibold text-[#C084FC]">
            {data.metrics.approvedApps}
          </p>
          <p className="mt-1 text-xs text-[#847798]">All time</p>
        </div>
        <div className="p-5 rounded-xl bg-[#110d18] border border-[#261e34]">
          <p className="text-xs text-[#847798]">Rejected Applications</p>
          <p className="mt-1 font-mono-tabular text-3xl font-semibold text-[#b9adc9]">
            {data.metrics.rejectedApps}
          </p>
          <p className="mt-1 text-xs text-[#847798]">
            {data.metrics.pendingResets > 0
              ? `${data.metrics.pendingResets} reset request(s)`
              : 'No pending resets'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        <div className="xl:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
              Recently Registered Accounts
            </h2>
            <button
              type="button"
              onClick={() => onJump('accounts')}
              className="text-xs text-[#C084FC] hover:text-[#F472B6] cursor-pointer"
            >
              Manage accounts
            </button>
          </div>
          <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
            {data.recentAccounts.map((acc) => (
              <div key={acc.id} className="py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={acc.avatar_url} name={acc.display_name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F3EEF9] truncate">{acc.display_name}</p>
                    <p className="text-xs text-[#847798] truncate">
                      @{acc.username}
                      {acc.discord_username ? ` · ${acc.discord_username}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {acc.roles.slice(0, 1).map((r) => (
                    <RoleTag key={r.id} name={r.name} color={r.color} />
                  ))}
                  <span className="text-xs font-mono-tabular text-[#847798]">
                    {formatShortDate(acc.created_at)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
              Recent Administrative Activity
            </h2>
            <button
              type="button"
              onClick={() => onJump('logs')}
              className="text-xs text-[#C084FC] hover:text-[#F472B6] cursor-pointer"
            >
              Full audit log
            </button>
          </div>
          <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
            {data.recentLogs.map((log) => (
              <div key={log.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm text-[#F3EEF9] leading-snug">{log.details}</p>
                  <p className="text-xs text-[#847798] mt-0.5">
                    {log.actor_username} · {log.action.replace(/_/g, ' ')}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular text-[#847798] shrink-0">
                  {formatDateTime(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {data.recentApps.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
              Waiting for Review
            </h2>
            <button
              type="button"
              onClick={() => onJump('applications')}
              className="text-xs text-[#F472B6] hover:underline cursor-pointer"
            >
              Open queue
            </button>
          </div>
          <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
            {data.recentApps.map((app) => (
              <div key={app.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={app.avatar_url} name={app.username} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F3EEF9] truncate">{app.username}</p>
                    <p className="text-xs text-[#847798]">
                      Discord: {app.discord_username} · {app.reference_code}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono-tabular text-[#847798]">
                  {formatDateTime(app.created_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function OwnerApplicationsSection() {
  const { notify, refreshSite } = useApp();
  const [sectionMode, setSectionMode] = useState<'roles' | 'join'>('roles');
  const [filter, setFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [roleRequests, setRoleRequests] = useState<RoleRequestRecord[]>([]);
  const [roles, setRoles] = useState<FullRole[]>([]);
  const [selected, setSelected] = useState<ApplicationRecord | null>(null);
  const [assignRoleIds, setAssignRoleIds] = useState<number[]>([]);
  const [reviewNote, setReviewNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [appRes, rrRes, roleRes] = await Promise.all([
        apiFetch<{ applications: ApplicationRecord[] }>(`/api/owner/applications?status=${filter}`),
        apiFetch<{ requests: RoleRequestRecord[] }>(`/api/owner/role-requests?status=${filter}`),
        apiFetch<{ roles: FullRole[] }>('/api/owner/roles'),
      ]);
      setApps(appRes.applications);
      setRoleRequests(rrRes.requests);
      setRoles(roleRes.roles);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to load applications.', 'error');
    }
  }, [filter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRoleRequestDecision = async (id: number, decision: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await apiFetch(`/api/owner/role-requests/${id}/${decision}`, {
        method: 'POST',
        body: JSON.stringify({ reviewNote: '' }),
      });
      notify(
        decision === 'approve'
          ? 'Role request approved and role(s) assigned.'
          : 'Role request rejected.',
        'success'
      );
      await load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Action failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openReview = (app: ApplicationRecord) => {
    setSelected(app);
    setReviewNote(app.review_note || '');
    const defaultMember = roles.find((r) => r.slug === 'member');
    setAssignRoleIds(defaultMember ? [defaultMember.id] : []);
  };

  const toggleRole = (id: number) => {
    setAssignRoleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDecision = async (decision: 'approve' | 'reject') => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/owner/applications/${selected.id}/${decision}`,
        {
          method: 'POST',
          body: JSON.stringify({
            roleIds: decision === 'approve' ? assignRoleIds : undefined,
            reviewNote,
          }),
        }
      );
      notify(res.message, 'success');
      setSelected(null);
      await load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Action failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
            {sectionMode === 'roles' ? 'Mod & Role Requests' : 'Legacy Applications'}
          </h1>
          <p className="mt-1 text-sm text-[#847798]">
            {sectionMode === 'roles'
              ? 'Approve or reject member requests for Moderator and custom roles added by Malt.'
              : 'Review earlier join applications submitted before direct account creation.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#110d18] border border-[#261e34]">
            <button
              type="button"
              onClick={() => setSectionMode('roles')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                sectionMode === 'roles' ? 'bg-[#A855F7] text-white' : 'text-[#847798] hover:text-[#F3EEF9]'
              }`}
            >
              Mod / Role Requests
            </button>
            <button
              type="button"
              onClick={() => setSectionMode('join')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                sectionMode === 'join' ? 'bg-[#21192f] text-[#F3EEF9]' : 'text-[#847798] hover:text-[#F3EEF9]'
              }`}
            >
              Join Queue
            </button>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#110d18] border border-[#261e34]">
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilter(status)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  filter === status
                    ? 'bg-[#21192f] text-[#F3EEF9]'
                    : 'text-[#847798] hover:text-[#F3EEF9]'
                }`}
              >
                {status === 'ALL' ? 'All' : status[0] + status.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {sectionMode === 'roles' ? (
        roleRequests.length === 0 ? (
          <div className="py-16 text-center rounded-xl bg-[#110d18] border border-[#261e34]">
            <p className="text-sm text-[#847798]">
              No {filter === 'ALL' ? '' : filter.toLowerCase()} mod or role requests yet.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
            {roleRequests.map((req) => (
              <div key={req.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <Avatar src={req.avatarUrl || ''} name={req.displayName || req.username || 'Member'} size="md" />
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#847798]">
                      <span className="font-semibold text-[#F3EEF9]">{req.displayName || req.username}</span>
                      <span>@{req.username}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">Discord: {req.discordUsername}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          req.status === 'PENDING'
                            ? 'text-[#F472B6]'
                            : req.status === 'APPROVED'
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                        }
                      >
                        {req.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {req.requestedRoles.map((r) => (
                        <RoleTag key={r.id} name={r.name} color={r.color} />
                      ))}
                    </div>
                    <p className="text-sm text-[#b9adc9]">{req.reason}</p>
                    <p className="text-[11px] font-mono-tabular text-[#847798]">
                      Submitted {formatDateTime(req.createdAt)}
                      {req.reviewerName ? ` · Reviewed by ${req.reviewerName}` : ''}
                    </p>
                  </div>
                </div>
                {req.status === 'PENDING' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRoleRequestDecision(req.id, 'approve')}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRoleRequestDecision(req.id, 'reject')}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : (
        <>

      {apps.length === 0 ? (
        <div className="py-16 text-center rounded-xl bg-[#110d18] border border-[#261e34]">
          <p className="text-sm text-[#847798]">No {filter === 'ALL' ? '' : filter.toLowerCase()} applications found.</p>
        </div>
      ) : (
        <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
          {apps.map((app) => (
            <div
              key={app.id}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Avatar src={app.avatar_url} name={app.username} size="md" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-[#847798]">
                    <span className="font-mono-tabular">{app.reference_code}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        app.status === 'PENDING'
                          ? 'text-[#F472B6]'
                          : app.status === 'APPROVED'
                            ? 'text-[#C084FC]'
                            : 'text-rose-400'
                      }
                    >
                      {app.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{formatShortDate(app.created_at)}</span>
                  </div>
                  <p className="font-display font-semibold text-[#F3EEF9] truncate">{app.username}</p>
                  <p className="text-xs text-[#b9adc9]">Discord: {app.discord_username}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openReview(app)}
                className="px-4 py-2 rounded-lg border border-[#392c4e] hover:border-[#A855F7] text-xs font-medium text-[#F3EEF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {app.status === 'PENDING' ? 'Review Application' : 'View Details'}
              </button>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl rounded-xl bg-[#110d18] border border-[#2f2441] my-8 animate-fade-in">
            <div className="px-6 py-5 border-b border-[#261e34] flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <Avatar src={selected.avatar_url} name={selected.username} size="lg" />
                <div>
                  <p className="text-xs font-mono-tabular text-[#847798]">
                    {selected.reference_code} · {selected.status}
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#F3EEF9]">
                    {selected.username}
                  </h2>
                  <p className="text-sm text-[#F472B6]">Discord: {selected.discord_username}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              <div>
                <p className="text-xs text-[#847798]">Short personal introduction</p>
                <p className="mt-1.5 text-sm text-[#F3EEF9] leading-relaxed whitespace-pre-line">
                  {selected.introduction}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#847798]">Why they want to join Malt's Army</p>
                <p className="mt-1.5 text-sm text-[#F3EEF9] leading-relaxed whitespace-pre-line">
                  {selected.reason}
                </p>
              </div>

              {selected.status === 'PENDING' ? (
                <>
                  <div className="pt-4 border-t border-[#261e34]">
                    <p className="text-sm font-medium text-[#F3EEF9] mb-2.5">
                      Assign roles when approving
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {roles.map((r) => {
                        const checked = assignRoleIds.includes(r.id);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => toggleRole(r.id)}
                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                              checked
                                ? 'bg-[#181222] border-[#A855F7] text-[#F3EEF9]'
                                : 'bg-[#09070D] border-[#261e34] text-[#847798] hover:border-[#392c4e]'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-[2px]"
                              style={{ backgroundColor: r.color }}
                            />
                            <span>{r.name}</span>
                            {checked && <Check className="w-3.5 h-3.5 text-[#F472B6]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-[#847798] mb-1.5">
                      Review note (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={reviewNote}
                      onChange={(e) => setReviewNote(e.target.value)}
                      placeholder="Add internal review context…"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] resize-none"
                    />
                  </div>

                  <div className="pt-3 border-t border-[#261e34] flex items-center justify-end gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision('reject')}
                      className="px-4 py-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision('approve')}
                      className="px-5 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Approve &amp; Create Account
                    </button>
                  </div>
                </>
              ) : (
                <div className="pt-4 border-t border-[#261e34] text-xs text-[#847798] space-y-1">
                  <p>
                    Reviewed by {selected.reviewer_name || 'Owner'} on{' '}
                    {formatDateTime(selected.reviewed_at)}
                  </p>
                  {selected.review_note && <p className="text-[#b9adc9]">Note: {selected.review_note}</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}

export function OwnerAccountsSection({ membersView = false }: { membersView?: boolean }) {
  const { notify, user } = useApp();
  const [accounts, setAccounts] = useState<OwnerAccount[]>([]);
  const [roles, setRoles] = useState<FullRole[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<OwnerAccount | null>(null);
  const [resetResult, setResetResult] = useState<{ username: string; code: string } | null>(null);

  // Create form
  const [cUsername, setCUsername] = useState('');
  const [cDisplayName, setCDisplayName] = useState('');
  const [cPassword, setCPassword] = useState('');
  const [cDiscord, setCDiscord] = useState('');
  const [cAvatar, setCAvatar] = useState(SITE_ASSETS.avatarMalt);
  const [cBio, setCBio] = useState('');
  const [cRoleIds, setCRoleIds] = useState<number[]>([]);

  // Edit form
  const [eDisplayName, setEDisplayName] = useState('');
  const [eDiscord, setEDiscord] = useState('');
  const [eBio, setEBio] = useState('');
  const [eAvatar, setEAvatar] = useState('');
  const [eRoleIds, setERoleIds] = useState<number[]>([]);

  const load = useCallback(async () => {
    try {
      const [accRes, roleRes] = await Promise.all([
        apiFetch<{ accounts: OwnerAccount[] }>(
          `/api/owner/accounts?q=${encodeURIComponent(search)}&status=${statusFilter === 'ALL' ? '' : statusFilter}`
        ),
        apiFetch<{ roles: FullRole[] }>('/api/owner/roles'),
      ]);
      setAccounts(accRes.accounts);
      setRoles(roleRes.roles);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to load accounts.', 'error');
    }
  }, [search, statusFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const openEdit = (acc: OwnerAccount) => {
    setEditing(acc);
    setEDisplayName(acc.displayName);
    setEDiscord(acc.discordUsername);
    setEBio(acc.bio);
    setEAvatar(acc.avatarUrl);
    setERoleIds(acc.roles.map((r) => r.id));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/accounts', {
        method: 'POST',
        body: JSON.stringify({
          username: cUsername,
          displayName: cDisplayName || cUsername,
          password: cPassword,
          discordUsername: cDiscord,
          avatarUrl: cAvatar,
          bio: cBio,
          roleIds: cRoleIds,
        }),
      });
      notify(`Created account @${cUsername}.`, 'success');
      setShowCreate(false);
      setCUsername('');
      setCDisplayName('');
      setCPassword('');
      setCDiscord('');
      setCBio('');
      setCRoleIds([]);
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not create account.', 'error');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/api/owner/accounts/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: eDisplayName,
          discordUsername: eDiscord,
          bio: eBio,
          avatarUrl: eAvatar,
        }),
      });
      await apiFetch(`/api/owner/users/${editing.id}/roles`, {
        method: 'PUT',
        body: JSON.stringify({ roleIds: eRoleIds }),
      });
      notify(`Updated @${editing.username}.`, 'success');
      setEditing(null);
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to update account.', 'error');
    }
  };

  const toggleStatus = async (acc: OwnerAccount) => {
    const next = acc.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiFetch(`/api/owner/accounts/${acc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      notify(`@${acc.username} is now ${next.toLowerCase()}.`, 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not change status.', 'error');
    }
  };

  const handleDelete = async (acc: OwnerAccount) => {
    try {
      await apiFetch(`/api/owner/accounts/${acc.id}`, { method: 'DELETE' });
      notify(`Deleted account @${acc.username}.`, 'success');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete account.', 'error');
    }
  };

  const issueResetToken = async (acc: OwnerAccount) => {
    try {
      const res = await apiFetch<{ resetCode: string; username: string }>(
        `/api/owner/accounts/${acc.id}/reset-token`,
        { method: 'POST' }
      );
      setResetResult({ username: res.username, code: res.resetCode });
      notify(`Generated reset code for @${res.username}.`, 'success');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not generate reset code.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
            {membersView ? 'Member Management' : 'Accounts'}
          </h1>
          <p className="mt-1 text-sm text-[#847798]">
            {membersView
              ? 'Search members, edit profiles, assign community roles, and adjust membership status.'
              : 'Create accounts directly (such as Malt), manage credentials, suspend, reactivate, or remove accounts.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const memberRole = roles.find((r) => r.slug === 'member');
            setCRoleIds(memberRole ? [memberRole.id] : []);
            setShowCreate(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Create Account</span>
        </button>
      </div>

      {resetResult && (
        <div className="p-4 rounded-xl bg-[#181222] border border-[#F472B6]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#F472B6]">One-time password reset code for @{resetResult.username}</p>
            <p className="font-mono-tabular text-lg font-semibold text-[#F3EEF9] mt-0.5 select-all">
              {resetResult.code}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setResetResult(null)}
            className="text-xs text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#847798] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search username, display name, or Discord…"
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#110d18] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-lg bg-[#110d18] border border-[#261e34] text-sm text-[#F3EEF9]"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </div>

      <div className="overflow-x-auto border border-[#261e34] rounded-xl bg-[#110d18]">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#261e34] text-xs text-[#847798]">
              <th className="py-3 px-4 font-medium">Account</th>
              <th className="py-3 px-4 font-medium">Discord</th>
              <th className="py-3 px-4 font-medium">Roles</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#261e34]">
            {accounts.map((acc) => (
              <tr key={acc.id} className="hover:bg-[#181222]/60 transition-colors">
                <td className="py-3 px-4">
                  <div className="flex items-center gap-3">
                    <Avatar src={acc.avatarUrl} name={acc.displayName} size="sm" />
                    <div className="min-w-0">
                      <p className="font-medium text-[#F3EEF9] truncate">{acc.displayName}</p>
                      <p className="text-xs text-[#847798] truncate">
                        @{acc.username}
                        {acc.isPrimaryOwner ? ' · Primary Owner' : ''}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="py-3 px-4 font-mono-tabular text-xs text-[#b9adc9]">
                  {acc.discordUsername || '—'}
                </td>
                <td className="py-3 px-4">
                  <div className="flex flex-wrap gap-2">
                    {acc.roles.map((r) => (
                      <RoleTag key={r.id} name={r.name} color={r.color} />
                    ))}
                  </div>
                </td>
                <td className="py-3 px-4">
                  <span
                    className={`text-xs font-medium ${
                      acc.status === 'ACTIVE' ? 'text-[#C084FC]' : 'text-rose-400'
                    }`}
                  >
                    {acc.status}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(acc)}
                      className="text-xs font-medium text-[#C084FC] hover:text-[#F3EEF9] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => issueResetToken(acc)}
                      title="Generate password reset code"
                      className="p-1.5 text-[#847798] hover:text-[#F472B6] cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                    </button>
                    {!acc.isPrimaryOwner && (
                      <button
                        type="button"
                        onClick={() => toggleStatus(acc)}
                        className="text-xs text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
                      >
                        {acc.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                      </button>
                    )}
                    {!acc.isPrimaryOwner && acc.id !== user?.id && (
                      <button
                        type="button"
                        onClick={() => handleDelete(acc)}
                        title="Delete account"
                        className="p-1.5 text-[#847798] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create Account Modal */}
      {showCreate && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-xl rounded-xl bg-[#110d18] border border-[#2f2441] p-6 space-y-4 my-8 animate-fade-in"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#261e34]">
              <h2 className="font-display text-xl font-bold text-[#F3EEF9]">Create Account</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-[#847798] hover:text-[#F3EEF9] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <input
                type="text"
                required
                minLength={3}
                value={cUsername}
                onChange={(e) => setCUsername(e.target.value)}
                placeholder="Username (e.g. Malt)"
                className="px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
              <input
                type="text"
                value={cDisplayName}
                onChange={(e) => setCDisplayName(e.target.value)}
                placeholder="Display name"
                className="px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
              <input
                type="password"
                required
                minLength={8}
                value={cPassword}
                onChange={(e) => setCPassword(e.target.value)}
                placeholder="Password (8+ chars)"
                className="px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
              <input
                type="text"
                value={cDiscord}
                onChange={(e) => setCDiscord(e.target.value)}
                placeholder="Discord username"
                className="px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
            <AvatarPicker value={cAvatar} onChange={setCAvatar} nameForFallback={cUsername || 'MA'} />
            <textarea
              rows={2}
              value={cBio}
              onChange={(e) => setCBio(e.target.value)}
              placeholder="Profile description (optional)"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9] resize-none"
            />
            <div>
              <p className="text-xs text-[#847798] mb-2">Assign initial roles</p>
              <div className="flex flex-wrap gap-2">
                {roles.map((r) => {
                  const active = cRoleIds.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        setCRoleIds((prev) =>
                          prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                        active
                          ? 'bg-[#181222] border-[#A855F7] text-[#F3EEF9]'
                          : 'bg-[#09070D] border-[#261e34] text-[#847798]'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: r.color }} />
                      {r.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="pt-3 border-t border-[#261e34] flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-[#847798] cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer">
                Create Account
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Account Modal */}
      {editing && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-xl rounded-xl bg-[#110d18] border border-[#2f2441] p-6 space-y-4 my-8 animate-fade-in"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#261e34]">
              <h2 className="font-display text-xl font-bold text-[#F3EEF9]">
                Edit @{editing.username}
              </h2>
              <button type="button" onClick={() => setEditing(null)} className="text-[#847798] hover:text-[#F3EEF9] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <input
                type="text"
                required
                value={eDisplayName}
                onChange={(e) => setEDisplayName(e.target.value)}
                placeholder="Display name"
                className="px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
              <input
                type="text"
                value={eDiscord}
                onChange={(e) => setEDiscord(e.target.value)}
                placeholder="Discord username"
                className="px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>
            <AvatarPicker value={eAvatar} onChange={setEAvatar} nameForFallback={eDisplayName || editing.username} />
            <textarea
              rows={2}
              value={eBio}
              onChange={(e) => setEBio(e.target.value)}
              placeholder="Profile description"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9] resize-none"
            />
            <div>
              <p className="text-xs text-[#847798] mb-2">Assigned community roles</p>
              <div className="flex flex-wrap gap-2">
                {roles.map((r) => {
                  const active = eRoleIds.includes(r.id);
                  const locked = editing.isPrimaryOwner && r.slug === 'owner';
                  return (
                    <button
                      key={r.id}
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        setERoleIds((prev) =>
                          prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                        )
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-60 ${
                        active
                          ? 'bg-[#181222] border-[#A855F7] text-[#F3EEF9]'
                          : 'bg-[#09070D] border-[#261e34] text-[#847798]'
                      }`}
                    >
                      <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: r.color }} />
                      {r.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="pt-3 border-t border-[#261e34] flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-[#847798] cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function OwnerRolesSection() {
  const { notify, refreshSite } = useApp();
  const [roles, setRoles] = useState<FullRole[]>([]);
  const [allPerms, setAllPerms] = useState<PermissionDef[]>([]);
  const [editing, setEditing] = useState<FullRole | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState('');
  const [color, setColor] = useState('#E879F9');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState(30);
  const [isPrivileged, setIsPrivileged] = useState(false);
  const [perms, setPerms] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ roles: FullRole[]; allPermissions: PermissionDef[] }>(
        '/api/owner/roles'
      );
      setRoles(res.roles);
      setAllPerms(res.allPermissions);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to load roles.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const startCreate = () => {
    setEditing(null);
    setName('');
    setColor('#E879F9');
    setDescription('');
    setPriority(30);
    setIsPrivileged(false);
    setPerms([]);
    setShowCreate(true);
  };

  const startEdit = (r: FullRole) => {
    setEditing(r);
    setName(r.name);
    setColor(r.color);
    setDescription(r.description);
    setPriority(r.priority);
    setIsPrivileged(Boolean(r.isPrivileged));
    setPerms(r.permissions);
    setShowCreate(true);
  };

  const togglePerm = (key: string) => {
    setPerms((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/owner/roles/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name, color, description, priority, isPrivileged, permissions: perms }),
        });
        notify(`Updated role "${name}".`, 'success');
      } else {
        await apiFetch('/api/owner/roles', {
          method: 'POST',
          body: JSON.stringify({ name, color, description, priority, isPrivileged, permissions: perms }),
        });
        notify(`Created custom role "${name}".`, 'success');
      }
      setShowCreate(false);
      await load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to save role.', 'error');
    }
  };

  const handleDelete = async (r: FullRole) => {
    try {
      await apiFetch(`/api/owner/roles/${r.id}`, { method: 'DELETE' });
      notify(`Deleted role "${r.name}".`, 'success');
      await load();
      refreshSite();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete role.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
            Role Management
          </h1>
          <p className="mt-1 text-sm text-[#847798]">
            Community roles and moderation permissions are configured independently.
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Create Role</span>
        </button>
      </div>

      <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
        {roles.map((r) => (
          <div key={r.id} className="py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-3">
                <RoleTag name={r.name} color={r.color} className="text-sm" />
                <span className="text-xs font-mono-tabular text-[#847798]">
                  Priority {r.priority} · {r.memberCount} member{r.memberCount === 1 ? '' : 's'}
                </span>
                {r.isPrivileged && <span className="text-xs text-[#F472B6]">Privileged</span>}
                {r.isSystem && <span className="text-xs text-[#847798]">System</span>}
              </div>
              <p className="text-sm text-[#b9adc9]">{r.description || 'No description.'}</p>
              <p className="text-xs text-[#847798]">
                Permissions:{' '}
                {r.slug === 'owner'
                  ? 'Full administrative access'
                  : r.permissions.length > 0
                    ? r.permissions.map((p) => p.replace(/_/g, ' ')).join(', ')
                    : 'None (community badge only)'}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => startEdit(r)}
                className="px-3.5 py-1.5 rounded-lg border border-[#392c4e] hover:border-[#A855F7] text-xs font-medium text-[#F3EEF9] cursor-pointer"
              >
                Configure
              </button>
              {!r.isSystem && (
                <button
                  type="button"
                  onClick={() => handleDelete(r)}
                  className="p-2 text-[#847798] hover:text-rose-400 cursor-pointer"
                  title="Delete custom role"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl rounded-xl bg-[#110d18] border border-[#2f2441] p-6 space-y-5 my-8 animate-fade-in"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#261e34]">
              <h2 className="font-display text-xl font-bold text-[#F3EEF9]">
                {editing ? `Edit Role: ${editing.name}` : 'Create Custom Role'}
              </h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-[#847798] hover:text-[#F3EEF9] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#847798] mb-1">Role name</label>
                <input
                  type="text"
                  required
                  disabled={editing?.slug === 'owner'}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9] disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs text-[#847798] mb-1">Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="h-9 w-12 rounded bg-transparent border border-[#261e34] cursor-pointer"
                  />
                  <input
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-xs font-mono-tabular text-[#F3EEF9]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#847798] mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe this role inside Malt's Army"
                className="w-full px-3.5 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <div>
                <label className="block text-xs text-[#847798] mb-1">Display priority (1–99)</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  disabled={editing?.slug === 'owner'}
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                  className="w-28 px-3 py-2 rounded-lg bg-[#09070D] border border-[#261e34] text-sm font-mono-tabular text-[#F3EEF9]"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-[#b9adc9] mt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPrivileged}
                  disabled={editing?.slug === 'owner'}
                  onChange={(e) => setIsPrivileged(e.target.checked)}
                  className="accent-[#F472B6]"
                />
                <span>Mark as privileged role (Owners only)</span>
              </label>
            </div>

            {editing?.slug !== 'owner' && (
              <div className="pt-3 border-t border-[#261e34]">
                <p className="text-sm font-medium text-[#F3EEF9] mb-2">
                  Separate Moderation Permissions
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                  {allPerms.map((p) => (
                    <label
                      key={p.key}
                      className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#09070D] border border-[#261e34] hover:border-[#392c4e] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={perms.includes(p.key)}
                        onChange={() => togglePerm(p.key)}
                        className="mt-1 accent-[#A855F7]"
                      />
                      <div>
                        <p className="text-xs font-medium text-[#F3EEF9]">{p.label}</p>
                        <p className="text-[11px] text-[#847798]">{p.description}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#261e34] flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-[#847798] cursor-pointer">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer">
                {editing ? 'Save Role' : 'Create Role'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function OwnerManagementSection() {
  const { notify, user } = useApp();
  const [owners, setOwners] = useState<
    {
      id: number;
      username: string;
      display_name: string;
      discord_username: string;
      avatar_url: string;
      status: string;
      is_primary_owner: number;
      assigned_at: string;
    }[]
  >([]);
  const [candidates, setCandidates] = useState<OwnerAccount[]>([]);
  const [promoteId, setPromoteId] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<{ id: number; username: string } | null>(null);
  const [revokeCode, setRevokeCode] = useState('');

  const load = useCallback(async () => {
    try {
      const [oRes, aRes] = await Promise.all([
        apiFetch<{ owners: typeof owners }>('/api/owner/owners'),
        apiFetch<{ accounts: OwnerAccount[] }>('/api/owner/accounts?status=ACTIVE'),
      ]);
      setOwners(oRes.owners);
      setCandidates(aRes.accounts.filter((a) => !a.isOwner));
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Failed to load owners.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handlePromote = async () => {
    if (!promoteId) return;
    try {
      const res = await apiFetch<{ message: string }>(`/api/owner/owners/${promoteId}/promote`, {
        method: 'POST',
      });
      notify(res.message, 'success');
      setPromoteId('');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not promote user.', 'error');
    }
  };

  const handleRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/owner/owners/${revokeTarget.id}/revoke`,
        {
          method: 'POST',
          body: JSON.stringify({ securityCode: revokeCode }),
        }
      );
      notify(res.message, 'success');
      setRevokeTarget(null);
      setRevokeCode('');
      load();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Revocation failed.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F3EEF9]">
          Owner Management
        </h1>
        <p className="mt-1 text-sm text-[#847798]">
          Manually promote authorized members (such as Malt) to Owner. Co-Owner revocation requires re-entering the security code.
        </p>
      </div>

      <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
        {owners.map((o) => (
          <div key={o.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Avatar src={o.avatar_url} name={o.display_name} size="md" />
              <div>
                <p className="font-display font-semibold text-[#F3EEF9]">{o.display_name}</p>
                <p className="text-xs text-[#847798]">
                  @{o.username}
                  {o.discord_username ? ` · ${o.discord_username}` : ''} ·{' '}
                  <span className={o.is_primary_owner ? 'text-[#F472B6]' : 'text-[#C084FC]'}>
                    {o.is_primary_owner ? 'Primary Owner' : 'Co-Owner'}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs font-mono-tabular text-[#847798]">
                Assigned {formatShortDate(o.assigned_at)}
              </span>
              {!o.is_primary_owner && o.id !== user?.id && (
                <button
                  type="button"
                  onClick={() => setRevokeTarget({ id: o.id, username: o.username })}
                  className="text-xs font-medium text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  Revoke Owner
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">
          Promote Member to Owner
        </h2>
        <p className="text-xs text-[#847798]">
          Accounts do not receive Owner privileges automatically. Select an active account below to manually grant the Owner role.
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={promoteId}
            onChange={(e) => setPromoteId(e.target.value)}
            className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm text-[#F3EEF9]"
          >
            <option value="">Select an active account…</option>
            {candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName} (@{c.username})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!promoteId}
            onClick={handlePromote}
            className="px-5 py-2.5 rounded-lg bg-[#F472B6] hover:bg-[#EC4899] disabled:opacity-40 text-[#09070D] text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            Assign Owner Role
          </button>
        </div>
      </div>

      {revokeTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleRevoke}
            className="w-full max-w-md rounded-xl bg-[#110d18] border border-rose-500/40 p-6 space-y-4 animate-fade-in"
          >
            <div className="flex items-center gap-2 text-rose-400">
              <ShieldAlert className="w-5 h-5" />
              <h2 className="font-display text-lg font-bold">Protected Revocation</h2>
            </div>
            <p className="text-sm text-[#b9adc9]">
              Re-enter the Owner Panel security code to revoke Owner access from{' '}
              <span className="text-[#F3EEF9] font-medium">@{revokeTarget.username}</span>.
            </p>
            <input
              type="password"
              required
              value={revokeCode}
              onChange={(e) => setRevokeCode(e.target.value)}
              placeholder="Owner security code"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] text-sm font-mono-tabular text-[#F3EEF9]"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRevokeTarget(null)} className="px-4 py-2 text-sm text-[#847798] cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-sm font-semibold cursor-pointer">
                Confirm Revoke
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
