import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LogOut, ShieldCheck, ShoppingBasket, Truck } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { CustomerApp } from './components/customer/CustomerApp';
import { AdminApp } from './components/admin/AdminApp';
import { RiderApp } from './components/rider/RiderApp';
import { OfflineIndicator } from './components/OfflineIndicator';
import { detectAppPortal, getPortalPath, type AppPortal } from './utils/appRoute';
import { scrollToTopInstant } from './utils/scroll';

const AppRouter: React.FC = () => {
  const { authReady, firebaseUser, profile, isAdmin, isRider, passwordRecoveryMode, logout } = useAuth();
  const { tr } = useLanguage();
  const [portal, setPortal] = useState<AppPortal>(() => detectAppPortal());
  const portalRef = useRef(portal);
  portalRef.current = portal;

  useEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    scrollToTopInstant();
    const handlePop = () => {
      const next = detectAppPortal();
      if (next !== portalRef.current) {
        setPortal(next);
        scrollToTopInstant();
      }
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  useLayoutEffect(() => {
    scrollToTopInstant();
    const raf = window.requestAnimationFrame(scrollToTopInstant);
    return () => window.cancelAnimationFrame(raf);
  }, [portal, authReady, firebaseUser?.id, isAdmin, isRider, passwordRecoveryMode]);

  const navigatePortal = (next: AppPortal) => {
    const path = getPortalPath(next);
    window.history.pushState({}, '', path);
    setPortal(next);
    scrollToTopInstant();
  };

  useEffect(() => {
    const manifest = document.getElementById('pwa-manifest-link');
    const appleIcon = document.getElementById('pwa-apple-icon');
    const favicon = document.getElementById('pwa-favicon');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const titleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');

    if (portal === 'admin') {
      document.title = 'সবজিওয়ালা অ্যাডমিন';
      manifest?.setAttribute('href', '/manifest-admin.json');
      appleIcon?.setAttribute('href', '/admin-apple-touch-icon.png');
      favicon?.setAttribute('href', '/admin-192x192.png');
      themeMeta?.setAttribute('content', '#0B3D38');
      titleMeta?.setAttribute('content', 'অ্যাডমিন');
    } else if (portal === 'rider') {
      document.title = 'সবজিওয়ালা রাইডার';
      manifest?.setAttribute('href', '/manifest-rider.json');
      appleIcon?.setAttribute('href', '/rider-apple-touch-icon.png');
      favicon?.setAttribute('href', '/rider-192x192.png');
      themeMeta?.setAttribute('content', '#128C7E');
      titleMeta?.setAttribute('content', 'রাইডার');
    } else {
      document.title = 'সবজিওয়ালা — তাজা সবজি ও অর্ডার ম্যানেজমেন্ট';
      manifest?.setAttribute('href', '/manifest.json');
      appleIcon?.setAttribute('href', '/apple-touch-icon.png');
      favicon?.setAttribute('href', '/pwa-192x192.png');
      themeMeta?.setAttribute('content', '#075E54');
      titleMeta?.setAttribute('content', 'সবজিওয়ালা');
    }
  }, [portal]);

  if (!authReady) {
    const loadingBg =
      portal === 'admin'
        ? 'bg-[#0B3D38]'
        : portal === 'rider'
        ? 'bg-[#128C7E]'
        : 'bg-[#075E54]';
    const PortalIcon =
      portal === 'admin'
        ? ShieldCheck
        : portal === 'rider'
        ? Truck
        : ShoppingBasket;
    return (
      <div className={`min-h-screen ${loadingBg} flex flex-col items-center justify-center gap-4 text-white p-6`}>
        <div className="w-16 h-16 rounded-3xl bg-white/15 flex items-center justify-center animate-pulse">
          <PortalIcon className="w-9 h-9 text-[#DCF8C6]" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">
          {portal === 'admin'
            ? tr('সবজিওয়ালা অ্যাডমিন', 'Sobjiwala Admin')
            : portal === 'rider'
            ? tr('সবজিওয়ালা রাইডার', 'Sobjiwala Rider')
            : tr('সবজিওয়ালা', 'Sobjiwala')}
        </h1>
        <p className="text-sm text-white/80">{tr('লোড হচ্ছে, একটু অপেক্ষা করুন...', 'Loading, please wait...')}</p>
      </div>
    );
  }

  if (passwordRecoveryMode || !firebaseUser || !profile) {
    return (
      <>
        <AuthScreen portal={portal} onPortalChange={navigatePortal} />
        <OfflineIndicator />
      </>
    );
  }

  // Gentle portal guard: if a customer opens /admin or /rider while logged in as customer
  if (portal === 'admin' && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-6 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-[#111B21]">
            {tr('এটি অ্যাডমিন অ্যাপের লিংক', 'This is the Admin App')}
          </h2>
          <p className="text-sm text-[#54656F] leading-relaxed">
            {tr(
              'আপনি এখন অ্যাডমিন হিসেবে লগইন করা নন। অ্যাডমিন অ্যাকাউন্ট দিয়ে লগইন করতে লগআউট করুন অথবা নিজের অ্যাপে ফিরে যান।',
              'You are not signed in as an admin. Sign out to log in with an admin account, or return to your app.'
            )}
          </p>
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => navigatePortal(isRider ? 'rider' : 'customer')}
              className="w-full min-h-[48px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm"
            >
              {isRider
                ? tr('রাইডার অ্যাপে ফিরে যান', 'Go to Rider App')
                : tr('কাস্টমার অ্যাপে ফিরে যান', 'Go to Customer App')}
            </button>
            <button
              type="button"
              onClick={logout}
              className="w-full min-h-[46px] rounded-2xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-sm flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              {tr('লগআউট করে অ্যাডমিন লগইন করুন', 'Sign out & login as Admin')}
            </button>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  if (portal === 'rider' && !isRider && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-6 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center">
            <Truck className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-[#111B21]">
            {tr('এটি রাইডার অ্যাপের লিংক', 'This is the Rider App')}
          </h2>
          <p className="text-sm text-[#54656F] leading-relaxed">
            {tr(
              'আপনি এখন কাস্টমার অ্যাকাউন্টে লগইন আছেন। রাইডার অ্যাকাউন্ট দিয়ে প্রবেশ করতে লগআউট করুন অথবা কাস্টমার অ্যাপে ফিরে যান।',
              'You are currently signed in as a customer. Sign out to use a rider account, or return to the Customer App.'
            )}
          </p>
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => navigatePortal('customer')}
              className="w-full min-h-[48px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm"
            >
              {tr('কাস্টমার অ্যাপে ফিরে যান', 'Go to Customer App')}
            </button>
            <button
              type="button"
              onClick={logout}
              className="w-full min-h-[46px] rounded-2xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-sm flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              {tr('লগআউট করে রাইডার লগইন করুন', 'Sign out & login as Rider')}
            </button>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <>
      {isAdmin ? <AdminApp /> : isRider ? <RiderApp /> : <CustomerApp />}
      <OfflineIndicator />
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
