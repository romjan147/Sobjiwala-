import { getPortalUrl } from './appRoute';

const PENDING_REF_KEY = 'sobjiwala_pending_referral_code_v1';
const DEVICE_ID_KEY = 'sobjiwala_device_fingerprint_v1';

/** Clean user-typed or URL referral code into normalized uppercase format */
export function normalizeReferralCode(raw?: string | null): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

/** Generate & persist a stable per-browser device token used for anti-fraud checks */
export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.length >= 12) return existing;

    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    const next = `dev_${randomPart}`;
    window.localStorage.setItem(DEVICE_ID_KEY, next);
    return next;
  } catch {
    return '';
  }
}

/** Read `?ref=...` from current URL and persist it across navigation/OAuth redirects */
export function captureReferralCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('ref') || params.get('referral') || '';
    const code = normalizeReferralCode(raw);
    if (code.length >= 4) {
      window.localStorage.setItem(PENDING_REF_KEY, code);
      return code;
    }
  } catch {
    // Ignore storage/URL parsing errors
  }
  return getPendingReferralCode();
}

export function getPendingReferralCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    return normalizeReferralCode(window.localStorage.getItem(PENDING_REF_KEY));
  } catch {
    return '';
  }
}

export function savePendingReferralCode(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = normalizeReferralCode(code);
    if (clean.length >= 4) {
      window.localStorage.setItem(PENDING_REF_KEY, clean);
    } else {
      window.localStorage.removeItem(PENDING_REF_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearPendingReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PENDING_REF_KEY);
  } catch {
    // Ignore storage errors
  }
}

/** Build shareable customer invite URL containing `?ref=CODE` */
export function buildReferralShareUrl(code: string): string {
  const clean = normalizeReferralCode(code);
  const base = getPortalUrl('customer');
  if (!clean) return base;
  try {
    const u = new URL(base);
    u.searchParams.set('ref', clean);
    return u.toString();
  } catch {
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}ref=${encodeURIComponent(clean)}`;
  }
}

export function buildReferralShareMessage(opts: {
  code: string;
  shopName: string;
  referrerPoints: number;
  refereeBonusEnabled: boolean;
  refereePoints: number;
  minOrderAmount: number;
  isEn?: boolean;
}): string {
  const url = buildReferralShareUrl(opts.code);
  const cleanShop = (opts.shopName || 'সবজিওয়ালা').trim();
  if (opts.isEn) {
    const bonusLine =
      opts.refereeBonusEnabled && opts.refereePoints > 0
        ? `Register with my code and get ${opts.refereePoints} bonus points after your first delivered order (min ৳${opts.minOrderAmount}).`
        : `Register with my link and place your first order (min ৳${opts.minOrderAmount}).`;
    return `Shop fresh daily groceries at ${cleanShop}! ${bonusLine}\n\nReferral Code: ${opts.code}\nJoin here: ${url}`;
  }
  const bonusLine =
    opts.refereeBonusEnabled && opts.refereePoints > 0
      ? `আমার রেফারেল কোড দিয়ে সাইনআপ করে কমপক্ষে ৳${opts.minOrderAmount} টাকার প্রথম অর্ডার ডেলিভারি নিলেই আপনিও পাবেন ${opts.refereePoints} বোনাস পয়েন্ট!`
      : `আমার রেফারেল লিংক দিয়ে সহজেই সাইনআপ করে বাজার করুন (ন্যূনতম অর্ডার ৳${opts.minOrderAmount})।`;
  return `${cleanShop} থেকে তাজা সবজি, মাছ, মাংস ও ফল অর্ডার করুন ঘরে বসে! ${bonusLine}\n\nরেফারেল কোড: ${opts.code}\nলিংক: ${url}`;
}

export function buildReferralWhatsAppLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildMessengerShareLink(url: string): string {
  return `fb-messenger://share/?link=${encodeURIComponent(url)}`;
}

/** Fallback local referral code preview when DB column isn't migrated yet */
export function deriveFallbackReferralCode(userId?: string | null): string {
  if (!userId) return '';
  const cleaned = userId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  return cleaned ? `SOB-${cleaned}` : '';
}
