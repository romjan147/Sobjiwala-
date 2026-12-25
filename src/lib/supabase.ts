import { createClient } from '@supabase/supabase-js';
import {
  DEFAULT_AREAS_CONFIG,
  DEFAULT_COMBOS,
  DEFAULT_DELIVERY_MODES,
  DEFAULT_POLICIES,
  DEFAULT_PROMO,
  DEFAULT_REFERRAL_SETTINGS,
  DEFAULT_SETTINGS,
  DEFAULT_SHOP_CLOSED_NOTICE,
  type AdminMember,
  type AppUser,
  type AreaZone,
  type AreasConfig,
  type ComboPackage,
  type DeliveryMode,
  type FeedbackItem,
  type Order,
  type OrderItem,
  type PoliciesConfig,
  type PolicyKey,
  type Product,
  type ProductDiscountConfig,
  type PromoAd,
  type PromoHistoryEntry,
  type PromoTheme,
  type ReferralRecord,
  type ReferralSettings,
  type ReferralStatus,
  type Rider,
  type RiderCashHandover,
  type SavedAddress,
  type ShopSettings,
} from '../types';

export const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  'https://jayslnavxfszzopzihad.supabase.co';

export const SUPABASE_PUBLISHABLE_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ||
  'sb_publishable_iJ23NnHrtUU7hwS1FpIc1w_z5tYiwhG';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'romjan147@gmail.com';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export function isSchemaMissingError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  return (
    e.code === '42P01' ||
    e.code === 'PGRST205' ||
    Boolean(e.message?.includes('does not exist')) ||
    Boolean(e.message?.includes('schema cache'))
  );
}

export function isPermissionDeniedError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  return (
    e.code === '42501' ||
    Boolean(e.message?.toLowerCase().includes('permission denied'))
  );
}

export const SUPABASE_GRANTS_FIX_SQL = `grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on table
  public.admin_emails,
  public.profiles,
  public.addresses,
  public.products,
  public.price_history,
  public.orders,
  public.settings
to authenticated, service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, anon, service_role;`;

export const SUPABASE_FEEDBACK_SQL = `create table if not exists public.feedback (
  id text primary key default gen_random_uuid()::text,
  type text not null check (type in ('review', 'complaint')),
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null check (char_length(customer_name) >= 1 and char_length(customer_name) <= 100),
  customer_phone text not null default '',
  customer_email text not null default '',
  order_id text not null default '',
  order_number text not null default '',
  rating integer check (
    (type = 'review' and rating is not null and rating >= 1 and rating <= 5)
    or (type = 'complaint' and rating is null)
  ),
  subject text not null default '' check (char_length(subject) <= 120),
  message text not null check (char_length(message) >= 3 and char_length(message) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'resolved')),
  admin_reply text not null default '' check (char_length(admin_reply) <= 1000),
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_feedback_user_created on public.feedback (user_id, created_at desc);
create index if not exists idx_feedback_type_status on public.feedback (type, status, created_at desc);

create or replace function public.protect_feedback_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Permission denied: only admin can update feedback';
  end if;
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.type is distinct from old.type then
    raise exception 'Permission denied: feedback identity cannot be changed';
  end if;
  if new.admin_reply is distinct from old.admin_reply and new.admin_reply <> '' then
    new.replied_at := coalesce(new.replied_at, now());
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_feedback_updates on public.feedback;
create trigger trg_protect_feedback_updates
  before update on public.feedback
  for each row execute procedure public.protect_feedback_updates();

alter table public.feedback enable row level security;

drop policy if exists "feedback_select_own_or_admin" on public.feedback;
create policy "feedback_select_own_or_admin" on public.feedback
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "feedback_insert_own" on public.feedback;
create policy "feedback_insert_own" on public.feedback
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'open' and admin_reply = '');

drop policy if exists "feedback_update_admin" on public.feedback;
create policy "feedback_update_admin" on public.feedback
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "feedback_delete_admin" on public.feedback;
create policy "feedback_delete_admin" on public.feedback
  for delete to authenticated
  using (public.is_admin());

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.feedback to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, anon, service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'feedback'
  ) then
    alter publication supabase_realtime add table public.feedback;
  end if;
end $$;`;

export function formatDisplayEmail(email?: string | null): string {
  const clean = (email || '').trim();
  if (!clean) return '';
  if (clean.toLowerCase().endsWith('@sobjiwala.app')) return '';
  return clean;
}

// ---- Row Mappers (snake_case DB rows <-> camelCase UI types) ----

