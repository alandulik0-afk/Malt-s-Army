import { useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, ApiError } from '../lib/api';
import { SITE_ASSETS } from '../lib/constants';
import { AvatarPicker } from './AvatarPicker';

export function ApplyModal() {
  const { showApplyModal, setShowApplyModal, siteData, refreshSite, notify } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [discordUsername, setDiscordUsername] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(SITE_ASSETS.avatarMalt);
  const [introduction, setIntroduction] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedRef, setSubmittedRef] = useState<{
    referenceCode: string;
    username: string;
    discordUsername: string;
  } | null>(null);

  if (!showApplyModal) return null;

  const closeAndReset = () => {
    setShowApplyModal(false);
    setError('');
    if (submittedRef) {
      setUsername('');
      setPassword('');
      setDiscordUsername('');
      setIntroduction('');
      setReason('');
      setSubmittedRef(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        application: { referenceCode: string; username: string; discordUsername: string };
      }>('/api/applications', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          discordUsername,
          avatarUrl,
          introduction,
          reason,
        }),
      });
      setSubmittedRef(res.application);
      notify("Application submitted and waiting for Owner review.", 'success');
      refreshSite();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const closed = siteData?.site.registrationOpen === false;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Apply to Join Malt's Army"
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-2xl rounded-xl bg-[#110d18] border border-[#2f2441] shadow-2xl my-8 animate-fade-in">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#261e34]">
          <div>
            <h2 className="font-display text-xl font-bold text-[#F3EEF9]">
              Apply to Join {siteData?.site.name || "Malt's Army"}
            </h2>
            <p className="mt-1 text-sm text-[#847798]">
              Applications are reviewed manually by an Owner. Accounts are not activated automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={closeAndReset}
            aria-label="Close application form"
            className="p-1.5 rounded-lg text-[#847798] hover:text-[#F3EEF9] hover:bg-[#181222] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 max-h-[80vh] overflow-y-auto">
          {closed ? (
            <div className="py-10 text-center space-y-3">
              <h3 className="font-display text-lg font-semibold text-[#F3EEF9]">
                Applications are temporarily closed
              </h3>
              <p className="text-sm text-[#847798] max-w-md mx-auto">
                Leadership has paused new recruitment right now. Please check back later for the next opening.
              </p>
            </div>
          ) : submittedRef ? (
            <div className="py-6 text-center space-y-5">
              <div className="w-14 h-14 mx-auto rounded-xl bg-[#A855F7]/15 border border-[#A855F7]/30 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7 text-[#F472B6]" />
              </div>
              <div>
                <p className="text-xs font-mono-tabular text-[#F472B6] mb-1">
                  Reference {submittedRef.referenceCode} · Status: PENDING
                </p>
                <h3 className="font-display text-2xl font-bold text-[#F3EEF9]">
                  Application received
                </h3>
                <p className="mt-2 text-sm text-[#b9adc9] max-w-md mx-auto leading-relaxed">
                  Thank you, <span className="text-[#F3EEF9] font-medium">{submittedRef.username}</span>.
                  Your application with Discord handle{' '}
                  <span className="text-[#F3EEF9] font-medium">{submittedRef.discordUsername}</span> is
                  now waiting for an Owner to review and approve your account.
                </p>
              </div>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={closeAndReset}
                  className="px-6 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="app-username" className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                    Desired website username *
                  </label>
                  <input
                    id="app-username"
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. ObsidianBuilder"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                </div>

                <div>
                  <label htmlFor="app-password" className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                    Account password *
                  </label>
                  <input
                    id="app-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="app-discord" className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Discord username *
                </label>
                <input
                  id="app-discord"
                  type="text"
                  required
                  value={discordUsername}
                  onChange={(e) => setDiscordUsername(e.target.value)}
                  placeholder="e.g. builder_alex or Alex#1234"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                />
                <p className="mt-1 text-xs text-[#847798]">
                  Used for application review and community coordination. No Discord login is required.
                </p>
              </div>

              <AvatarPicker
                value={avatarUrl}
                onChange={setAvatarUrl}
                nameForFallback={username || 'MA'}
                label="Profile picture"
              />

              <div>
                <label htmlFor="app-intro" className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Short personal introduction *
                </label>
                <textarea
                  id="app-intro"
                  required
                  minLength={15}
                  maxLength={1000}
                  rows={3}
                  value={introduction}
                  onChange={(e) => setIntroduction(e.target.value)}
                  placeholder="Tell Alan and Malt a bit about yourself, your Minecraft playstyle, and what you enjoy building or playing."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798] resize-none"
                />
              </div>

              <div>
                <label htmlFor="app-reason" className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Why do you want to join Malt's Army? *
                </label>
                <textarea
                  id="app-reason"
                  required
                  minLength={15}
                  maxLength={1200}
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Share what drew you to Malt's Army and how you hope to contribute to the community."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798] resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-[#261e34]">
                <button
                  type="button"
                  onClick={closeAndReset}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#b9adc9] hover:text-[#F3EEF9] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {submitting ? 'Submitting…' : 'Submit Application'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
