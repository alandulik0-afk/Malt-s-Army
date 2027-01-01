import { ApplyModal } from './components/ApplyModal';
import { AuthModal } from './components/AuthModal';
import { Header } from './components/Header';
import { JablkoSupport } from './components/JablkoSupport';
import { LandingPage } from './components/LandingPage';
import { MemberArea } from './components/MemberArea';
import { OwnerPanel } from './components/owner/OwnerPanel';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ToastContainer } from './components/ToastContainer';
import { AppProvider, useApp } from './context/AppContext';

function MaintenanceScreen() {
  const { user, openAuthModal, logout } = useApp();
  const handleOwnerSignIn = async () => {
    if (user) await logout();
    openAuthModal('login');
  };

  return (
    <main className="min-h-[75vh] flex items-center justify-center px-5 py-16">
      <section className="max-w-xl w-full text-center rounded-2xl border border-[#392c4e] bg-[#110d18] p-8 sm:p-10 shadow-2xl">
        <div className="mx-auto mb-6 h-14 w-14 rounded-2xl bg-[#A855F7]/15 border border-[#A855F7]/30 flex items-center justify-center text-2xl" aria-hidden="true">⚒</div>
        <p className="text-xs uppercase tracking-[0.25em] text-[#F472B6] mb-3">Malt's Army</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#F3EEF9]">Website paused</h1>
        <p className="mt-4 text-sm sm:text-base leading-relaxed text-[#b9adc9]">
          Malt's Army is temporarily unavailable while the Owners carry out maintenance. Please check back later.
        </p>
        <p className="mt-3 text-xs text-[#847798]">Owner access remains available.</p>
        <button type="button" onClick={handleOwnerSignIn} className="mt-7 inline-flex items-center justify-center rounded-lg bg-[#A855F7] hover:bg-[#9333EA] px-6 py-3 text-sm font-semibold text-white transition-colors">
          Owner Sign In
        </button>
      </section>
    </main>
  );
}

function AppShell() {
  const { route, siteData, user } = useApp();
  const publicSitePaused = Boolean(siteData?.site.sitePaused && !user?.isOwner);
  return (
    <div className="min-h-screen bg-[#09070D] text-[#F3EEF9]">
      <OfflineIndicator />
      <Header />
      {publicSitePaused ? (
        <MaintenanceScreen />
      ) : (
        <>
          {route === 'home' && <LandingPage />}
          {route === 'members' && <MemberArea />}
          {route === 'owner' && <OwnerPanel />}
        </>
      )}
      <ApplyModal />
      <AuthModal />
      <JablkoSupport />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
