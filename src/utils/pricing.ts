import type {
  AreaZone,
  AreasConfig,
  ComboPackage,
  Product,
  ProductDiscountConfig,
  SavedAddress,
  ShopSettings,
} from '../types';

export interface EffectiveDiscount {
  hasDiscount: boolean;
  originalPrice: number;
  finalPrice: number;
  discountAmount: number;
  discountPercent: number;
  labelBn: string;
  labelEn: string;
  config: ProductDiscountConfig | null;
}

export type DiscountSchedulePhase = 'none' | 'scheduled' | 'active' | 'ended';

export interface DiscountScheduleState {
  phase: DiscountSchedulePhase;
  hasSchedule: boolean;
  remainingMs: number;
  formattedClock: string;
  startMs: number | null;
  endMs: number | null;
}

export function formatCountdownClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export function getDiscountScheduleState(
  settings: Pick<ShopSettings, 'discountEnabled' | 'discountStartAt' | 'discountEndAt'> | null | undefined,
  nowMs: number = Date.now()
): DiscountScheduleState {
  if (!settings || !settings.discountEnabled) {
    return { phase: 'none', hasSchedule: false, remainingMs: 0, formattedClock: '00:00:00', startMs: null, endMs: null };
  }
  const startRaw = settings.discountStartAt ? Date.parse(settings.discountStartAt) : NaN;
  const endRaw = settings.discountEndAt ? Date.parse(settings.discountEndAt) : NaN;
  const startMs = Number.isFinite(startRaw) ? startRaw : null;
  const endMs = Number.isFinite(endRaw) ? endRaw : null;

  if (startMs === null && endMs === null) {
    return { phase: 'none', hasSchedule: false, remainingMs: 0, formattedClock: '00:00:00', startMs: null, endMs: null };
  }
  if (startMs !== null && nowMs < startMs) {
    const rem = startMs - nowMs;
    return {
      phase: 'scheduled',
      hasSchedule: true,
      remainingMs: rem,
      formattedClock: formatCountdownClock(rem),
      startMs,
      endMs,
    };
  }
  if (endMs !== null && nowMs >= endMs) {
    return {
      phase: 'ended',
      hasSchedule: true,
      remainingMs: 0,
      formattedClock: '00:00:00',
      startMs,
      endMs,
    };
  }
  if (endMs !== null) {
    const rem = endMs - nowMs;
    return {
      phase: 'active',
      hasSchedule: true,
      remainingMs: rem,
      formattedClock: formatCountdownClock(rem),
      startMs,
      endMs,
    };
  }
  // Started with no end timer
  return {
    phase: 'active',
    hasSchedule: true,
    remainingMs: 0,
    formattedClock: '00:00:00',
    startMs,
    endMs: null,
  };
}

export function isAreaDiscountAllowed(
  areasConfig: AreasConfig | null | undefined,
  userId?: string | null
): boolean {
  if (!areasConfig || !Array.isArray(areasConfig.areas) || areasConfig.areas.length === 0) {
    return true;
  }
  if (!userId) {
    return Boolean(areasConfig.allowUnassignedDiscount);
  }
  const areaId = areasConfig.userAreaMap?.[userId];
  if (!areaId) {
    return Boolean(areasConfig.allowUnassignedDiscount);
  }
  const found = areasConfig.areas.find((a) => a.id === areaId);
  if (!found) {
    return Boolean(areasConfig.allowUnassignedDiscount);
  }
  return Boolean(found.discountEnabled);
}

export function isGlobalDiscountCurrentlyAllowed(
  settings:
    | Pick<
        ShopSettings,
        'discountEnabled' | 'discountStartAt' | 'discountEndAt' | 'areasConfig'
      >
    | null
    | undefined,
  opts?: { userId?: string | null; nowMs?: number; ignoreArea?: boolean }
): boolean {
  if (!settings || !settings.discountEnabled) return false;
  const sched = getDiscountScheduleState(settings, opts?.nowMs);
  if (sched.phase === 'scheduled' || sched.phase === 'ended') {
    return false;
  }
  if (!opts?.ignoreArea && !isAreaDiscountAllowed(settings.areasConfig, opts?.userId)) {
    return false;
  }
  return true;
}

