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

function AppShell() {
  const { route } = useApp();

  return (
    <div className="min-h-screen bg-[#09070D] text-[#F3EEF9]">
      <OfflineIndicator />
      <Header />
      {route === 'home' && <LandingPage />}
      {route === 'members' && <MemberArea />}
      {route === 'owner' && <OwnerPanel />}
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
