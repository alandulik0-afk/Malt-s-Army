import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setCsrfToken } from '../lib/api';
import type { AppRoute, SiteData, ToastMessage, UserProfile } from '../types';

interface AppContextValue {
  route: AppRoute;
  navigate: (next: AppRoute) => void;
  siteData: SiteData | null;
  refreshSite: () => Promise<void>;
  user: UserProfile | null;
  isOwnerUnlocked: boolean;
  authLoaded: boolean;
  refreshAuth: () => Promise<void>;
  setAuthState: (user: UserProfile | null, csrfToken: string | null, unlocked: boolean) => void;
  logout: () => Promise<void>;
  showApplyModal: boolean;
  setShowApplyModal: (open: boolean) => void;
  showAuthModal: boolean;
  authModalMode: 'login' | 'register' | 'recovery';
  openAuthModal: (mode?: 'login' | 'register' | 'recovery') => void;
  closeAuthModal: () => void;
  toasts: ToastMessage[];
  notify: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function routeFromPath(pathname: string): AppRoute {
  if (pathname.startsWith('/owner')) return 'owner';
  if (pathname.startsWith('/members')) return 'members';
  return 'home';
}

function pathForRoute(route: AppRoute): string {
  if (route === 'owner') return '/owner';
  if (route === 'members') return '/members';
  return '/';
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<AppRoute>(() => routeFromPath(window.location.pathname));
  const [siteData, setSiteData] = useState<SiteData | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isOwnerUnlocked, setIsOwnerUnlocked] = useState(false);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'recovery'>('login');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    const targetPath = pathForRoute(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(routeFromPath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshSite = useCallback(async () => {
    try {
      const data = await apiFetch<SiteData>('/api/site');
      setSiteData(data);
      // Apply dynamic accent colors from Owner Settings
      document.documentElement.style.setProperty('--accent-primary', data.site.accentPrimary || '#A855F7');
      document.documentElement.style.setProperty('--accent-secondary', data.site.accentSecondary || '#F472B6');
      document.title = `${data.site.name} — Minecraft Community Platform`;
    } catch (err) {
      console.error('Failed to load site data:', err);
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiFetch<{
        authenticated: boolean;
        user: UserProfile | null;
        csrfToken: string | null;
        isOwnerUnlocked: boolean;
      }>('/api/auth/me');
      setUser(data.user);
      setCsrfToken(data.csrfToken);
      setIsOwnerUnlocked(Boolean(data.isOwnerUnlocked));
    } catch {
      setUser(null);
      setCsrfToken(null);
      setIsOwnerUnlocked(false);
    } finally {
      setAuthLoaded(true);
    }
  }, []);

  useEffect(() => {
    refreshSite();
    refreshAuth();
  }, [refreshSite, refreshAuth]);

  const setAuthState = useCallback(
    (nextUser: UserProfile | null, csrfToken: string | null, unlocked: boolean) => {
      setUser(nextUser);
      setCsrfToken(csrfToken);
      setIsOwnerUnlocked(unlocked);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setCsrfToken(null);
      setIsOwnerUnlocked(false);
      notify('You have been signed out.', 'info');
      if (route !== 'home') {
        navigate('home');
      }
    }
  }, [navigate, notify, route]);

  const openAuthModal = useCallback((mode: 'login' | 'register' | 'recovery' = 'login') => {
    setAuthModalMode(mode);
    setShowAuthModal(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setShowAuthModal(false);
  }, []);

  return (
    <AppContext.Provider
      value={{
        route,
        navigate,
        siteData,
        refreshSite,
        user,
        isOwnerUnlocked,
        authLoaded,
        refreshAuth,
        setAuthState,
        logout,
        showApplyModal,
        setShowApplyModal,
        showAuthModal,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
