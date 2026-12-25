import { useEffect, useState } from 'react';
import type { AppPortal } from '../utils/appRoute';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __pwaDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

const LAUNCH_PORTAL_KEY = 'sobjiwala_pwa_launch_portal';

function detectStandaloneLaunchPortal(): AppPortal | null {
  if (typeof window === 'undefined') return null;
  try {
    const src = new URLSearchParams(window.location.search).get('source');
    if (src === 'pwa_admin') {
      sessionStorage.setItem(LAUNCH_PORTAL_KEY, 'admin');
      return 'admin';
    }
    if (src === 'pwa_rider') {
      sessionStorage.setItem(LAUNCH_PORTAL_KEY, 'rider');
      return 'rider';
    }
    if (src === 'pwa_customer') {
      sessionStorage.setItem(LAUNCH_PORTAL_KEY, 'customer');
      return 'customer';
    }
    const cached = sessionStorage.getItem(LAUNCH_PORTAL_KEY);
    if (cached === 'admin' || cached === 'rider' || cached === 'customer') {
      return cached;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function usePWAInstall(portal: AppPortal = 'customer') {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== 'undefined' && window.__pwaDeferredPrompt) {
      return window.__pwaDeferredPrompt;
    }
    return null;
  });
  const [isInstalled, setIsInstalled] = useState(false);
  const [inWrongStandalone, setInWrongStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    const launchPortal = detectStandaloneLaunchPortal();

    if (isStandalone) {
      if (launchPortal) {
        setIsInstalled(launchPortal === portal);
        setInWrongStandalone(launchPortal !== portal);
      } else {
        const path = (window.location.pathname || '/').toLowerCase();
        const inferredPortal: AppPortal =
          path === '/admin' || path.startsWith('/admin/')
            ? 'admin'
            : path === '/rider' || path.startsWith('/rider/')
              ? 'rider'
              : 'customer';
        setIsInstalled(inferredPortal === portal);
        setInWrongStandalone(inferredPortal !== portal);
      }
    } else {
      setIsInstalled(false);
      setInWrongStandalone(false);
    }

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    if (window.__pwaDeferredPrompt) {
      setDeferredPrompt(window.__pwaDeferredPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__pwaDeferredPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handlePromptReady = () => {
      if (window.__pwaDeferredPrompt) {
        setDeferredPrompt(window.__pwaDeferredPrompt);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInWrongStandalone(false);
      setDeferredPrompt(null);
      window.__pwaDeferredPrompt = null;
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('pwa-prompt-ready', handlePromptReady);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('pwa-prompt-ready', handlePromptReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [portal]);

  const install = async () => {
    const promptEvent = deferredPrompt || window.__pwaDeferredPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setInWrongStandalone(false);
      setDeferredPrompt(null);
      window.__pwaDeferredPrompt = null;
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    inWrongStandalone,
    isIOS,
    install,
  };
}
