import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'subtle' | 'sidebar';
  className?: string;
}

export function PWAInstallButton({
  variant = 'subtle',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const styleClass =
    variant === 'primary'
      ? 'inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-[#181222] hover:bg-[#21192f] border border-[#392c4e] hover:border-[#F472B6] text-[#F3EEF9] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : variant === 'sidebar'
        ? 'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-[#C084FC] hover:text-[#F472B6] hover:bg-[#181222] transition-colors w-full cursor-pointer'
        : 'inline-flex items-center gap-1.5 text-xs font-medium text-[#C084FC] hover:text-[#F472B6] transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button type="button" onClick={handleClick} className={`${styleClass} ${className}`}>
        <Download className="w-4 h-4 shrink-0" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install Malt's Army"
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-xl bg-[#110d18] border border-[#2f2441] p-6 space-y-4 animate-fade-in">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#F472B6]" />
                <h3 className="font-display text-lg font-bold text-[#F3EEF9]">
                  Install Malt's Army
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="text-[#847798] hover:text-[#F3EEF9] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-sm text-[#b9adc9] leading-relaxed">
                1. Tap the <span className="text-[#F3EEF9] font-medium">Share</span> button in Safari.
                <br />
                2. Scroll down and tap{' '}
                <span className="text-[#F3EEF9] font-medium">Add to Home Screen</span>.
                <br />
                3. Malt's Army opens directly like a native mobile app — no APK converter needed.
              </p>
            ) : (
              <p className="text-sm text-[#b9adc9] leading-relaxed">
                Open your browser menu (three dots) and tap{' '}
                <span className="text-[#F3EEF9] font-medium">Install app</span> or{' '}
                <span className="text-[#F3EEF9] font-medium">Add to Home screen</span>. It installs
                directly as a standalone mobile app without needing an APK file converter.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-lg bg-[#A855F7] hover:bg-[#9333EA] text-white text-sm font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-[90] flex items-center gap-2 rounded-lg bg-[#2a1d14] border border-amber-500/40 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — reconnecting when back online</span>
    </div>
  );
}
