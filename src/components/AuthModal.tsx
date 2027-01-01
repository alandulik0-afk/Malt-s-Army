import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, ApiError } from '../lib/api';
import type { UserProfile } from '../types';

export function AuthModal() {
  const {
    showAuthModal,
    authModalMode,
    closeAuthModal,
    setAuthState,
    navigate,
    notify,
  } = useApp();

  const [mode, setMode] = useState<'login' | 'register' | 'recovery'>(authModalMode);
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'redeem'>('request');

  const [username, setUsername] = useState(() => {
    try {
      return localStorage.getItem('malts_army_last_username') || '';
    } catch {
      return '';
    }
  });
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [discordUsername, setDiscordUsername] = useState('');
  const [discordAvatarUrl, setDiscordAvatarUrl] = useState('');
  const [note, setNote] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    setMode(authModalMode);
    setError('');
    setInfoMsg('');
    if (showAuthModal) {
      try {
        const savedUser = localStorage.getItem('malts_army_last_username');
        if (savedUser && !username) setUsername(savedUser);
      } catch {
        // ignore
      }
    }
  }, [authModalMode, showAuthModal]);

  if (!showAuthModal) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        user: UserProfile;
        csrfToken: string;
        isOwnerUnlocked: boolean;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      try {
        localStorage.setItem('malts_army_last_username', res.user.username);
      } catch {
        // ignore
      }
      setAuthState(res.user, res.csrfToken, res.isOwnerUnlocked);
      setPassword('');
      closeAuthModal();
      notify(`Welcome back, ${res.user.displayName}.`, 'success');
      navigate('members');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        user: UserProfile;
        csrfToken: string;
        isOwnerUnlocked: boolean;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username,
          displayName: displayName || username,
          password,
          discordUsername,
          avatarUrl: discordAvatarUrl.trim(),
        }),
      });
      try {
        localStorage.setItem('malts_army_last_username', res.user.username);
      } catch {
        // ignore
      }
      setAuthState(res.user, res.csrfToken, res.isOwnerUnlocked);
      setPassword('');
      closeAuthModal();
      notify('Account created and saved! Welcome to Malt\'s Army.', 'success');
      navigate('members');
      window.dispatchEvent(new CustomEvent('malts-army:jablko-onboarding'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoveryRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/recovery/request', {
        method: 'POST',
        body: JSON.stringify({ username, discordUsername, note }),
      });
      setInfoMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit recovery request.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoveryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/recovery/reset', {
        method: 'POST',
        body: JSON.stringify({ username, token: resetToken, newPassword }),
      });
      setInfoMsg(res.message);
      setResetToken('');
      setNewPassword('');
      setRecoveryStep('request');
      setMode('login');
      notify('Password updated. You can now sign in.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Malt's Army account access"
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-xl bg-[#110d18] border border-[#2f2441] shadow-2xl animate-fade-in max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#261e34]">
          <h2 className="font-display text-xl font-bold text-[#F3EEF9]">
            {mode === 'login'
              ? 'Member Sign In'
              : mode === 'register'
                ? 'Create Account'
                : 'Password Recovery'}
          </h2>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-[#847798] hover:text-[#F3EEF9] hover:bg-[#181222] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {mode !== 'recovery' && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#09070D] border border-[#261e34]">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#A855F7] text-white'
                    : 'text-[#847798] hover:text-[#F3EEF9]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#181222] text-[#F3EEF9]'
                    : 'text-[#847798] hover:text-[#F3EEF9]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {error && (
            <div className="px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="px-4 py-3 rounded-lg bg-[#A855F7]/15 border border-[#A855F7]/30 text-sm text-[#e9d5ff]">
              {infoMsg}
            </div>
          )}

          {mode === 'register' ? (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <p className="text-xs text-[#b9adc9] leading-relaxed">
                Get the <span className="text-[#F472B6] font-semibold">Member</span> role immediately — no waiting for approval. Verify your account inside Member Area to unlock chat &amp; voice rooms.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-username" className="block text-xs font-medium text-[#F3EEF9] mb-1">
                    Username *
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. obsidian_alex"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-display" className="block text-xs font-medium text-[#F3EEF9] mb-1">
                    Display name
                  </label>
                  <input
                    id="reg-display"
                    type="text"
                    maxLength={40}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-discord" className="block text-xs font-medium text-[#F3EEF9] mb-1">
                  Discord username *
                </label>
                <input
                  id="reg-discord"
                  type="text"
                  required
                  maxLength={40}
                  value={discordUsername}
                  onChange={(e) => setDiscordUsername(e.target.value)}
                  placeholder="Your Discord handle"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                />
              </div>

              <div>
                <label htmlFor="reg-avatar" className="block text-xs font-medium text-[#F3EEF9] mb-1">
                  Discord profile picture URL
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="reg-avatar"
                    type="url"
                    value={discordAvatarUrl}
                    onChange={(e) => setDiscordAvatarUrl(e.target.value)}
                    placeholder="Paste your Discord avatar image link (optional)"
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                  {discordAvatarUrl.trim() && (
                    <img
                      src={discordAvatarUrl.trim()}
                      alt="Preview"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-md object-cover border border-[#392c4e] shrink-0"
                    />
                  )}
                </div>
                <p className="mt-1 text-[11px] text-[#847798]">
                  Use the same picture you have on Discord (copy image link from Discord).
                </p>
              </div>

              <div>
                <label htmlFor="reg-password" className="block text-xs font-medium text-[#F3EEF9] mb-1">
                  Password *
                </label>
                <input
                  id="reg-password"
                  name="new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {loading ? 'Creating account…' : 'Create Account & Join'}
              </button>
            </form>
          ) : mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <p className="text-xs text-[#b9adc9] leading-relaxed">
                Your account stays saved automatically. Sign in with your existing username and password.
              </p>
              <div>
                <label htmlFor="login-username" className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Website username
                </label>
                <input
                  id="login-username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-medium text-[#F3EEF9] mb-1.5">
                  Password
                </label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {loading ? 'Signing in…' : 'Sign In'}
              </button>

              <div className="pt-3 border-t border-[#261e34] flex items-center justify-between text-xs text-[#847798]">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfoMsg('');
                    setMode('recovery');
                  }}
                  className="hover:text-[#F472B6] transition-colors cursor-pointer"
                >
                  Forgot password?
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMode('register');
                  }}
                  className="text-[#C084FC] hover:text-[#F3EEF9] transition-colors cursor-pointer"
                >
                  Need an account?
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#09070D] border border-[#261e34]">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryStep('request');
                    setError('');
                  }}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    recoveryStep === 'request'
                      ? 'bg-[#181222] text-[#F3EEF9]'
                      : 'text-[#847798] hover:text-[#b9adc9]'
                  }`}
                >
                  Request Reset
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryStep('redeem');
                    setError('');
                  }}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    recoveryStep === 'redeem'
                      ? 'bg-[#181222] text-[#F3EEF9]'
                      : 'text-[#847798] hover:text-[#b9adc9]'
                  }`}
                >
                  Use Reset Code
                </button>
              </div>

              {recoveryStep === 'request' ? (
                <form onSubmit={handleRecoveryRequest} className="space-y-3.5">
                  <p className="text-xs text-[#847798] leading-relaxed">
                    Submit a recovery request below. An Owner will verify your Discord username and provide a one-time reset code.
                  </p>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Website username"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                  <input
                    type="text"
                    required
                    value={discordUsername}
                    onChange={(e) => setDiscordUsername(e.target.value)}
                    placeholder="Your Discord username"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional note for leadership"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798] resize-none"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {loading ? 'Sending…' : 'Send Recovery Request'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRecoveryReset} className="space-y-3.5">
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Website username"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm text-[#F3EEF9] placeholder:text-[#847798]"
                  />
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="One-time reset code from Owner"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#09070D] border border-[#261e34] focus:border-[#A855F7] focus:outline-none text-sm font-mono-tabular text-[#F3EEF9] placeholder:text-[#847798]"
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
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {loading ? 'Updating…' : 'Set New Password'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfoMsg('');
                }}
                className="w-full text-center text-xs text-[#847798] hover:text-[#F3EEF9] transition-colors cursor-pointer"
              >
                Back to sign in
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
