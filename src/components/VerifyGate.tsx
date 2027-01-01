import { useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, ApiError } from '../lib/api';
import type { UserProfile } from '../types';

function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

interface VerifyGateProps {
  onVerified: () => void;
}

export function VerifyGate({ onVerified }: VerifyGateProps) {
  const { user, refreshAuth, notify } = useApp();
  const [challenge, setChallenge] = useState(() => makeCode());
  const [enteredCode, setEnteredCode] = useState('');
  const [discordUsername, setDiscordUsername] = useState(user?.discordUsername || '');
  const [acceptedRules, setAcceptedRules] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch<{ ok: boolean; user: UserProfile }>('/api/auth/verify', {
        method: 'POST',
        body: JSON.stringify({
          acceptedRules,
          discordUsername,
          expectedCode: challenge,
          enteredCode,
        }),
      });
      await refreshAuth();
      notify('Verification complete! Chats, voice rooms, and friend requests are now unlocked.', 'success');
      onVerified();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto my-8 rounded-xl bg-[#110d18] border border-[#2f2441] p-6 sm:p-8 space-y-5">
      <div className="flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-lg bg-[#181222] border border-[#392c4e] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5 text-[#F472B6]" />
        </div>
        <div>
          <h2 className="font-display text-xl font-bold text-[#F3EEF9]">
            Verify your account to chat
          </h2>
          <p className="mt-1 text-sm text-[#847798]">
            You already have the <span className="text-[#C084FC] font-medium">Member</span> role. Complete this quick one-time verification to unlock community chats, voice rooms, and friend calls.
          </p>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#F3EEF9] mb-1.5">
            Confirm your Discord username
          </label>
          <input
            type="text"
            required
            maxLength={40}
            value={discordUsername}
            onChange={(e) => setDiscordUsername(e.target.value)}
            placeholder="Your Discord username"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9]"
          />
        </div>

        <div className="p-4 rounded-lg bg-[#09070D] border border-[#261e34] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#847798]">Type this verification code</span>
            <button
              type="button"
              onClick={() => {
                setChallenge(makeCode());
                setEnteredCode('');
              }}
              className="inline-flex items-center gap-1 text-xs text-[#C084FC] hover:text-[#F472B6] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>New code</span>
            </button>
          </div>
          <p className="font-mono-tabular text-2xl font-bold tracking-[0.28em] text-[#F472B6] select-all">
            {challenge}
          </p>
          <input
            type="text"
            required
            maxLength={10}
            value={enteredCode}
            onChange={(e) => setEnteredCode(e.target.value.toUpperCase())}
            placeholder="Enter the 6-character code"
            className="w-full px-3.5 py-2 rounded-lg bg-[#110d18] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm font-mono-tabular text-[#F3EEF9] tracking-widest uppercase"
          />
        </div>

        <label className="flex items-start gap-2.5 text-sm text-[#b9adc9] cursor-pointer">
          <input
            type="checkbox"
            checked={acceptedRules}
            onChange={(e) => setAcceptedRules(e.target.checked)}
            className="mt-1 accent-[#A855F7]"
          />
          <span>
            I agree to follow Malt&apos;s Army rules: respect all members &amp; staff, no spam or exploits, and keep my Discord username accurate.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {submitting ? 'Verifying…' : 'Complete Verification'}
        </button>
      </form>
    </div>
  );
}
