import { useCallback, useEffect, useState } from 'react';
import { ShieldPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, ApiError } from '../lib/api';
import { formatDateTime } from '../lib/constants';
import type { RoleRequestRecord, RoleSummary } from '../types';
import { RoleTag } from './RoleTag';

interface RoleApplyPanelProps {
  roles: RoleSummary[];
}

export function RoleApplyPanel({ roles }: RoleApplyPanelProps) {
  const { user, notify } = useApp();
  const [requests, setRequests] = useState<RoleRequestRecord[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<number[]>([]);
  const [discordUsername, setDiscordUsername] = useState(user?.discordUsername || '');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const eligibleRoles = roles.filter((r) => r.slug.toLowerCase() !== 'owner' && r.slug.toLowerCase() !== 'member');

  const loadMine = useCallback(async () => {
    try {
      const res = await apiFetch<{ requests: RoleRequestRecord[] }>('/api/role-requests/mine');
      setRequests(res.requests);
    } catch {
      // ignore quietly
    }
  }, []);

  useEffect(() => {
    loadMine();
  }, [loadMine]);

  const toggleRole = (id: number) => {
    setSelectedRoleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRoleIds.length === 0) {
      notify('Select at least one role to request.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/role-requests', {
        method: 'POST',
        body: JSON.stringify({
          roleIds: selectedRoleIds,
          discordUsername,
          reason,
        }),
      });
      notify(res.message, 'success');
      setSelectedRoleIds([]);
      setReason('');
      await loadMine();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not submit request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-[#847798]">Member Area / Mod &amp; Role Apply</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#F3EEF9]">
          Apply for Mod &amp; Community Roles
        </h1>
        <p className="mt-1.5 text-sm text-[#847798]">
          Select the roles you hold on Discord or want to apply for. Roles are never granted automatically — Malt or Alan review and approve every request.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-6 rounded-xl bg-[#110d18] border border-[#261e34] space-y-5"
      >
        <div className="flex items-center gap-2.5 text-sm font-semibold text-[#F3EEF9]">
          <ShieldPlus className="w-4 h-4 text-[#F472B6]" />
          <span>New Role / Mod Application</span>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#F3EEF9] mb-2">
            Select roles (added by Malt)
          </label>
          {eligibleRoles.length === 0 ? (
            <p className="text-xs text-[#847798]">No additional roles configured yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {eligibleRoles.map((r) => {
                const checked = selectedRoleIds.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => toggleRole(r.id)}
                    className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#181222] border-[#A855F7]'
                        : 'bg-[#09070D] border-[#261e34] hover:border-[#392c4e]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <RoleTag name={r.name} color={r.color} />
                      <span className="text-[11px] text-[#847798]">
                        {checked ? 'Selected' : 'Select'}
                      </span>
                    </div>
                    {r.description && (
                      <p className="mt-1.5 text-xs text-[#847798] line-clamp-2">{r.description}</p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-[#F3EEF9] mb-1.5">
            Your Discord username *
          </label>
          <input
            type="text"
            required
            maxLength={40}
            value={discordUsername}
            onChange={(e) => setDiscordUsername(e.target.value)}
            placeholder="So Malt & Alan can verify your Discord roles"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#F3EEF9] mb-1.5">
            Why do you want these role(s) / confirm your Discord roles *
          </label>
          <textarea
            rows={4}
            required
            minLength={5}
            maxLength={1200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Tell Malt and Alan which roles you already have on Discord or why you should become a Moderator…"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || selectedRoleIds.length === 0}
          className="px-6 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {submitting ? 'Submitting…' : 'Submit Request to Malt & Alan'}
        </button>
      </form>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F3EEF9]">Your Submitted Requests</h2>
        {requests.length === 0 ? (
          <p className="text-sm text-[#847798]">You have not submitted any role requests yet.</p>
        ) : (
          <div className="divide-y divide-[#261e34] border-y border-[#261e34]">
            {requests.map((req) => (
              <div key={req.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    {req.requestedRoles.map((r) => (
                      <RoleTag key={r.id} name={r.name} color={r.color} />
                    ))}
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      req.status === 'PENDING'
                        ? 'text-[#F472B6]'
                        : req.status === 'APPROVED'
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                    }`}
                  >
                    {req.status}
                  </span>
                </div>
                <p className="text-sm text-[#b9adc9]">{req.reason}</p>
                {req.reviewNote && (
                  <p className="text-xs text-[#C084FC]">Review note: {req.reviewNote}</p>
                )}
                <p className="text-[11px] font-mono-tabular text-[#847798]">
                  Submitted {formatDateTime(req.createdAt)} · Discord: {req.discordUsername}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
