export type AppPortal = 'customer' | 'rider' | 'admin';

const PUBLIC_BASE_URL_STORAGE_KEY = 'sobjiwala_public_base_url';

export function detectAppPortal(pathname?: string, search?: string): AppPortal {
  const rawPath =
    typeof pathname === 'string'
      ? pathname
      : typeof window !== 'undefined'
      ? window.location.pathname
      : '/';
  const rawSearch =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined'
      ? window.location.search
      : '';

  const normalized = rawPath.toLowerCase().replace(/\/+$/, '') || '/';
  if (normalized === '/admin' || normalized.startsWith('/admin/')) {
    return 'admin';
  }
  if (normalized === '/rider' || normalized.startsWith('/rider/')) {
    return 'rider';
  }

  if (rawSearch) {
    try {
      const appParam = new URLSearchParams(rawSearch).get('app')?.toLowerCase().trim();
      if (appParam === 'admin') return 'admin';
      if (appParam === 'rider') return 'rider';
    } catch {
      // Ignore malformed query strings
    }
  }

  return 'customer';
}

export function getPortalPath(portal: AppPortal): string {
  if (portal === 'admin') return '/admin';
  if (portal === 'rider') return '/rider';
  return '/customer';
}

export function getSavedPublicBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(PUBLIC_BASE_URL_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function savePublicBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = url.trim().replace(/\/+$/, '');
    if (cleaned) {
      window.localStorage.setItem(PUBLIC_BASE_URL_STORAGE_KEY, cleaned);
    } else {
      window.localStorage.removeItem(PUBLIC_BASE_URL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function getDefaultPublicBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  const saved = getSavedPublicBaseUrl();
  if (saved) return saved;
  return window.location.origin.replace(/\/+$/, '');
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function getPortalUrl(portal: AppPortal, baseUrl?: string): string {
  const origin = normalizeBaseUrl(baseUrl ?? getDefaultPublicBaseUrl());
  const path = getPortalPath(portal);
  return path === '/' ? `${origin}/` : `${origin}${path}`;
}

export function isDevPreviewOrigin(origin?: string): boolean {
  const value = (origin ?? (typeof window !== 'undefined' ? window.location.origin : '')).toLowerCase();
  return value.includes('ais-dev-') || value.includes('localhost') || value.includes('127.0.0.1');
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}