export function getProductDiscount(
  product: Pick<Product, 'id' | 'price'>,
  settings:
    | (Pick<ShopSettings, 'discountEnabled' | 'productDiscounts'> &
        Partial<Pick<ShopSettings, 'discountStartAt' | 'discountEndAt' | 'areasConfig'>>)
    | null
    | undefined,
  opts?: { userId?: string | null; nowMs?: number; ignoreArea?: boolean; ignoreSchedule?: boolean }
): EffectiveDiscount {
  const originalPrice = Math.max(0, Number(product.price) || 0);
  const cfg = settings?.productDiscounts?.[product.id] ?? null;
  let globalOn = Boolean(settings?.discountEnabled ?? true);

  if (globalOn && settings && !opts?.ignoreSchedule) {
    const sched = getDiscountScheduleState(
      {
        discountEnabled: settings.discountEnabled,
        discountStartAt: settings.discountStartAt ?? null,
        discountEndAt: settings.discountEndAt ?? null,
      },
      opts?.nowMs
    );
    if (sched.phase === 'scheduled' || sched.phase === 'ended') {
      globalOn = false;
    }
  }
  if (globalOn && settings && !opts?.ignoreArea) {
    if (!isAreaDiscountAllowed(settings.areasConfig, opts?.userId)) {
      globalOn = false;
    }
  }

  if (!globalOn || !cfg || !cfg.enabled || originalPrice <= 0) {
    return {
      hasDiscount: false,
      originalPrice,
      finalPrice: originalPrice,
      discountAmount: 0,
      discountPercent: 0,
      labelBn: '',
      labelEn: '',
      config: cfg,
    };
  }

  const rawValue = Math.max(0, Number(cfg.value) || 0);
  let discountAmount = 0;

  if (cfg.type === 'percent') {
    const pct = Math.min(95, rawValue);
    discountAmount = Math.round((originalPrice * pct) / 100);
  } else {
    discountAmount = Math.min(Math.max(0, originalPrice - 1), Math.round(rawValue));
  }

  if (discountAmount <= 0) {
    return {
      hasDiscount: false,
      originalPrice,
      finalPrice: originalPrice,
      discountAmount: 0,
      discountPercent: 0,
      labelBn: '',
      labelEn: '',
      config: cfg,
    };
  }

  const finalPrice = Math.max(1, originalPrice - discountAmount);
  const actualAmount = originalPrice - finalPrice;
  const discountPercent = Math.round((actualAmount / originalPrice) * 100);

  const labelBn =
    cfg.type === 'percent'
      ? `${toBanglaDigits(Math.round(Math.min(95, rawValue)))}% ছাড়`
      : `৳${toBanglaDigits(actualAmount)} ছাড়`;
  const labelEn =
    cfg.type === 'percent'
      ? `${Math.round(Math.min(95, rawValue))}% OFF`
      : `৳${actualAmount} OFF`;

  return {
    hasDiscount: true,
    originalPrice,
    finalPrice,
    discountAmount: actualAmount,
    discountPercent,
    labelBn,
    labelEn,
    config: cfg,
  };
}

export function getEffectiveProductPrice(
  product: Pick<Product, 'id' | 'price'>,
  settings:
    | (Pick<ShopSettings, 'discountEnabled' | 'productDiscounts'> &
        Partial<Pick<ShopSettings, 'discountStartAt' | 'discountEndAt' | 'areasConfig'>>)
    | null
    | undefined,
  opts?: { userId?: string | null; nowMs?: number }
): number {
  return getProductDiscount(product, settings, opts).finalPrice;
}

