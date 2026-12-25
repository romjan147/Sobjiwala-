import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  isSchemaMissingError,
  mapProfileRow,
  supabase,
} from '../lib/supabase';
import type { AppUser, UserRole } from '../types';
import { cleanPhoneDigits, toBdE164Phone } from '../utils/bengali';
import { getSavedLang } from './LanguageContext';
import {
  captureReferralCodeFromUrl,
  clearPendingReferralCode,
  getOrCreateDeviceId,
  getPendingReferralCode,
  normalizeReferralCode,
  savePendingReferralCode,
} from '../utils/referral';

interface AuthContextValue {
  firebaseUser: SupabaseUser | null;
  profile: AppUser | null;
  authReady: boolean;
  isAdmin: boolean;
  isRider: boolean;
  schemaMissing: boolean;
  passwordRecoveryMode: boolean;
  authWarning: string;
  clearAuthWarning: () => void;
  loginWithGoogle: (expectedRole?: UserRole) => Promise<void>;
  loginCustomerPhone: (emailOrPhone: string, password: string) => Promise<void>;
  loginRider: (emailOrPhone: string, password: string) => Promise<void>;
  registerCustomerPhone: (
    name: string,
    emailOrPhone: string,
    password: string,
    referralCode?: string
  ) => Promise<void>;
  loginAdminEmail: (email: string, password: string) => Promise<void>;
  requestPasswordReset: (emailOrPhone: string) => Promise<void>;
  updatePasswordAfterReset: (newPassword: string) => Promise<void>;
  dismissPasswordRecovery: () => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateOwnProfile: (name: string, phone: string) => Promise<void>;
  updateOwnAvatar: (avatarUrl: string) => Promise<{ syncedToDb: boolean }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PENDING_OAUTH_ROLE_KEY = 'sobjiwala_pending_oauth_role';
const AVATAR_STORAGE_PREFIX = 'sobjiwala_avatar_v1_';

function readLocalAvatar(userId: string): string {
  try {
    return localStorage.getItem(`${AVATAR_STORAGE_PREFIX}${userId}`) || '';
  } catch {
    return '';
  }
}

function writeLocalAvatar(userId: string, dataUrl: string): void {
  try {
    if (dataUrl) {
      localStorage.setItem(`${AVATAR_STORAGE_PREFIX}${userId}`, dataUrl);
    } else {
      localStorage.removeItem(`${AVATAR_STORAGE_PREFIX}${userId}`);
    }
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

function isMissingAvatarColumnError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  const msg = (e.message || '').toLowerCase();
  return (
    e.code === '42703' ||
    e.code === 'PGRST204' ||
    msg.includes('avatar_url')
  );
}

const ROLE_TAB_LABELS_BN: Record<UserRole, string> = {
  customer: 'কাস্টমার',
  rider: 'রাইডার',
  admin: 'অ্যাডমিন',
};

const ROLE_TAB_LABELS_EN: Record<UserRole, string> = {
  customer: 'Customer',
  rider: 'Rider',
  admin: 'Admin',
};

function getRoleMismatchMessage(expected: UserRole, actual: UserRole): string {
  const isEn = getSavedLang() === 'en';
  const actualLabel = isEn ? ROLE_TAB_LABELS_EN[actual] : ROLE_TAB_LABELS_BN[actual];
  const expectedLabel = isEn ? ROLE_TAB_LABELS_EN[expected] : ROLE_TAB_LABELS_BN[expected];
  if (isEn) {
    if (expected === 'customer') {
      return `Wrong panel! This account is registered as a ${actualLabel} account — you cannot sign in on the Customer tab. Please use the "${actualLabel}" tab above.`;
    }
    if (expected === 'rider') {
      if (actual === 'admin') {
        return 'Wrong panel! This is an Admin account — you cannot sign in on the Rider tab. Please use the "Admin" tab above.';
      }
      return 'Wrong panel or ID! This account is not registered as a rider. Customers should use the "Customer" tab above, or ask the shop admin to add you as a rider.';
    }
    return `Wrong panel! This account is not registered as ${expectedLabel} (it is a ${actualLabel} account). Please use the "${actualLabel}" tab above.`;
  }
  if (expected === 'customer') {
    return `ভুল প্যানেল! এই আইডিটি একটি ${actualLabel} অ্যাকাউন্ট — কাস্টমার অংশে লগইন করা যাবে না। অনুগ্রহ করে উপরের "${actualLabel}" ট্যাব থেকে লগইন করুন।`;
  }
  if (expected === 'rider') {
    if (actual === 'admin') {
      return 'ভুল প্যানেল! এই আইডিটি একটি অ্যাডমিন অ্যাকাউন্ট — রাইডার অংশে লগইন করা যাবে না। অনুগ্রহ করে উপরের "অ্যাডমিন" ট্যাব থেকে লগইন করুন।';
    }
    return 'ভুল প্যানেল বা আইডি! এই অ্যাকাউন্টটি রাইডার হিসেবে নিবন্ধিত নয়। কাস্টমার হলে উপরের "কাস্টমার" ট্যাব থেকে লগইন করুন, অথবা দোকানদারকে রাইডার তালিকায় আপনার নম্বর যোগ করতে বলুন।';
  }
  return `ভুল প্যানেল! এই আইডিটি ${expectedLabel} হিসেবে নিবন্ধিত নয় (এটি ${actualLabel} অ্যাকাউন্ট)। অনুগ্রহ করে উপরের "${actualLabel}" ট্যাব থেকে লগইন করুন।`;
}

async function resolveRole(user: SupabaseUser): Promise<UserRole> {
  const email = user.email?.toLowerCase() ?? '';
  if (email && email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return 'admin';
  }

  try {
    const { data: prof } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (prof?.role === 'admin') return 'admin';
    if (prof?.role === 'rider') return 'rider';
  } catch {
    // Ignore if table not yet created
  }

  if (email) {
    try {
      const { data: adminRow } = await supabase
        .from('admin_emails')
        .select('email')
        .eq('email', email)
        .maybeSingle();
      if (adminRow?.email) return 'admin';
    } catch {
      // Ignore
    }
  }

  // Fallback check against active riders allowlist
  try {
    const userPhoneTail = cleanPhoneDigits(
      (user.phone || (user.user_metadata?.phone as string | undefined) || '')
    ).slice(-10);
    const { data: riders } = await supabase
      .from('riders')
      .select('user_id, phone, email, is_active')
      .eq('is_active', true);
    if (Array.isArray(riders)) {
      const matched = riders.some((r) => {
        if (r.user_id && r.user_id === user.id) return true;
        if (userPhoneTail && cleanPhoneDigits(String(r.phone || '')).slice(-10) === userPhoneTail) {
          return true;
        }
        if (email && r.email && String(r.email).toLowerCase() === email) return true;
        return false;
      });
      if (matched) return 'rider';
    }
  } catch {
    // Ignore if riders table migration hasn't been run yet
  }

  return 'customer';
}

function mapSupabaseAuthError(err: unknown): string {
  const isEn = getSavedLang() === 'en';
  const msg = String((err as { message?: string })?.message ?? '').toLowerCase();
  if (msg.includes('invalid login credentials')) {
    return isEn
      ? 'Invalid mobile number/email or password. Please try again.'
      : 'নম্বর/আইডি অথবা পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করুন।';
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return isEn
      ? 'An account already exists with this mobile number or email. Please sign in.'
      : 'এই মোবাইল নম্বর বা ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে। লগইন করুন।';
  }
  if (msg.includes('email not confirmed')) {
    return isEn
      ? 'Email confirmation is enabled. Disable "Confirm email" in Supabase Dashboard → Authentication → Providers → Email for instant sign-in.'
      : 'ইমেইল নিশ্চিতকরণ চালু আছে। দ্রুত লগইনের জন্য Supabase Dashboard → Authentication → Providers → Email থেকে "Confirm email" বন্ধ করুন।';
  }
  if (msg.includes('provider is not enabled') || msg.includes('unsupported provider')) {
    return isEn
      ? 'This sign-in method is not enabled yet in Supabase Dashboard → Authentication → Providers.'
      : 'এই লগইন পদ্ধতিটি Supabase Dashboard → Authentication → Providers থেকে এখনও চালু করা হয়নি।';
  }
  if (msg.includes('phone') && msg.includes('disabled')) {
    return isEn
      ? 'Phone provider is not enabled yet in Supabase. Enable it under Dashboard → Authentication → Providers → Phone.'
      : 'Supabase-এ Phone প্রোভাইডার এখনও চালু করা হয়নি। Dashboard → Authentication → Providers → Phone অন করুন।';
  }
  if (
    msg.includes('email_address_invalid') ||
    (msg.includes('email address') && msg.includes('invalid'))
  ) {
    return isEn
      ? 'This email was rejected by Supabase. Please enter a valid email address or register with your mobile number.'
      : 'এই ইমেইলটি Supabase গ্রহণ করেনি। অনুগ্রহ করে একটি আসল ইমেইল ঠিকানা দিন অথবা মোবাইল নম্বর দিয়ে রেজিস্টার করুন।';
  }
  if (msg.includes('password should be at least')) {
    return isEn
      ? 'Password must be at least 6 characters.'
      : 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
  }
  if (msg.includes('rate limit') || msg.includes('too many requests')) {
    return isEn
      ? 'Too many attempts. Please wait a moment and try again.'
      : 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return isEn
      ? 'No internet connection or unable to reach Supabase.'
      : 'ইন্টারনেট সংযোগ নেই বা Supabase-এ পৌঁছানো যাচ্ছে না।';
  }
  return (err as Error)?.message || (isEn ? 'Sign-in failed. Please try again.' : 'লগইন করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [profile, setProfile] = useState<AppUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [authWarning, setAuthWarning] = useState('');
  const validatingLoginRef = useRef(false);

  const clearAuthWarning = useCallback(() => {
    setAuthWarning('');
  }, []);

  const syncReferralAndDevice = useCallback(
    async (explicitCode?: string) => {
      const deviceId = getOrCreateDeviceId();
      try {
        if (deviceId) {
          await supabase.rpc('save_device_fingerprint', { p_device_id: deviceId });
        }
      } catch {
        // Ignore if phase 3 migration hasn't been executed yet
      }

      const code = normalizeReferralCode(explicitCode || getPendingReferralCode());
      if (!code) return;

      try {
        const { error } = await supabase.rpc('register_referral_attribution', {
          p_referral_code: code,
          p_device_id: deviceId,
        });
        if (!error) {
          clearPendingReferralCode();
        }
      } catch {
        // Ignore if migration hasn't been executed yet
      }
    },
    []
  );

  const loadOrCreateProfile = useCallback(
    async (sbUser: SupabaseUser, fallbackName?: string, fallbackPhone?: string) => {
      const derivedPhone =
        fallbackPhone ||
        (sbUser.user_metadata?.phone as string | undefined) ||
        (sbUser.phone ? cleanPhoneDigits(sbUser.phone) : '') ||
        (sbUser.email?.endsWith('@sobjiwala.app')
          ? sbUser.email.replace('@sobjiwala.app', '')
          : '');
      const derivedName =
        fallbackName ||
        (sbUser.user_metadata?.name as string | undefined) ||
        (sbUser.user_metadata?.full_name as string | undefined) ||
        'কাস্টমার';

      const role = await resolveRole(sbUser);

      const { data: existing, error: selectErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', sbUser.id)
        .maybeSingle();

      if (selectErr) {
        if (isSchemaMissingError(selectErr)) {
          setSchemaMissing(true);
        }
        // Fallback in-memory profile so UI stays informative
        setProfile({
          id: sbUser.id,
          name: derivedName,
          phone: derivedPhone,
          email: sbUser.email || '',
          role,
        });
        return;
      }

      setSchemaMissing(false);

      const fallbackAvatar =
        readLocalAvatar(sbUser.id) ||
        String(sbUser.user_metadata?.avatar_url || sbUser.user_metadata?.picture || '');

      if (existing) {
        const mapped = mapProfileRow(existing as Record<string, unknown>);
        setProfile({
          ...mapped,
          avatarUrl: mapped.avatarUrl || fallbackAvatar,
          role: role === 'admin' ? 'admin' : role === 'rider' ? 'rider' : mapped.role,
        });
        return;
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('profiles')
        .insert({
          id: sbUser.id,
          name: derivedName,
          phone: derivedPhone,
          email: sbUser.email || '',
          role,
        })
        .select('*')
        .maybeSingle();

      if (!insertErr && inserted) {
        const mapped = mapProfileRow(inserted as Record<string, unknown>);
        setProfile({
          ...mapped,
          avatarUrl: mapped.avatarUrl || fallbackAvatar,
        });
      } else {
        setProfile({
          id: sbUser.id,
          name: derivedName,
          phone: derivedPhone,
          email: sbUser.email || '',
          role,
          avatarUrl: fallbackAvatar,
        });
      }
    },
    []
  );

  useEffect(() => {
    captureReferralCodeFromUrl();
    let mounted = true;

    const verifyAndApplySession = async (currentUser: SupabaseUser | null) => {
      if (!mounted) return;
      if (!currentUser) {
        setUser(null);
        setProfile(null);
        if (mounted) setAuthReady(true);
        return;
      }

      let pendingRole: UserRole | null = null;
      try {
        const saved = sessionStorage.getItem(PENDING_OAUTH_ROLE_KEY);
        if (saved === 'customer' || saved === 'rider' || saved === 'admin') {
          pendingRole = saved;
        }
        sessionStorage.removeItem(PENDING_OAUTH_ROLE_KEY);
      } catch {
        // Ignore storage errors
      }

      if (pendingRole) {
        validatingLoginRef.current = true;
        try {
          const actualRole = await resolveRole(currentUser);
          if (actualRole !== pendingRole) {
            await supabase.auth.signOut();
            if (!mounted) return;
            setUser(null);
            setProfile(null);
            setAuthWarning(getRoleMismatchMessage(pendingRole, actualRole));
            setAuthReady(true);
            return;
          }
          await loadOrCreateProfile(currentUser);
          if (pendingRole === 'customer') {
            void syncReferralAndDevice();
          }
          if (mounted) setUser(currentUser);
        } finally {
          validatingLoginRef.current = false;
        }
        if (mounted) setAuthReady(true);
        return;
      }

      await loadOrCreateProfile(currentUser);
      const pendingRef = getPendingReferralCode();
      if (pendingRef) {
        void syncReferralAndDevice(pendingRef);
      } else {
        const deviceId = getOrCreateDeviceId();
        if (deviceId) {
          void Promise.resolve(
            supabase.rpc('save_device_fingerprint', { p_device_id: deviceId })
          ).catch(() => {});
        }
      }
      if (mounted) {
        setUser(currentUser);
        setAuthReady(true);
      }
    };

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!mounted || validatingLoginRef.current) return;
      await verifyAndApplySession(session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
      }
      if (validatingLoginRef.current && event !== 'SIGNED_OUT') {
        return;
      }
      await verifyAndApplySession(session?.user ?? null);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadOrCreateProfile, syncReferralAndDevice]);

  const loginWithGoogle = async (expectedRole: UserRole = 'customer') => {
    setAuthWarning('');
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      });
      if (res.ok) {
        const authSettings = (await res.json()) as { external?: { google?: boolean } };
        if (authSettings?.external && authSettings.external.google === false) {
          throw new Error(
            'গুগল লগইন এখনও Supabase-এ চালু করা হয়নি (এ কারণেই Error 400 আসে)। এখন উপরের "অ্যাডমিন / দোকানদার" ট্যাব থেকে আপনার তৈরি করা ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন। অথবা গুগল চালু করতে Supabase Dashboard → Authentication → Providers → Google অন করুন।'
          );
        }
      }
    } catch (err) {
      if ((err as Error)?.message?.includes('Supabase-এ চালু করা হয়নি')) {
        throw err;
      }
    }

    try {
      sessionStorage.setItem(PENDING_OAUTH_ROLE_KEY, expectedRole);
    } catch {
      // Ignore storage errors
    }

    const currentPath =
      window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')
        ? '/admin'
        : window.location.pathname === '/rider' || window.location.pathname.startsWith('/rider/')
        ? '/rider'
        : '/customer';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}${currentPath}`,
      },
    });
    if (error) {
      try {
        sessionStorage.removeItem(PENDING_OAUTH_ROLE_KEY);
      } catch {
        // Ignore storage errors
      }
      throw new Error(mapSupabaseAuthError(error));
    }
  };

  const loginCustomerPhone = async (emailOrPhone: string, password: string) => {
    setAuthWarning('');
    const raw = emailOrPhone.trim();
    const isEmail = raw.includes('@');

    let authResult;
    let fallbackDigits = '';

    if (isEmail) {
      const authEmail = raw.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail)) {
        throw new Error('সঠিক ইমেইল ঠিকানা দিন (যেমন you@gmail.com)');
      }
    } else {
      const digits = cleanPhoneDigits(raw);
      if (digits.length < 10) {
        throw new Error('সঠিক মোবাইল নম্বর দিন (যেমন ০১৭xxxxxxxx)');
      }
      fallbackDigits = digits;
    }

    validatingLoginRef.current = true;
    try {
      authResult = isEmail
        ? await supabase.auth.signInWithPassword({ email: raw.toLowerCase(), password })
        : await supabase.auth.signInWithPassword({ phone: toBdE164Phone(fallbackDigits), password });

      if (authResult.error) throw new Error(mapSupabaseAuthError(authResult.error));
      if (authResult.data.user) {
        const role = await resolveRole(authResult.data.user);
        if (role !== 'customer') {
          await supabase.auth.signOut();
          setUser(null);
          setProfile(null);
          throw new Error(getRoleMismatchMessage('customer', role));
        }
        await loadOrCreateProfile(authResult.data.user, undefined, fallbackDigits || undefined);
        setUser(authResult.data.user);
      }
    } finally {
      validatingLoginRef.current = false;
    }
  };

  const loginRider = async (emailOrPhone: string, password: string) => {
    setAuthWarning('');
    const raw = emailOrPhone.trim();
    const isEmail = raw.includes('@');
    let fallbackDigits = '';

    if (isEmail) {
      const authEmail = raw.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail)) {
        throw new Error('সঠিক ইমেইল অথবা মোবাইল নম্বর দিন');
      }
    } else {
      const digits = cleanPhoneDigits(raw);
      if (digits.length < 10) {
        throw new Error('সঠিক মোবাইল নম্বর দিন (যেমন ০১৭xxxxxxxx)');
      }
      fallbackDigits = digits;
    }

    validatingLoginRef.current = true;
    try {
      const authResult = isEmail
        ? await supabase.auth.signInWithPassword({ email: raw.toLowerCase(), password })
        : await supabase.auth.signInWithPassword({ phone: toBdE164Phone(fallbackDigits), password });

      if (authResult.error) throw new Error(mapSupabaseAuthError(authResult.error));
      if (authResult.data.user) {
        const role = await resolveRole(authResult.data.user);
        if (role !== 'rider') {
          await supabase.auth.signOut();
          setUser(null);
          setProfile(null);
          throw new Error(getRoleMismatchMessage('rider', role));
        }
        await loadOrCreateProfile(authResult.data.user, undefined, fallbackDigits || undefined);
        setUser(authResult.data.user);
      }
    } finally {
      validatingLoginRef.current = false;
    }
  };

  const registerCustomerPhone = async (
    name: string,
    phoneInput: string,
    password: string,
    referralCode?: string
  ) => {
    const cleanName = name.trim();
    const digits = cleanPhoneDigits(phoneInput);
    const cleanRef = normalizeReferralCode(referralCode || getPendingReferralCode());
    if (cleanRef) {
      savePendingReferralCode(cleanRef);
    }

    if (cleanName.length < 2) throw new Error('আপনার নাম লিখুন');
    if (digits.length < 10 || digits.length > 13) {
      throw new Error('সঠিক মোবাইল নম্বর দিন (যেমন ০১৭xxxxxxxx)');
    }
    if (password.length < 6) throw new Error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে');

    let res: Response;
    try {
      res = await fetch(`${SUPABASE_URL}/functions/v1/rapid-endpoint`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          name: cleanName,
          phone: digits,
          password,
        }),
      });
    } catch {
      throw new Error(
        'রেজিস্ট্রেশন সার্ভারে পৌঁছানো যায়নি। ইন্টারনেট সংযোগ ও Supabase Edge Function "rapid-endpoint" চেক করুন।'
      );
    }

    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      phone?: string;
      error?: string;
      message?: string;
      code?: string;
    };

    if (!res.ok || payload.error) {
      if (res.status === 404 || payload.code === 'NOT_FOUND') {
        throw new Error(
          'Supabase-এ "rapid-endpoint" Edge Function পাওয়া যায়নি।'
        );
      }
      if (res.status === 401) {
        throw new Error(
          'Edge Function-এ Verify JWT চালু আছে। Supabase → Edge Functions → Settings থেকে Verify JWT বন্ধ করুন।'
        );
      }
      const rawErr = String(payload.error || payload.message || '');
      const msg = rawErr.toLowerCase();
      if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
        throw new Error('এই মোবাইল নম্বর দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে। লগইন করুন।');
      }
      throw new Error(rawErr || 'অ্যাকাউন্ট তৈরি করা যায়নি। আবার চেষ্টা করুন।');
    }

    const e164Phone = payload.phone || toBdE164Phone(digits);
    validatingLoginRef.current = true;
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        phone: e164Phone,
        password,
      });
      if (error) throw new Error(mapSupabaseAuthError(error));
      if (data.user) {
        const role = await resolveRole(data.user);
        if (role !== 'customer') {
          await supabase.auth.signOut();
          setUser(null);
          setProfile(null);
          throw new Error(getRoleMismatchMessage('customer', role));
        }
        await loadOrCreateProfile(data.user, cleanName, digits);
        if (cleanRef) {
          await syncReferralAndDevice(cleanRef);
        } else {
          void syncReferralAndDevice();
        }
        setUser(data.user);
      }
    } finally {
      validatingLoginRef.current = false;
    }
  };

  const loginAdminEmail = async (email: string, password: string) => {
    setAuthWarning('');
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) throw new Error('সঠিক অ্যাডমিন ইমেইল আইডি দিন');

    validatingLoginRef.current = true;
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) throw new Error(mapSupabaseAuthError(error));
      if (data.user) {
        const role = await resolveRole(data.user);
        if (role !== 'admin') {
          await supabase.auth.signOut();
          setUser(null);
          setProfile(null);
          throw new Error(getRoleMismatchMessage('admin', role));
        }
        await loadOrCreateProfile(data.user);
        setUser(data.user);
      }
    } finally {
      validatingLoginRef.current = false;
    }
  };

  const requestPasswordReset = async (emailOrPhone: string) => {
    const val = emailOrPhone.trim().toLowerCase();
    if (!val) throw new Error('আপনার নিবন্ধিত ইমেইল ঠিকানা দিন');
    if (!val.includes('@')) {
      throw new Error(
        'পাসওয়ার্ড রিসেটের লিংক শুধু ইমেইল অ্যাকাউন্টে পাঠানো যায়। মোবাইল নম্বর দিয়ে খোলা অ্যাকাউন্টের পাসওয়ার্ড ভুলে গেলে দোকানদারের সাথে যোগাযোগ করুন।'
      );
    }
    const { error } = await supabase.auth.resetPasswordForEmail(val, {
      redirectTo: window.location.origin,
    });
    if (error) throw new Error(mapSupabaseAuthError(error));
  };

  const updatePasswordAfterReset = async (newPassword: string) => {
    if (newPassword.length < 6) {
      throw new Error('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw new Error(mapSupabaseAuthError(error));
    setPasswordRecoveryMode(false);
  };

  const dismissPasswordRecovery = () => {
    setPasswordRecoveryMode(false);
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
  };

  const refreshProfile = async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      await loadOrCreateProfile(data.user);
    }
  };

  const updateOwnProfile = async (name: string, phone: string) => {
    if (!user || !profile) return;
    const cleanName = name.trim().slice(0, 100);
    const cleanPhone = cleanPhoneDigits(phone).slice(0, 20);
    if (!cleanName) throw new Error('নাম খালি রাখা যাবে না');

    const { error } = await supabase
      .from('profiles')
      .update({
        name: cleanName,
        phone: cleanPhone,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    if (error) throw new Error(error.message);
    setProfile({ ...profile, name: cleanName, phone: cleanPhone });
  };

  const updateOwnAvatar = async (avatarUrl: string): Promise<{ syncedToDb: boolean }> => {
    if (!user || !profile) {
      throw new Error('অ্যাকাউন্ট লোড হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    }

    const cleanAvatar = avatarUrl.trim();
    const { error } = await supabase
      .from('profiles')
      .update({
        avatar_url: cleanAvatar,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    if (error) {
      if (isMissingAvatarColumnError(error)) {
        writeLocalAvatar(user.id, cleanAvatar);
        setProfile({ ...profile, avatarUrl: cleanAvatar });
        return { syncedToDb: false };
      }
      throw new Error(error.message);
    }

    // Also mirror locally so cold loads feel instant before Supabase returns
    writeLocalAvatar(user.id, cleanAvatar);
    setProfile({ ...profile, avatarUrl: cleanAvatar });
    return { syncedToDb: true };
  };

  const isAdmin = profile?.role === 'admin';
  const isRider = profile?.role === 'rider';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser: user,
        profile,
        authReady,
        isAdmin,
        isRider,
        schemaMissing,
        passwordRecoveryMode,
        authWarning,
        clearAuthWarning,
        loginWithGoogle,
        loginCustomerPhone,
        loginRider,
        registerCustomerPhone,
        loginAdminEmail,
        requestPasswordReset,
        updatePasswordAfterReset,
        dismissPasswordRecovery,
        logout,
        refreshProfile,
        updateOwnProfile,
        updateOwnAvatar,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
