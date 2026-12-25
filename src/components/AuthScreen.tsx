import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Phone,
  ShieldCheck,
  ShoppingBasket,
  User as UserIcon,
  Mail,
  KeyRound,
  Truck,
  AlertTriangle,
  Gift,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LanguageToggle } from './LanguageToggle';
import { HERO_BANNER_IMAGE } from '../data/seedProducts';
import { PWAInstallButton } from './PWAInstallButton';
import type { AppPortal } from '../utils/appRoute';
import {
  captureReferralCodeFromUrl,
  normalizeReferralCode,
  savePendingReferralCode,
} from '../utils/referral';

type AuthMode = 'customer_login' | 'customer_register' | 'rider_login' | 'admin_login' | 'reset';

interface AuthScreenProps {
  portal?: AppPortal;
  onPortalChange?: (portal: AppPortal) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ portal = 'customer', onPortalChange }) => {
  const {
    loginWithGoogle,
    loginCustomerPhone,
    loginRider,
    registerCustomerPhone,
    loginAdminEmail,
    requestPasswordReset,
    passwordRecoveryMode,
    updatePasswordAfterReset,
    dismissPasswordRecovery,
    authWarning,
    clearAuthWarning,
  } = useAuth();
  const { tr } = useLanguage();

  const portalToMode = (p: AppPortal): AuthMode =>
    p === 'admin' ? 'admin_login' : p === 'rider' ? 'rider_login' : 'customer_login';

  const [mode, setMode] = useState<AuthMode>(() => portalToMode(portal));
  useEffect(() => {
    setMode(portalToMode(portal));
  }, [portal]);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [referralCode, setReferralCode] = useState(() => captureReferralCodeFromUrl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Auto-open registration tab when user arrives via a referral link (`?ref=...`)
  useEffect(() => {
    const captured = captureReferralCodeFromUrl();
    if (captured && portal === 'customer') {
      setReferralCode(captured);
      setMode('customer_register');
    }
  }, [portal]);

  const effectiveMode: AuthMode | 'new_password' = passwordRecoveryMode ? 'new_password' : mode;

  const showRoleSwitcher = (() => {
    if (effectiveMode === 'new_password' || effectiveMode === 'reset') return false;
    if (typeof window === 'undefined') return true;
    const host = window.location.hostname.toLowerCase();
    const isPreview =
      host.includes('ais-dev-') ||
      host.includes('ais-pre-') ||
      host.includes('localhost') ||
      host.includes('127.0.0.1');
    if (isPreview) return true;
    const isStandalone =
      Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
      Boolean((window.navigator as { standalone?: boolean }).standalone);
    return !isStandalone;
  })();

  const switchRole = (target: AppPortal) => {
    setError('');
    setInfo('');
    clearAuthWarning();
    setMode(portalToMode(target));
    onPortalChange?.(target);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    clearAuthWarning();
    setBusy(true);
    try {
      if (effectiveMode === 'new_password') {
        if (password !== confirmPassword) {
          throw new Error(tr('দুইবার দেওয়া পাসওয়ার্ড মিলছে না', 'The two passwords do not match'));
        }
        await updatePasswordAfterReset(password);
        setPassword('');
        setConfirmPassword('');
      } else if (effectiveMode === 'customer_login') {
        await loginCustomerPhone(identifier, password);
      } else if (effectiveMode === 'rider_login') {
        await loginRider(identifier, password);
      } else if (effectiveMode === 'customer_register') {
        await registerCustomerPhone(name, contactPhone, password, referralCode);
      } else if (effectiveMode === 'admin_login') {
        await loginAdminEmail(email, password);
      } else if (effectiveMode === 'reset') {
        await requestPasswordReset(email || identifier);
        setInfo(
          tr(
            'পাসওয়ার্ড রিসেটের লিংক পাঠানো হয়েছে। অনুগ্রহ করে ইমেইল ইনবক্স (বা Spam) চেক করুন।',
            'Password reset link sent. Please check your email inbox (or Spam folder).'
          )
        );
      }
    } catch (err) {
      setError((err as Error)?.message || tr('সমস্যা হয়েছে, আবার চেষ্টা করুন', 'Something went wrong, please try again'));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setInfo('');
    clearAuthWarning();
    setBusy(true);
    try {
      const targetRole =
        effectiveMode === 'rider_login'
          ? 'rider'
          : effectiveMode === 'admin_login'
          ? 'admin'
          : 'customer';
      if (targetRole === 'customer' && referralCode.trim()) {
        savePendingReferralCode(referralCode);
      }
      await loginWithGoogle(targetRole);
    } catch (err) {
      setError((err as Error)?.message || tr('গুগল লগইনে সমস্যা হয়েছে', 'Google sign-in failed'));
    } finally {
      setBusy(false);
    }
  };

  const portalTheme =
    portal === 'admin'
      ? {
          heroBg: 'bg-[#0B3D38]',
          primaryBtn: 'bg-[#0B3D38] hover:bg-[#082f2b]',
          accentBtn: 'bg-[#075E54] hover:bg-[#064e46]',
          badgeBg: 'bg-[#0B3D38]/10 text-[#0B3D38]',
          iconSrc: '/admin-192x192.png',
          brandTitle: tr('সবজিওয়ালা অ্যাডমিন', 'Sobjiwala Admin'),
          heroHeadline: tr('দোকান, অর্ডার, মেমো ও হিসাব এক জায়গায়', 'Manage shop, orders, memos & accounts'),
          heroSub: tr(
            'অর্ডার গ্রহণ করুন, থার্মাল ক্যাশ মেমো প্রিন্ট করুন, দাম আপডেট করুন এবং রাইডারদের ক্যাশ হিসাব রাখুন।',
            'Accept orders, print thermal memos, update prices, and track rider cash collections.'
          ),
          metaLine: [
            tr('অর্ডার পরিচালনা', 'Orders'),
            tr('থার্মাল মেমো', 'Thermal Memo'),
            tr('হিসাব ও রিপোর্ট', 'Reports'),
          ],
          badgeText: tr('অ্যাডমিন প্যানেল', 'Admin Panel'),
          BadgeIcon: ShieldCheck,
        }
      : portal === 'rider'
      ? {
          heroBg: 'bg-[#128C7E]',
          primaryBtn: 'bg-[#128C7E] hover:bg-[#0e7468]',
          accentBtn: 'bg-[#075E54] hover:bg-[#064e46]',
          badgeBg: 'bg-teal-50 text-[#0f766e]',
          iconSrc: '/rider-192x192.png',
          brandTitle: tr('সবজিওয়ালা রাইডার', 'Sobjiwala Rider'),
          heroHeadline: tr('দ্রুত ও সহজ ডেলিভারি পরিচালনা', 'Fast, simple delivery tracking'),
          heroSub: tr(
            'আপনার নামে আসা অর্ডার দেখুন, ম্যাপে ঠিকানা খুঁজুন এবং ক্যাশ বুঝিয়ে দেওয়ার হিসাব রাখুন।',
            'View assigned deliveries, navigate with maps, and track your cash handovers cleanly.'
          ),
          metaLine: [
            tr('অ্যাসাইন অর্ডার', 'Assigned Orders'),
            tr('ম্যাপ ও কল', 'Map & Call'),
            tr('ক্যাশ হিসাব', 'Cash Handover'),
          ],
          badgeText: tr('ডেলিভারি রাইডার', 'Delivery Rider'),
          BadgeIcon: Truck,
        }
      : {
          heroBg: 'bg-[#075E54]',
          primaryBtn: 'bg-[#075E54] hover:bg-[#064e46]',
          accentBtn: 'bg-[#128C7E] hover:bg-[#0e7468]',
          badgeBg: 'bg-[#E8F5E9] text-[#075E54]',
          iconSrc: '/pwa-192x192.png',
          brandTitle: tr('সবজিওয়ালা', 'Sobjiwala'),
          heroHeadline: tr('সকালের তাজা সবজি, এখন আপনার হাতের মুঠোয়', 'Fresh morning groceries, delivered to your door'),
          heroSub: tr(
            'আজকের সঠিক দাম দেখুন, পরিমাণ বাছাই করুন এবং সরাসরি দরজায় ডেলিভারি পান। কম ইন্টারনেটেও দ্রুত চলে।',
            'Check live daily prices, pick exact quantities, and get doorstep delivery—fast even on slow connections.'
          ),
          metaLine: [
            tr('তাজা দেশি সবজি', 'Fresh Local Produce'),
            tr('ক্যাশ অন ডেলিভারি', 'Cash on Delivery'),
            tr('রিয়েল-টাইম দাম', 'Live Prices'),
          ],
          badgeText: tr('কাস্টমার অ্যাপ', 'Customer App'),
          BadgeIcon: ShoppingBasket,
        };

  const BadgeIcon = portalTheme.BadgeIcon;

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col lg:flex-row">
      {/* Left Hero Panel — unique per app portal */}
      <div className={`relative lg:w-[54%] ${portalTheme.heroBg} overflow-hidden flex flex-col justify-between min-h-[220px] lg:min-h-screen`}>
        {portal === 'customer' ? (
          <>
            <img
              src={HERO_BANNER_IMAGE}
              alt={tr('তাজা সবজির ঝুড়ি', 'Basket of fresh vegetables')}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#075E54]/95 via-[#075E54]/55 to-[#075E54]/25 lg:bg-gradient-to-r lg:from-[#075E54]/92 lg:via-[#075E54]/60 lg:to-transparent" />
          </>
        ) : portal === 'rider' ? (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0e7468] via-[#128C7E] to-[#075E54]" />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#062421] via-[#0B3D38] to-[#075E54]" />
        )}

        <div className="relative z-10 p-6 lg:p-12 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={portalTheme.iconSrc}
              alt={portalTheme.brandTitle}
              className="w-11 h-11 rounded-2xl border border-white/30 shadow-sm shrink-0"
            />
            <span className="text-2xl font-bold text-white tracking-tight">{portalTheme.brandTitle}</span>
          </div>
          <LanguageToggle variant="header" className="lg:hidden" />
        </div>

        <div className="relative z-10 p-6 lg:p-12 pb-8 lg:pb-14 max-w-xl space-y-3">
          <h1 className="text-3xl lg:text-5xl font-bold text-white leading-tight [text-wrap:balance]">
            {portalTheme.heroHeadline}
          </h1>
          <p className="text-base lg:text-lg text-white/90 leading-relaxed">
            {portalTheme.heroSub}
          </p>
          <div className="hidden lg:flex items-center gap-4 pt-3 text-sm text-white/85">
            <span>{portalTheme.metaLine[0]}</span>
            <span aria-hidden="true">·</span>
            <span>{portalTheme.metaLine[1]}</span>
            <span aria-hidden="true">·</span>
            <span>{portalTheme.metaLine[2]}</span>
          </div>
        </div>
      </div>

      {/* Right Auth Form Panel — strictly single-purpose for the active app */}
      <div className="flex-1 flex flex-col items-center justify-center p-5 sm:p-8 lg:p-12 -mt-6 lg:mt-0 relative z-20 gap-4">
        <div className="hidden lg:flex w-full max-w-md justify-end">
          <LanguageToggle variant="light" />
        </div>
        <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          {/* 3-Role Switcher (Customer / Rider / Admin) for preview & browser access */}
          {showRoleSwitcher ? (
            <div
              role="tablist"
              aria-label={tr('অ্যাকাউন্টের ধরন বেছে নিন', 'Choose account type')}
              className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-[#F0F2F5] border border-slate-200/80"
            >
              {(
                [
                  { key: 'customer' as const, label: tr('কাস্টমার', 'Customer'), Icon: ShoppingBasket, activeCls: 'bg-[#075E54] text-white shadow-sm' },
                  { key: 'rider' as const, label: tr('রাইডার', 'Rider'), Icon: Truck, activeCls: 'bg-[#128C7E] text-white shadow-sm' },
                  { key: 'admin' as const, label: tr('অ্যাডমিন', 'Admin'), Icon: ShieldCheck, activeCls: 'bg-[#0B3D38] text-white shadow-sm' },
                ] as const
              ).map(({ key, label, Icon, activeCls }) => {
                const active =
                  key === 'customer'
                    ? effectiveMode === 'customer_login' || effectiveMode === 'customer_register'
                    : key === 'rider'
                    ? effectiveMode === 'rider_login'
                    : effectiveMode === 'admin_login';
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => switchRole(key)}
                    className={`min-h-[42px] px-2 rounded-xl text-xs sm:text-[13px] font-bold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                      active ? activeCls : 'text-[#54656F] hover:text-[#111B21] hover:bg-white/70'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold ${portalTheme.badgeBg}`}>
                <BadgeIcon className="w-4 h-4 shrink-0" />
                {portalTheme.badgeText}
              </span>
            </div>
          )}

          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-[#111B21]">
              {effectiveMode === 'customer_login' && tr('লগইন করুন', 'Sign In')}
              {effectiveMode === 'customer_register' && tr('নতুন অ্যাকাউন্ট খুলুন', 'Create Account')}
              {effectiveMode === 'rider_login' && tr('রাইডার লগইন', 'Rider Sign In')}
              {effectiveMode === 'admin_login' && tr('অ্যাডমিন লগইন', 'Admin Sign In')}
              {effectiveMode === 'reset' && tr('পাসওয়ার্ড রিসেট করুন', 'Reset Password')}
              {effectiveMode === 'new_password' && tr('নতুন পাসওয়ার্ড সেট করুন', 'Set New Password')}
            </h2>
            <p className="text-sm text-[#54656F]">
              {effectiveMode === 'customer_login' &&
                tr('আপনার মোবাইল নম্বর ও পাসওয়ার্ড দিয়ে প্রবেশ করুন।', 'Enter your mobile number and password to continue.')}
              {effectiveMode === 'customer_register' &&
                tr('শুধু নাম, মোবাইল নম্বর ও পাসওয়ার্ড দিন।', 'Just enter your name, mobile number, and password.')}
              {effectiveMode === 'rider_login' &&
                tr('অনুমোদিত ডেলিভারি রাইডারের মোবাইল নম্বর ও পাসওয়ার্ড দিন।', 'Use your registered delivery rider mobile number and password.')}
              {effectiveMode === 'admin_login' &&
                tr('শুধুমাত্র অনুমোদিত দোকানদার ও কর্মচারীদের জন্য।', 'For authorized shop owners and staff only.')}
              {effectiveMode === 'reset' &&
                tr('নিবন্ধিত ইমেইল ঠিকানা দিলে রিসেট লিংক পাঠানো হবে।', 'Enter your registered email to receive a reset link.')}
              {effectiveMode === 'new_password' &&
                tr('কমপক্ষে ৬ অক্ষরের নতুন একটি পাসওয়ার্ড দিন।', 'Choose a new password with at least 6 characters.')}
            </p>
          </div>

          {/* Instant Google Sign-in */}
          {effectiveMode !== 'new_password' && (
            <>
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={busy}
                className={`w-full min-h-[50px] px-4 py-3 rounded-2xl ${portalTheme.primaryBtn} text-white font-semibold flex items-center justify-center gap-2.5 transition-colors active:scale-[0.99] disabled:opacity-60`}
              >
                <svg className="w-5 h-5 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                {tr('গুগল দিয়ে দ্রুত প্রবেশ করুন', 'Continue with Google')}
              </button>

              <div className="flex items-center gap-3 text-xs text-[#54656F]">
                <div className="h-px bg-slate-200 flex-1" />
                <span>
                  {effectiveMode === 'admin_login'
                    ? tr('অথবা আইডি ও পাসওয়ার্ড', 'or email & password')
                    : tr('অথবা মোবাইল / ইমেইল', 'or mobile / email')}
                </span>
                <div className="h-px bg-slate-200 flex-1" />
              </div>
            </>
          )}

          {(error || authWarning) && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-red-50 border border-red-300 text-red-900 text-sm leading-snug flex items-start gap-2.5"
            >
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold text-red-800">{tr('লগইন করা যায়নি — সতর্কতা', 'Sign-in Warning')}</p>
                <p>{error || authWarning}</p>
              </div>
            </div>
          )}

          {info && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm leading-snug">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {effectiveMode === 'customer_register' && (
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#111B21]">{tr('আপনার নাম', 'Your Name')}</label>
                <div className="relative">
                  <UserIcon className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={tr('যেমন: করিম মিয়া', 'e.g., Karim Mia')}
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
                  />
                </div>
              </div>
            )}

            {(effectiveMode === 'customer_login' || effectiveMode === 'rider_login') && (
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#111B21]">
                  {effectiveMode === 'rider_login'
                    ? tr('রাইডার মোবাইল নম্বর', 'Rider Mobile Number')
                    : tr('মোবাইল নম্বর', 'Mobile Number')}{' '}
                  <span className="text-xs font-normal text-[#54656F]">{tr('(বা ইমেইল)', '(or email)')}</span>
                </label>
                <div className="relative">
                  {identifier.includes('@') ? (
                    <Mail className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  ) : (
                    <Phone className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  )}
                  <input
                    type="text"
                    autoCapitalize="none"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="017xxxxxxxx"
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
                  />
                </div>
              </div>
            )}

            {effectiveMode === 'customer_register' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-[#111B21]">{tr('মোবাইল নম্বর', 'Mobile Number')}</label>
                  <div className="relative">
                    <Phone className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="017xxxxxxxx"
                      className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl border border-slate-300 text-base tabular-nums focus:border-[#128C7E]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-center justify-between text-sm font-semibold text-[#111B21]">
                    <span className="flex items-center gap-1.5">
                      <Gift className="w-4 h-4 text-[#075E54]" />
                      {tr('রেফারেল কোড', 'Referral Code')}
                    </span>
                    <span className="text-xs font-normal text-[#54656F]">{tr('(ঐচ্ছিক)', '(optional)')}</span>
                  </label>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => {
                      const val = normalizeReferralCode(e.target.value);
                      setReferralCode(val);
                      savePendingReferralCode(val);
                    }}
                    placeholder="SOB-XXXXXX"
                    className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 bg-[#F6F8F7] text-sm font-bold tracking-wider uppercase focus:border-[#128C7E]"
                  />
                  {referralCode.length >= 4 && (
                    <p className="text-[11px] font-semibold text-[#075E54]">
                      {tr(
                        'রেফারেল কোড যুক্ত হয়েছে! প্রথম অর্ডার ডেলিভারি সম্পন্ন হলেই শর্ত সাপেক্ষে বোনাস পয়েন্ট যুক্ত হবে।',
                        'Referral code applied! Bonus points unlock after your first delivered order.'
                      )}
                    </p>
                  )}
                </div>
              </div>
            )}

            {(effectiveMode === 'admin_login' || effectiveMode === 'reset') && (
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#111B21]">
                  {effectiveMode === 'admin_login'
                    ? tr('অ্যাডমিন ইমেইল আইডি', 'Admin Email')
                    : tr('নিবন্ধিত ইমেইল ঠিকানা', 'Registered Email')}
                </label>
                <div className="relative">
                  <Mail className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={effectiveMode === 'admin_login' ? 'admin@example.com' : 'you@gmail.com'}
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
                  />
                </div>
                {effectiveMode === 'reset' && (
                  <p className="text-xs text-[#54656F]">
                    {tr(
                      'মোবাইল নম্বর দিয়ে খোলা অ্যাকাউন্টের পাসওয়ার্ড ভুলে গেলে দোকানদারের সাথে যোগাযোগ করুন।',
                      'Forgot password for a phone-number account? Please contact the shop.'
                    )}
                  </p>
                )}
              </div>
            )}

            {effectiveMode !== 'reset' && (
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#111B21]">
                  {effectiveMode === 'new_password' ? tr('নতুন পাসওয়ার্ড', 'New Password') : tr('পাসওয়ার্ড', 'Password')}
                </label>
                <div className="relative">
                  <Lock className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr('কমপক্ষে ৬ অক্ষর', 'At least 6 characters')}
                    className="w-full min-h-[48px] pl-11 pr-12 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? tr('পাসওয়ার্ড লুকান', 'Hide password') : tr('পাসওয়ার্ড দেখুন', 'Show password')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#54656F] hover:text-[#111B21]"
                  >
                    {showPass ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
            )}

            {effectiveMode === 'new_password' && (
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-[#111B21]">
                  {tr('নতুন পাসওয়ার্ড আবার লিখুন', 'Confirm New Password')}
                </label>
                <div className="relative">
                  <Lock className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={tr('একই পাসওয়ার্ড আবার দিন', 'Re-enter the same password')}
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className={`w-full min-h-[50px] rounded-2xl ${portalTheme.accentBtn} text-white text-base font-semibold transition-colors active:scale-[0.99] disabled:opacity-60`}
            >
              {busy
                ? tr('অপেক্ষা করুন...', 'Please wait...')
                : effectiveMode === 'customer_login'
                ? tr('লগইন করুন', 'Sign In')
                : effectiveMode === 'rider_login'
                ? tr('রাইডার প্যানেলে প্রবেশ করুন', 'Sign In as Rider')
                : effectiveMode === 'customer_register'
                ? tr('অ্যাকাউন্ট তৈরি করুন', 'Create Account')
                : effectiveMode === 'admin_login'
                ? tr('অ্যাডমিন প্যানেলে প্রবেশ করুন', 'Sign In as Admin')
                : effectiveMode === 'new_password'
                ? tr('পাসওয়ার্ড আপডেট করুন', 'Update Password')
                : tr('রিসেট লিংক পাঠান', 'Send Reset Link')}
            </button>
          </form>

          {/* Secondary actions */}
          <div className="space-y-3 text-center text-sm">
            {effectiveMode === 'customer_login' && (
              <>
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError('');
                    }}
                    className="text-[#128C7E] font-medium hover:underline flex items-center gap-1"
                  >
                    <KeyRound className="w-4 h-4" />
                    {tr('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot password?')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('customer_register');
                      setError('');
                    }}
                    className="text-[#075E54] font-semibold hover:underline"
                  >
                    {tr('নতুন রেজিস্ট্রেশন', 'Sign up')}
                  </button>
                </div>
                <p className="text-xs text-[#54656F] pt-2 border-t border-slate-100">
                  {tr('OTP (এসএমএস কোড) লগইন শীঘ্রই আসছে', 'OTP (SMS code) sign-in coming soon')}
                </p>
              </>
            )}

            {effectiveMode === 'customer_register' && (
              <button
                type="button"
                onClick={() => {
                  setMode('customer_login');
                  setError('');
                }}
                className="text-[#075E54] font-semibold hover:underline"
              >
                {tr('আগেই অ্যাকাউন্ট আছে? লগইন করুন', 'Already have an account? Sign in')}
              </button>
            )}

            {effectiveMode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setMode('customer_login');
                  setError('');
                }}
                className="text-[#075E54] font-semibold hover:underline"
              >
                {tr('লগইন স্ক্রিনে ফিরে যান', 'Back to sign in')}
              </button>
            )}

            {effectiveMode === 'new_password' && (
              <button
                type="button"
                onClick={dismissPasswordRecovery}
                className="text-[#075E54] font-semibold hover:underline"
              >
                {tr('এখন নয়, সরাসরি অ্যাপে প্রবেশ করুন', 'Skip for now')}
              </button>
            )}

            {effectiveMode === 'rider_login' && (
              <p className="text-xs text-[#54656F] leading-relaxed">
                {tr(
                  'দোকানদার অ্যাডমিন প্যানেল থেকে রাইডারের নম্বর যোগ করলে সেই নম্বর দিয়েই এখানে লগইন করা যাবে।',
                  'Once the admin adds your number as a rider, you can sign in here with it.'
                )}
              </p>
            )}

            {effectiveMode === 'admin_login' && (
              <p className="text-xs text-[#54656F] leading-relaxed">
                {tr(
                  'নিরাপত্তার জন্য অ্যাপ থেকে অ্যাডমিন অ্যাকাউন্ট খোলা যায় না। নতুন কর্মচারী যোগ করতে মূল অ্যাডমিন সেটিংস ব্যবহার করুন।',
                  'Admin accounts cannot be created from the app. Use the main admin settings to add staff.'
                )}
              </p>
            )}
          </div>
        </div>

        {/* One-Click Install App Card */}
        <div className="w-full max-w-md">
          <PWAInstallButton
            portal={
              effectiveMode === 'admin_login'
                ? 'admin'
                : effectiveMode === 'rider_login'
                ? 'rider'
                : 'customer'
            }
            variant="card"
          />
        </div>
      </div>
    </div>
  );
};
