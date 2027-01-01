import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function Header() {
  const { route, navigate, siteData, user, openAuthModal } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

  const siteName = siteData?.site.name || "Malt's Army";

  const scrollToSection = (sectionId: string) => {
    setMobileOpen(false);
    if (route !== 'home') {
      navigate('home');
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-50 bg-[#09070D]/90 backdrop-blur-md border-b border-[#261e34]">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand logo & wordmark */}
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            navigate('home');
          }}
          className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#F3EEF9] hover:text-[#F472B6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <img
            src="/src/assets/images/malts_army_logo_1798807343231.jpg"
            alt="Malt's Army logo"
            referrerPolicy="no-referrer"
            className="h-9 w-auto rounded-md border border-[#A855F7]/50 object-cover shadow-[0_0_12px_rgba(168,85,247,0.3)]"
          />
          <span>{siteName}</span>
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#b9adc9]">
          <button
            type="button"
            onClick={() => scrollToSection('community')}
            className="hover:text-[#F3EEF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Community
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('events')}
            className="hover:text-[#F3EEF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Events
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('roles')}
            className="hover:text-[#F3EEF9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Roles
          </button>
          <button
            type="button"
            onClick={() => {
              if (user) {
                navigate('members');
              } else {
                openAuthModal('login');
              }
            }}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              route === 'members' ? 'text-[#F472B6]' : 'hover:text-[#F3EEF9]'
            }`}
          >
            {user ? 'Members' : 'Sign In'}
          </button>
          {(user?.isOwner || siteData?.needsOwnerSetup) && (
            <button
              type="button"
              onClick={() => navigate('owner')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                route === 'owner' ? 'text-[#F472B6]' : 'hover:text-[#F3EEF9]'
              }`}
            >
              Owner Panel
            </button>
          )}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => navigate(route === 'members' ? 'home' : 'members')}
              className="hidden sm:inline-flex items-center px-4 py-2 text-sm font-semibold rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {route === 'members' ? 'Back Home' : 'Member Area'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="hidden sm:inline-flex items-center px-4 py-2 text-sm font-semibold rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden p-2 rounded-lg text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#181222] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile slide-down drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#261e34] bg-[#110d18] px-5 py-4 space-y-2 animate-fade-in">
          <button
            type="button"
            onClick={() => scrollToSection('community')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#181222]"
          >
            Community
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('events')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#181222]"
          >
            Events
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('roles')}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#181222]"
          >
            Roles
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              if (user) navigate('members');
              else openAuthModal('login');
            }}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#181222]"
          >
            {user ? 'Member Area' : 'Sign In'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              navigate('owner');
            }}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#181222]"
          >
            Owner Panel
          </button>
          {!user && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openAuthModal('login');
              }}
              className="mt-2 w-full px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white transition-colors"
            >
              Sign In
            </button>
          )}
        </div>
      )}
    </header>
  );
}