export function getComboPricing(
  combo: ComboPackage,
  productMap: Map<string, Product>,
  settings: Pick<ShopSettings, 'discountEnabled' | 'productDiscounts'> &
    Partial<Pick<ShopSettings, 'discountStartAt' | 'discountEndAt' | 'areasConfig'>>,
  opts?: { userId?: string | null; nowMs?: number; ignoreArea?: boolean; ignoreSchedule?: boolean }
) {
  let regularTotal = 0;
  let effectiveItemsTotal = 0;
  let validCount = 0;
  const resolvedItems: Array<{
    product: Product;
    qty: number;
    unitPrice: number;
    effectiveUnitPrice: number;
    lineRegular: number;
    lineEffective: number;
  }> = [];

  for (const item of combo.items) {
    const p = productMap.get(item.productId);
    if (!p || p.isHidden) continue;
    const qtyVal = Math.max(0.25, Number(item.qty) || 1);
    const disc = getProductDiscount(p, settings, opts);
    const lineRegular = Math.round(p.price * qtyVal);
    const lineEffective = Math.round(disc.finalPrice * qtyVal);
    regularTotal += lineRegular;
    effectiveItemsTotal += lineEffective;
    validCount++;
    resolvedItems.push({
      product: p,
      qty: qtyVal,
      unitPrice: p.price,
      effectiveUnitPrice: disc.finalPrice,
      lineRegular,
      lineEffective,
    });
  }

  const discountAllowed =
    Boolean(settings.discountEnabled) &&
    (opts?.ignoreSchedule ||
      !['scheduled', 'ended'].includes(
        getDiscountScheduleState(
          {
            discountEnabled: settings.discountEnabled,
            discountStartAt: settings.discountStartAt ?? null,
            discountEndAt: settings.discountEndAt ?? null,
          },
          opts?.nowMs
        ).phase
      )) &&
    (opts?.ignoreArea || isAreaDiscountAllowed(settings.areasConfig, opts?.userId));

  const canApplyComboDiscount =
    discountAllowed &&
    combo.discountEnabled &&
    combo.overridePrice !== null &&
    combo.overridePrice > 0 &&
    combo.overridePrice < regularTotal;

  const finalTotal = canApplyComboDiscount
    ? Math.round(Number(combo.overridePrice))
    : effectiveItemsTotal;

  const savings = Math.max(0, regularTotal - finalTotal);

  return {
    resolvedItems,
    validCount,
    regularTotal,
    finalTotal,
    savings,
    hasDiscount: savings > 0 && discountAllowed,
  };
}

export const MAX_SAVED_ADDRESSES = 3;

export function normalizeAddressText(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function findDuplicateAddress(
  addresses: SavedAddress[],
  rawText: string,
  excludeId?: string
): SavedAddress | null {
  const norm = normalizeAddressText(rawText);
  if (!norm) return null;
  return (
    addresses.find(
      (a) => a.id !== excludeId && normalizeAddressText(a.addressText) === norm
    ) ?? null
  );
}

export function matchAreaByAddress(
  addressText: string,
  areas: AreaZone[]
): AreaZone | null {
  const norm = normalizeAddressText(addressText);
  if (!norm || areas.length === 0) return null;
  return (
    areas.find((area) => {
      const areaNorm = normalizeAddressText(area.name);
      return areaNorm.length >= 2 && norm.includes(areaNorm);
    }) ?? null
  );
}

function toBanglaDigits(n: number): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(n).replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

const CUSTOMER_NOTIF_KEY = 'sobjiwala_customer_notif_enabled';

export function isCustomerNotifEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(CUSTOMER_NOTIF_KEY);
    if (raw === null) return true; // ON by default
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export function setCustomerNotifEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(CUSTOMER_NOTIF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export async function showCustomerPushNotification(
  title: string,
  body: string,
  tag = 'sobjiwala-order'
): Promise<void> {
  if (!isCustomerNotifEnabled()) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag,
        });
        return;
      }
    }
  } catch {
    // Fallback below
  }

  try {
    new Notification(title, { body, icon: '/icon-192.png', tag });
  } catch {
    // ignore environments where direct Notification constructor is blocked
  }
}