export function mapProfileRow(row: Record<string, unknown>): AppUser {
  const roleVal = row.role === 'admin' ? 'admin' : row.role === 'rider' ? 'rider' : 'customer';
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? 'কাস্টমার'),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    role: roleVal,
    avatarUrl: String(row.avatar_url ?? ''),
    loyaltyPoints: Math.max(0, Math.floor(Number(row.loyalty_points ?? 0))),
    referralCode: String(row.referral_code ?? '').trim().toUpperCase(),
    referredBy: (row.referred_by as string | null) ?? null,
    referralHidden: Boolean(row.referral_hidden),
    createdAt: (row.created_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export function mapRiderRow(row: Record<string, unknown>): Rider {
  return {
    id: String(row.id ?? ''),
    userId: (row.user_id as string | null) ?? null,
    name: String(row.name ?? ''),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    isActive: typeof row.is_active === 'boolean' ? row.is_active : true,
    addedBy: String(row.added_by ?? 'admin'),
    createdAt: (row.created_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export function mapAdminEmailRow(row: Record<string, unknown>): AdminMember {
  return {
    id: String(row.email ?? ''),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    addedBy: String(row.added_by ?? 'admin'),
    createdAt: (row.created_at as string | null) ?? null,
  };
}

export function mapAddressRow(row: Record<string, unknown>): SavedAddress {
  return {
    id: String(row.id ?? ''),
    userId: String(row.user_id ?? ''),
    label: String(row.label ?? 'বাসা'),
    addressText: String(row.address_text ?? ''),
    lat: Number(row.lat ?? 23.8103),
    lng: Number(row.lng ?? 90.4125),
    isDefault: Boolean(row.is_default),
    createdAt: (row.created_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export function mapProductRow(row: Record<string, unknown>): Product {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    imageUrl: String(row.image_url ?? ''),
    iconKey: String(row.icon_key ?? 'potato'),
    category: (row.category as Product['category']) ?? 'fruit',
    unit: (row.unit as Product['unit']) ?? 'kg',
    price: Number(row.price ?? 0),
    yesterdayPrice: Number(row.yesterday_price ?? 0),
    minOrder: Number(row.min_order ?? 0.25),
    stockQty: Number(row.stock_qty ?? -1),
    isAvailable: Boolean(row.is_available),
    isHidden: Boolean(row.is_hidden),
    sortOrder: Number(row.sort_order ?? 0),
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export function mapOrderRow(row: Record<string, unknown>): Order {
  return {
    id: String(row.id ?? ''),
    orderNumber: String(row.order_number ?? ''),
    userId: String(row.user_id ?? ''),
    customerName: String(row.customer_name ?? ''),
    customerPhone: String(row.customer_phone ?? ''),
    items: Array.isArray(row.items) ? (row.items as OrderItem[]) : [],
    subtotal: Number(row.subtotal ?? 0),
    deliveryType: row.delivery_type === 'paid' ? 'paid' : 'free',
    deliverySlot: String(row.delivery_slot ?? ''),
    deliveryCharge: Number(row.delivery_charge ?? 0),
    pointsRedeemed: Math.max(0, Math.floor(Number(row.points_redeemed ?? 0))),
    pointsDiscount: Math.max(0, Math.round(Number(row.points_discount ?? 0))),
    pointsEarned: Math.max(0, Math.floor(Number(row.points_earned ?? 0))),
    total: Number(row.total ?? 0),
    addressText: String(row.address_text ?? ''),
    lat: Number(row.lat ?? 23.8103),
    lng: Number(row.lng ?? 90.4125),
    note: String(row.note ?? ''),
    paymentMethod: (row.payment_method as Order['paymentMethod']) ?? 'cod',
    status: (row.status as Order['status']) ?? 'pending',
    cancelReason: String(row.cancel_reason ?? ''),
    cancelledBy: (row.cancelled_by as string | null) ?? null,
    riderId: (row.rider_id as string | null) ?? null,
    riderName: String(row.rider_name ?? ''),
    riderPhone: String(row.rider_phone ?? ''),
    createdAt: (row.created_at as string | null) ?? null,
    acceptedAt: (row.accepted_at as string | null) ?? null,
    dispatchedAt: (row.dispatched_at as string | null) ?? null,
    deliveredAt: (row.delivered_at as string | null) ?? null,
    cancelledAt: (row.cancelled_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export function mapSettingsRow(row: Record<string, unknown>): ShopSettings {
  return {
    isOpen: typeof row.is_open === 'boolean' ? row.is_open : DEFAULT_SETTINGS.isOpen,
    shopName: String(row.shop_name ?? DEFAULT_SETTINGS.shopName),
    phone: String(row.phone ?? DEFAULT_SETTINGS.phone),
    whatsapp: String(row.whatsapp ?? DEFAULT_SETTINGS.whatsapp),
    paidDeliveryCharge: Number(row.paid_delivery_charge ?? DEFAULT_SETTINGS.paidDeliveryCharge),
    freeDeliveryMinOrder: Number(row.free_delivery_min_order ?? DEFAULT_SETTINGS.freeDeliveryMinOrder),
    deliverySlots: Array.isArray(row.delivery_slots)
      ? (row.delivery_slots as string[])
      : DEFAULT_SETTINGS.deliverySlots,
    priceStep: Number(row.price_step ?? DEFAULT_SETTINGS.priceStep),
    reminderMinutes: Number(row.reminder_minutes ?? DEFAULT_SETTINGS.reminderMinutes),
    loyaltyEnabled:
      typeof row.loyalty_enabled === 'boolean'
        ? row.loyalty_enabled
        : DEFAULT_SETTINGS.loyaltyEnabled,
    loyaltyPointsUnit: Math.max(
      1,
      Math.floor(Number(row.loyalty_points_unit ?? DEFAULT_SETTINGS.loyaltyPointsUnit))
    ),
    loyaltyMoneyValue: Math.max(
      1,
      Math.floor(Number(row.loyalty_money_value ?? DEFAULT_SETTINGS.loyaltyMoneyValue))
    ),
    loyaltyEarnSpendUnit: Math.max(
      1,
      Math.floor(Number(row.loyalty_earn_spend_unit ?? DEFAULT_SETTINGS.loyaltyEarnSpendUnit))
    ),
    loyaltyEarnPoints: Math.max(
      0,
      Math.floor(Number(row.loyalty_earn_points ?? DEFAULT_SETTINGS.loyaltyEarnPoints))
    ),
    discountEnabled: DEFAULT_SETTINGS.discountEnabled,
    discountStartAt: null,
    discountEndAt: null,
    discountReminderVersion: 0,
    shopClosedNotice: DEFAULT_SETTINGS.shopClosedNotice,
    productDiscounts: {},
    deliveryModes: DEFAULT_DELIVERY_MODES.map((m) => ({ ...m })),
    policies: {
      terms: { ...DEFAULT_POLICIES.terms },
      privacy: { ...DEFAULT_POLICIES.privacy },
      refund: { ...DEFAULT_POLICIES.refund },
      delivery: { ...DEFAULT_POLICIES.delivery },
    },
    areasConfig: { ...DEFAULT_AREAS_CONFIG, areas: [], userAreaMap: {} },
    lastPriceUpdateAt: (row.last_price_update_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export function isMissingColumnError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  const msg = String(e.message || '').toLowerCase();
  return (
    e.code === '42703' ||
    e.code === 'PGRST204' ||
    msg.includes('column') && msg.includes('does not exist') ||
    msg.includes('could not find') && msg.includes('column')
  );
}

/** Merge optional `settings` row `id = 'loyalty'` fallback meta when columns aren't migrated yet */
export function mergeLoyaltyMetaRow(
  settings: ShopSettings,
  loyaltyRow?: Record<string, unknown> | null
): ShopSettings {
  if (!loyaltyRow) return settings;
  const slots = Array.isArray(loyaltyRow.delivery_slots) ? loyaltyRow.delivery_slots : [];
  const meta =
    slots.length > 0 && slots[0] && typeof slots[0] === 'object'
      ? (slots[0] as Record<string, unknown>)
      : null;
  if (!meta) return settings;
  return {
    ...settings,
    loyaltyEnabled:
      typeof meta.loyaltyEnabled === 'boolean' ? meta.loyaltyEnabled : settings.loyaltyEnabled,
    loyaltyPointsUnit: Math.max(
      1,
      Math.floor(Number(meta.loyaltyPointsUnit ?? settings.loyaltyPointsUnit))
    ),
    loyaltyMoneyValue: Math.max(
      1,
      Math.floor(Number(meta.loyaltyMoneyValue ?? settings.loyaltyMoneyValue))
    ),
    loyaltyEarnSpendUnit: Math.max(
      1,
      Math.floor(Number(meta.loyaltyEarnSpendUnit ?? settings.loyaltyEarnSpendUnit))
    ),
    loyaltyEarnPoints: Math.max(
      0,
      Math.floor(Number(meta.loyaltyEarnPoints ?? settings.loyaltyEarnPoints))
    ),
  };
}

export function buildLoyaltyMetaPayload(settings: Pick<
  ShopSettings,
  | 'loyaltyEnabled'
  | 'loyaltyPointsUnit'
  | 'loyaltyMoneyValue'
  | 'loyaltyEarnSpendUnit'
  | 'loyaltyEarnPoints'
>) {
  return {
    id: 'loyalty',
    is_open: settings.loyaltyEnabled,
    shop_name: 'Loyalty Config',
    phone: '',
    whatsapp: '',
    paid_delivery_charge: settings.loyaltyPointsUnit,
    free_delivery_min_order: settings.loyaltyMoneyValue,
    delivery_slots: [
      {
        loyaltyEnabled: settings.loyaltyEnabled,
        loyaltyPointsUnit: settings.loyaltyPointsUnit,
        loyaltyMoneyValue: settings.loyaltyMoneyValue,
        loyaltyEarnSpendUnit: settings.loyaltyEarnSpendUnit,
        loyaltyEarnPoints: settings.loyaltyEarnPoints,
      },
    ],
    price_step: settings.loyaltyEarnSpendUnit,
    reminder_minutes: settings.loyaltyEarnPoints,
    updated_at: new Date().toISOString(),
  };
}

export function mapPromoRow(row: Record<string, unknown> | null | undefined): PromoAd {
  if (!row) return { ...DEFAULT_PROMO, history: [] };
  const slots = Array.isArray(row.delivery_slots) ? row.delivery_slots : [];
  const meta =
    slots.length > 0 && slots[0] && typeof slots[0] === 'object'
      ? (slots[0] as Record<string, unknown>)
      : {};
  const rawTheme = String(meta.theme ?? 'green');
  const theme: PromoTheme =
    rawTheme === 'amber' ? 'amber' : rawTheme === 'red' ? 'red' : 'green';
  const rawHistory = Array.isArray(meta.history) ? meta.history : [];
  const history: PromoHistoryEntry[] = rawHistory
    .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
    .slice(0, 5)
    .map((h) => ({
      version: Number(h.version ?? 0),
      badge: String(h.badge ?? 'আজকের অফার'),
      title: String(h.title ?? ''),
      message: String(h.message ?? ''),
      publishedAt: String(h.publishedAt ?? ''),
    }));

  return {
    isActive: typeof row.is_open === 'boolean' ? row.is_open : Boolean(meta.isActive),
    badge: String(meta.badge ?? row.phone ?? DEFAULT_PROMO.badge),
    title: String(meta.title ?? row.shop_name ?? ''),
    message: String(meta.message ?? row.whatsapp ?? ''),
    imageUrl: String(meta.imageUrl ?? ''),
    ctaLabel: String(meta.ctaLabel ?? DEFAULT_PROMO.ctaLabel ?? 'অফার দেখুন'),
    theme,
    version: Number(meta.version ?? row.price_step ?? 0),
    publishedAt: (meta.publishedAt as string | null) ?? (row.last_price_update_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
    history,
  };
}

export function buildPromoRowPayload(promo: PromoAd) {
  const nowIso = new Date().toISOString();
  const payloadMeta = {
    isActive: promo.isActive,
    badge: promo.badge.trim().slice(0, 40) || 'আজকের অফার',
    title: promo.title.trim().slice(0, 120),
    message: promo.message.trim().slice(0, 400),
    imageUrl: promo.imageUrl.slice(0, 280000),
    ctaLabel: (promo.ctaLabel || 'অফার দেখুন').trim().slice(0, 40),
    theme: promo.theme,
    version: promo.version,
    publishedAt: promo.publishedAt || nowIso,
    history: promo.history.slice(0, 5),
  };

  return {
    id: 'promo',
    is_open: promo.isActive,
    shop_name: payloadMeta.title || 'বিজ্ঞাপন',
    phone: payloadMeta.badge,
    whatsapp: payloadMeta.message.slice(0, 200),
    paid_delivery_charge: 0,
    free_delivery_min_order: 0,
    delivery_slots: [payloadMeta],
    price_step: Math.max(1, promo.version),
    reminder_minutes: 10,
    last_price_update_at: payloadMeta.publishedAt,
    updated_at: nowIso,
  };
}

export function mapFeedbackRow(row: Record<string, unknown>): FeedbackItem {
  const typeVal = row.type === 'complaint' ? 'complaint' : 'review';
  const statusVal =
    row.status === 'resolved'
      ? 'resolved'
      : row.status === 'reviewed'
      ? 'reviewed'
      : 'open';
  const ratingNum =
    row.rating === null || row.rating === undefined || Number.isNaN(Number(row.rating))
      ? null
      : Number(row.rating);

  return {
    id: String(row.id ?? ''),
    type: typeVal,
    userId: String(row.user_id ?? ''),
    customerName: String(row.customer_name ?? 'কাস্টমার'),
    customerPhone: String(row.customer_phone ?? ''),
    customerEmail: String(row.customer_email ?? ''),
    orderId: String(row.order_id ?? ''),
    orderNumber: String(row.order_number ?? ''),
    rating: typeVal === 'review' ? ratingNum : null,
    subject: String(row.subject ?? ''),
    message: String(row.message ?? ''),
    status: statusVal,
    adminReply: String(row.admin_reply ?? ''),
    repliedAt: (row.replied_at as string | null) ?? null,
    createdAt: (row.created_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export const SUPABASE_RIDER_CASH_SQL = `create table if not exists public.rider_cash_handovers (
  id text primary key default gen_random_uuid()::text,
  rider_id uuid not null references auth.users(id) on delete cascade,
  rider_name text not null default '',
  rider_phone text not null default '',
  amount numeric not null check (amount > 0),
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  admin_note text not null default '' check (char_length(admin_note) <= 300),
  accepted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_rider_cash_handovers_rider_created
  on public.rider_cash_handovers (rider_id, created_at desc);
create index if not exists idx_rider_cash_handovers_status_created
  on public.rider_cash_handovers (status, created_at desc);

create or replace function public.protect_rider_cash_handover_updates()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Permission denied: only admin can accept or reject cash handovers';
  end if;
  if new.id is distinct from old.id
     or new.rider_id is distinct from old.rider_id
     or new.amount is distinct from old.amount then
    raise exception 'Permission denied: handover identity or amount cannot be altered';
  end if;
  if new.status in ('accepted', 'rejected') and old.status = 'pending' then
    new.accepted_by := coalesce(new.accepted_by, auth.uid());
    new.resolved_at := coalesce(new.resolved_at, now());
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_rider_cash_handover_updates on public.rider_cash_handovers;
create trigger trg_protect_rider_cash_handover_updates
  before update on public.rider_cash_handovers
  for each row execute procedure public.protect_rider_cash_handover_updates();

alter table public.rider_cash_handovers enable row level security;

drop policy if exists "cash_handovers_select_own_or_admin" on public.rider_cash_handovers;
create policy "cash_handovers_select_own_or_admin" on public.rider_cash_handovers
  for select to authenticated
  using (rider_id = auth.uid() or public.is_admin());

drop policy if exists "cash_handovers_insert_rider_or_admin" on public.rider_cash_handovers;
create policy "cash_handovers_insert_rider_or_admin" on public.rider_cash_handovers
  for insert to authenticated
  with check (
    (rider_id = auth.uid() and status = 'pending' and admin_note = '')
    or public.is_admin()
  );

drop policy if exists "cash_handovers_update_admin" on public.rider_cash_handovers;
create policy "cash_handovers_update_admin" on public.rider_cash_handovers
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "cash_handovers_delete_admin" on public.rider_cash_handovers;
create policy "cash_handovers_delete_admin" on public.rider_cash_handovers
  for delete to authenticated
  using (public.is_admin());

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.rider_cash_handovers to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, anon, service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rider_cash_handovers'
  ) then
    alter publication supabase_realtime add table public.rider_cash_handovers;
  end if;
end $$;`;

export function mapCashHandoverRow(row: Record<string, unknown>): RiderCashHandover {
  const statusVal =
    row.status === 'accepted'
      ? 'accepted'
      : row.status === 'rejected'
      ? 'rejected'
      : 'pending';
  return {
    id: String(row.id ?? ''),
    riderId: String(row.rider_id ?? ''),
    riderName: String(row.rider_name ?? ''),
    riderPhone: String(row.rider_phone ?? ''),
    amount: Math.max(0, Number(row.amount ?? 0)),
    note: String(row.note ?? ''),
    status: statusVal,
    adminNote: String(row.admin_note ?? ''),
    acceptedBy: (row.accepted_by as string | null) ?? null,
    createdAt: (row.created_at as string | null) ?? null,
    resolvedAt: (row.resolved_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export function mergeStoreConfigRow(
  settings: ShopSettings,
  configRow?: Record<string, unknown> | null
): ShopSettings {
  if (!configRow) return settings;
  const slots = Array.isArray(configRow.delivery_slots) ? configRow.delivery_slots : [];
  const raw = slots[0];
  if (!raw || typeof raw !== 'object') return settings;
  const meta = raw as Record<string, unknown>;

  const rawDiscounts =
    meta.productDiscounts && typeof meta.productDiscounts === 'object'
      ? (meta.productDiscounts as Record<string, unknown>)
      : {};
  const productDiscounts: Record<string, ProductDiscountConfig> = {};
  for (const [pid, val] of Object.entries(rawDiscounts)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Record<string, unknown>;
    const typeVal = item.type === 'fixed' ? 'fixed' : 'percent';
    productDiscounts[pid] = {
      enabled: Boolean(item.enabled),
      type: typeVal,
      value: Math.max(0, Number(item.value ?? 0)),
    };
  }

  return {
    ...settings,
    discountEnabled:
      typeof meta.discountEnabled === 'boolean' ? meta.discountEnabled : settings.discountEnabled,
    discountStartAt:
      typeof meta.discountStartAt === 'string' && meta.discountStartAt.trim()
        ? meta.discountStartAt
        : null,
    discountEndAt:
      typeof meta.discountEndAt === 'string' && meta.discountEndAt.trim()
        ? meta.discountEndAt
        : null,
    discountReminderVersion: Math.max(0, Number(meta.discountReminderVersion ?? 0)),
    shopClosedNotice:
      typeof meta.shopClosedNotice === 'string' && meta.shopClosedNotice.trim()
        ? meta.shopClosedNotice
        : settings.shopClosedNotice || DEFAULT_SHOP_CLOSED_NOTICE,
    productDiscounts,
  };
}

export function buildStoreConfigPayload(config: {
  discountEnabled: boolean;
  discountStartAt?: string | null;
  discountEndAt?: string | null;
  discountReminderVersion?: number;
  shopClosedNotice: string;
  productDiscounts: Record<string, ProductDiscountConfig>;
}) {
  return {
    id: 'store_config',
    is_open: true,
    shop_name: '__store_config__',
    phone: '',
    whatsapp: '',
    paid_delivery_charge: 0,
    free_delivery_min_order: 0,
    delivery_slots: [
      {
        discountEnabled: Boolean(config.discountEnabled),
        discountStartAt: config.discountStartAt || null,
        discountEndAt: config.discountEndAt || null,
        discountReminderVersion: Math.max(0, Number(config.discountReminderVersion ?? 0)),
        shopClosedNotice: config.shopClosedNotice.trim() || DEFAULT_SHOP_CLOSED_NOTICE,
        productDiscounts: config.productDiscounts || {},
      },
    ],
    price_step: 5,
    reminder_minutes: 10,
    updated_at: new Date().toISOString(),
  };
}

export function mapDeliveryModesRow(row?: Record<string, unknown> | null): DeliveryMode[] {
  if (!row) return DEFAULT_DELIVERY_MODES.map((m) => ({ ...m }));
  const slots = Array.isArray(row.delivery_slots) ? row.delivery_slots : [];
  const raw = slots[0];
  if (!raw || typeof raw !== 'object') return DEFAULT_DELIVERY_MODES.map((m) => ({ ...m }));
  const meta = raw as Record<string, unknown>;
  const list = Array.isArray(meta.modes) ? meta.modes : [];
  if (list.length === 0) return DEFAULT_DELIVERY_MODES.map((m) => ({ ...m }));
  const parsed: DeliveryMode[] = list
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map((m, idx) => ({
      id: String(m.id ?? `mode_${idx}`),
      labelBn: String(m.labelBn ?? 'ডেলিভারি'),
      labelEn: String(m.labelEn ?? 'Delivery'),
      descriptionBn: String(m.descriptionBn ?? ''),
      descriptionEn: String(m.descriptionEn ?? ''),
      charge: Math.max(0, Number(m.charge ?? 0)),
      freeAboveMinOrder: Boolean(m.freeAboveMinOrder),
      isCustom: Boolean(m.isCustom),
      isActive: typeof m.isActive === 'boolean' ? m.isActive : true,
    }));
  return parsed.length > 0 ? parsed : DEFAULT_DELIVERY_MODES.map((m) => ({ ...m }));
}

export function buildDeliveryModesPayload(modes: DeliveryMode[]) {
  return {
    id: 'delivery_modes',
    is_open: true,
    shop_name: '__delivery_modes__',
    phone: '',
    whatsapp: '',
    paid_delivery_charge: 0,
    free_delivery_min_order: 0,
    delivery_slots: [{ modes }],
    price_step: 5,
    reminder_minutes: 10,
    updated_at: new Date().toISOString(),
  };
}

export function mapPoliciesRow(row?: Record<string, unknown> | null): PoliciesConfig {
  const base: PoliciesConfig = {
    terms: { ...DEFAULT_POLICIES.terms },
    privacy: { ...DEFAULT_POLICIES.privacy },
    refund: { ...DEFAULT_POLICIES.refund },
    delivery: { ...DEFAULT_POLICIES.delivery },
  };
  if (!row) return base;
  const slots = Array.isArray(row.delivery_slots) ? row.delivery_slots : [];
  const raw = slots[0];
  if (!raw || typeof raw !== 'object') return base;
  const meta = raw as Record<string, unknown>;
  const keys: PolicyKey[] = ['terms', 'privacy', 'refund', 'delivery'];
  for (const key of keys) {
    const doc = meta[key];
    if (!doc || typeof doc !== 'object') continue;
    const obj = doc as Record<string, unknown>;
    base[key] = {
      titleBn: String(obj.titleBn ?? base[key].titleBn),
      titleEn: String(obj.titleEn ?? base[key].titleEn),
      contentBn: String(obj.contentBn ?? base[key].contentBn),
      contentEn: String(obj.contentEn ?? base[key].contentEn),
      updatedAt: (obj.updatedAt as string | null) ?? (row.updated_at as string | null) ?? null,
    };
  }
  return base;
}

export function buildPoliciesPayload(policies: PoliciesConfig) {
  return {
    id: 'policies',
    is_open: true,
    shop_name: '__policies__',
    phone: '',
    whatsapp: '',
    paid_delivery_charge: 0,
    free_delivery_min_order: 0,
    delivery_slots: [policies],
    price_step: 5,
    reminder_minutes: 10,
    updated_at: new Date().toISOString(),
  };
}

export function mapAreasRow(row?: Record<string, unknown> | null): AreasConfig {
  const base: AreasConfig = { areas: [], userAreaMap: {}, allowUnassignedDiscount: false };
  if (!row) return base;
  const slots = Array.isArray(row.delivery_slots) ? row.delivery_slots : [];
  const raw = slots[0];
  if (!raw || typeof raw !== 'object') return base;
  const meta = raw as Record<string, unknown>;
  const rawAreas = Array.isArray(meta.areas) ? meta.areas : [];
  const areas: AreaZone[] = rawAreas
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a, idx) => ({
      id: String(a.id ?? `area_${idx}`),
      name: String(a.name ?? '').trim(),
      discountEnabled: Boolean(a.discountEnabled),
    }))
    .filter((a) => a.name.length > 0);
  const rawMap =
    meta.userAreaMap && typeof meta.userAreaMap === 'object'
      ? (meta.userAreaMap as Record<string, unknown>)
      : {};
  const userAreaMap: Record<string, string> = {};
  for (const [uid, aid] of Object.entries(rawMap)) {
    if (uid && typeof aid === 'string' && aid.trim()) {
      userAreaMap[uid] = aid.trim();
    }
  }
  return {
    areas,
    userAreaMap,
    allowUnassignedDiscount: Boolean(meta.allowUnassignedDiscount),
  };
}

export function buildAreasPayload(areasConfig: AreasConfig) {
  return {
    id: 'areas',
    is_open: true,
    shop_name: '__areas__',
    phone: '',
    whatsapp: '',
    paid_delivery_charge: 0,
    free_delivery_min_order: 0,
    delivery_slots: [areasConfig],
    price_step: 5,
    reminder_minutes: 10,
    updated_at: new Date().toISOString(),
  };
}

export function mergeAllSettingsRows(
  base: ShopSettings,
  rows: Array<Record<string, unknown>>
): ShopSettings {
  const shopRow = rows.find((r) => r.id === 'shop');
  const loyaltyRow = rows.find((r) => r.id === 'loyalty');
  const storeConfigRow = rows.find((r) => r.id === 'store_config');
  const deliveryModesRow = rows.find((r) => r.id === 'delivery_modes');
  const policiesRow = rows.find((r) => r.id === 'policies');
  const areasRow = rows.find((r) => r.id === 'areas');

  let next = shopRow ? mapSettingsRow(shopRow) : { ...base };
  next = mergeLoyaltyMetaRow(next, loyaltyRow);
  next = mergeStoreConfigRow(next, storeConfigRow);
  if (deliveryModesRow) next.deliveryModes = mapDeliveryModesRow(deliveryModesRow);
  if (policiesRow) next.policies = mapPoliciesRow(policiesRow);
  if (areasRow) next.areasConfig = mapAreasRow(areasRow);
  return next;
}

export function mapCombosRow(row?: Record<string, unknown> | null): ComboPackage[] {
  if (!row) return DEFAULT_COMBOS.map((c) => ({ ...c, items: [] }));
  const slots = Array.isArray(row.delivery_slots) ? row.delivery_slots : [];
  const raw = slots[0];
  if (!raw || typeof raw !== 'object') return DEFAULT_COMBOS.map((c) => ({ ...c, items: [] }));
  const meta = raw as Record<string, unknown>;
  const list = Array.isArray(meta.combos) ? meta.combos : [];
  if (list.length === 0) return DEFAULT_COMBOS.map((c) => ({ ...c, items: [] }));

  const parsed: ComboPackage[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const slug =
      obj.slug === 'family' ||
      obj.slug === 'bachelor' ||
      obj.slug === 'discount' ||
      obj.slug === 'ready_to_cook'
        ? obj.slug
        : 'family';
    const rawItems = Array.isArray(obj.items) ? obj.items : [];
    const items = rawItems
      .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
      .map((it) => ({
        productId: String(it.productId ?? ''),
        qty: Math.max(0.25, Number(it.qty ?? 1)),
      }))
      .filter((it) => it.productId.length > 0);
    const overrideVal =
      obj.overridePrice === null || obj.overridePrice === undefined || obj.overridePrice === ''
        ? null
        : Math.max(0, Number(obj.overridePrice));

    parsed.push({
      id: String(obj.id ?? `combo_${slug}`),
      slug,
      nameBn: String(obj.nameBn ?? ''),
      nameEn: String(obj.nameEn ?? ''),
      subtitleBn: String(obj.subtitleBn ?? ''),
      subtitleEn: String(obj.subtitleEn ?? ''),
      isVisible: typeof obj.isVisible === 'boolean' ? obj.isVisible : true,
      discountEnabled: Boolean(obj.discountEnabled),
      overridePrice: overrideVal && Number.isFinite(overrideVal) && overrideVal > 0 ? overrideVal : null,
      items,
    });
  }

  const existingSlugs = new Set(parsed.map((c) => c.slug));
  for (const def of DEFAULT_COMBOS) {
    if (!existingSlugs.has(def.slug)) {
      parsed.push({ ...def, items: [] });
    }
  }
  return parsed;
}

export function buildCombosPayload(combos: ComboPackage[]) {
  return {
    id: 'combos',
    is_open: true,
    shop_name: '__combos__',
    phone: '',
    whatsapp: '',
    paid_delivery_charge: 0,
    free_delivery_min_order: 0,
    delivery_slots: [{ combos }],
    price_step: 5,
    reminder_minutes: 10,
    updated_at: new Date().toISOString(),
  };
}

export function mapReferralSettingsRow(
  row?: Record<string, unknown> | null
): ReferralSettings {
  if (!row) return { ...DEFAULT_REFERRAL_SETTINGS };
  return {
    isEnabled:
      typeof row.is_enabled === 'boolean'
        ? row.is_enabled
        : DEFAULT_REFERRAL_SETTINGS.isEnabled,
    isVisibleToCustomers:
      typeof row.is_visible_to_customers === 'boolean'
        ? row.is_visible_to_customers
        : DEFAULT_REFERRAL_SETTINGS.isVisibleToCustomers,
    referrerPoints: Math.max(
      0,
      Math.floor(Number(row.referrer_points ?? DEFAULT_REFERRAL_SETTINGS.referrerPoints))
    ),
    refereeBonusEnabled:
      typeof row.referee_bonus_enabled === 'boolean'
        ? row.referee_bonus_enabled
        : DEFAULT_REFERRAL_SETTINGS.refereeBonusEnabled,
    refereePoints: Math.max(
      0,
      Math.floor(Number(row.referee_points ?? DEFAULT_REFERRAL_SETTINGS.refereePoints))
    ),
    minOrderAmount: Math.max(
      0,
      Number(row.min_order_amount ?? DEFAULT_REFERRAL_SETTINGS.minOrderAmount)
    ),
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

export function mapReferralRow(row: Record<string, unknown>): ReferralRecord {
  const rawStatus = String(row.status ?? 'pending');
  const status: ReferralStatus =
    rawStatus === 'rewarded'
      ? 'rewarded'
      : rawStatus === 'rejected'
      ? 'rejected'
      : 'pending';
  return {
    id: String(row.id ?? ''),
    referrerId: String(row.referrer_id ?? ''),
    refereeId: String(row.referee_id ?? ''),
    referralCode: String(row.referral_code ?? '').trim().toUpperCase(),
    referrerName: String(row.referrer_name ?? ''),
    referrerPhone: String(row.referrer_phone ?? ''),
    refereeName: String(row.referee_name ?? ''),
    refereePhone: String(row.referee_phone ?? ''),
    deviceId: String(row.device_id ?? ''),
    referrerDeviceId: String(row.referrer_device_id ?? ''),
    qualifyingOrderId: String(row.qualifying_order_id ?? ''),
    qualifyingOrderNumber: String(row.qualifying_order_number ?? ''),
    orderAmount: Math.max(0, Number(row.order_amount ?? 0)),
    referrerPointsAwarded: Math.max(0, Math.floor(Number(row.referrer_points_awarded ?? 0))),
    refereePointsAwarded: Math.max(0, Math.floor(Number(row.referee_points_awarded ?? 0))),
    status,
    rejectionReason: String(row.rejection_reason ?? ''),
    rewardedAt: (row.rewarded_at as string | null) ?? null,
    resolvedBy: (row.resolved_by as string | null) ?? null,
    createdAt: (row.created_at as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}



