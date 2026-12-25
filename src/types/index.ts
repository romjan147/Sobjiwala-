export type UserRole = 'customer' | 'admin' | 'rider';

export type VegCategory = 'leafy' | 'fruit' | 'root' | 'spice';

export type VegUnit = 'kg' | 'piece' | 'bundle' | 'hali' | 'dozen';

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'on_the_way'
  | 'delivered'
  | 'rejected'
  | 'cancelled';

export type DeliveryType = 'free' | 'paid';

export type PaymentMethod = 'cod' | 'bkash' | 'nagad';

export interface AppUser {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: UserRole;
  avatarUrl?: string;
  loyaltyPoints?: number;
  referralCode?: string;
  referredBy?: string | null;
  referralHidden?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface AdminMember {
  id: string;
  name: string;
  email: string;
  phone?: string;
  addedBy: string;
  createdAt?: string | null;
}

export interface Rider {
  id: string;
  userId?: string | null;
  name: string;
  phone: string;
  email?: string;
  isActive: boolean;
  addedBy?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export type RiderCashHandoverStatus = 'pending' | 'accepted' | 'rejected';

export interface RiderCashHandover {
  id: string;
  riderId: string;
  riderName: string;
  riderPhone: string;
  amount: number;
  note: string;
  status: RiderCashHandoverStatus;
  adminNote: string;
  acceptedBy?: string | null;
  createdAt?: string | null;
  resolvedAt?: string | null;
  updatedAt?: string | null;
}

export interface SavedAddress {
  id: string;
  userId: string;
  label: string;
  addressText: string;
  lat: number;
  lng: number;
  isDefault: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface Product {
  id: string;
  name: string;
  imageUrl: string;
  iconKey: string;
  category: VegCategory;
  unit: VegUnit;
  price: number;
  yesterdayPrice: number;
  minOrder: number;
  stockQty: number; // -1 means unlimited / not tracked, 0 means out of stock
  isAvailable: boolean;
  isHidden: boolean;
  sortOrder: number;
  updatedAt?: string | null;
}

export interface PriceHistoryItem {
  id: string;
  productId: string;
  productName: string;
  price: number;
  dateKey: string;
  recordedAt?: string | null;
}

export interface CartItem {
  productId: string;
  name: string;
  unit: VegUnit;
  qty: number;
  price: number;
  imageUrl: string;
  iconKey: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  unit: VegUnit;
  qty: number;
  price: number;
  lineTotal: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  subtotal: number;
  deliveryType: DeliveryType;
  deliverySlot: string;
  deliveryCharge: number;
  pointsRedeemed?: number;
  pointsDiscount?: number;
  pointsEarned?: number;
  total: number;
  addressText: string;
  lat: number;
  lng: number;
  note: string;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  cancelReason: string;
  cancelledBy?: string | null;
  riderId?: string | null;
  riderName?: string;
  riderPhone?: string;
  createdAt?: string | null;
  acceptedAt?: string | null;
  dispatchedAt?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  updatedAt?: string | null;
}

export interface ShopSettings {
  isOpen: boolean;
  shopName: string;
  phone: string;
  whatsapp: string;
  paidDeliveryCharge: number;
  freeDeliveryMinOrder: number;
  deliverySlots: string[];
  priceStep: number;
  reminderMinutes: number;
  loyaltyEnabled: boolean;
  loyaltyPointsUnit: number;
  loyaltyMoneyValue: number;
  loyaltyEarnSpendUnit: number;
  loyaltyEarnPoints: number;
  discountEnabled: boolean;
  discountStartAt: string | null;
  discountEndAt: string | null;
  discountReminderVersion: number;
  shopClosedNotice: string;
  productDiscounts: Record<string, ProductDiscountConfig>;
  deliveryModes: DeliveryMode[];
  policies: PoliciesConfig;
  areasConfig: AreasConfig;
  lastPriceUpdateAt?: string | null;
  updatedAt?: string | null;
}

export const CATEGORY_LABELS: Record<'all' | VegCategory, string> = {
  all: 'সব',
  leafy: 'পাতা সবজি',
  fruit: 'ফল সবজি',
  root: 'মূল সবজি',
  spice: 'মসলা/ঝাল',
};

export const UNIT_LABELS: Record<VegUnit, string> = {
  kg: 'কেজি',
  piece: 'পিস',
  bundle: 'আঁটি',
  hali: 'হালি',
  dozen: 'ডজন',
};

export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'অপেক্ষমাণ',
  accepted: 'গৃহীত',
  on_the_way: 'ডেলিভারির পথে',
  delivered: 'ডেলিভারি হয়েছে',
  rejected: 'প্রত্যাখ্যাত',
  cancelled: 'বাতিল',
};

export type MarketKey = 'veg' | 'fish' | 'meat' | 'fruit' | 'ready_to_cook';

export interface MarketMeta {
  key: MarketKey;
  label: string;
  shortLabel: string;
  subtitle: string;
  headerBg: string;
  cardBg: string;
  cardBorder: string;
  accentText: string;
  chipBg: string;
  emptyHint: string;
}

export const MARKETS: MarketMeta[] = [
  {
    key: 'veg',
    label: 'সবজি বাজার',
    shortLabel: 'সবজি',
    subtitle: 'তাজা শাক-সবজি ও মসলা',
    headerBg: 'bg-[#075E54] text-white',
    cardBg: 'bg-gradient-to-br from-[#E8F5E9] to-[#D4EFDA]',
    cardBorder: 'border-[#075E54]/20 hover:border-[#075E54]/50',
    accentText: 'text-[#075E54]',
    chipBg: 'bg-[#075E54] text-white',
    emptyHint: 'সবজি বাজারের তালিকা এখনও যোগ করা হয়নি।',
  },
  {
    key: 'fish',
    label: 'মাছের বাজার',
    shortLabel: 'মাছ',
    subtitle: 'টাটকা নদীর ও দেশি মাছ',
    headerBg: 'bg-[#0B5D8F] text-white',
    cardBg: 'bg-gradient-to-br from-[#E6F4FC] to-[#CFE9F9]',
    cardBorder: 'border-[#0B5D8F]/20 hover:border-[#0B5D8F]/50',
    accentText: 'text-[#0B5D8F]',
    chipBg: 'bg-[#0B5D8F] text-white',
    emptyHint: 'মাছের বাজারের তালিকা শীঘ্রই আসছে। অর্ডার করতে দোকানে কল করুন।',
  },
  {
    key: 'meat',
    label: 'মাংসের বাজার',
    shortLabel: 'মাংস',
    subtitle: 'গরু, খাসি ও মুরগির মাংস',
    headerBg: 'bg-[#9B2226] text-white',
    cardBg: 'bg-gradient-to-br from-[#FDECEC] to-[#FAD8D8]',
    cardBorder: 'border-[#9B2226]/20 hover:border-[#9B2226]/50',
    accentText: 'text-[#9B2226]',
    chipBg: 'bg-[#9B2226] text-white',
    emptyHint: 'মাংসের বাজারের তালিকা শীঘ্রই আসছে। অর্ডার করতে দোকানে কল করুন।',
  },
  {
    key: 'fruit',
    label: 'ফল বাজার',
    shortLabel: 'ফল',
    subtitle: 'মৌসুমি ও তাজা ফলমূল',
    headerBg: 'bg-[#B45309] text-white',
    cardBg: 'bg-gradient-to-br from-[#FEF3C7] to-[#FDE6B1]',
    cardBorder: 'border-[#B45309]/25 hover:border-[#B45309]/55',
    accentText: 'text-[#92400E]',
    chipBg: 'bg-[#B45309] text-white',
    emptyHint: 'ফল বাজারের তালিকা শীঘ্রই আসছে। অর্ডার করতে দোকানে কল করুন।',
  },
  {
    key: 'ready_to_cook',
    label: 'রেডি টু কুক',
    shortLabel: 'রেডি টু কুক',
    subtitle: 'কাটা আলু, পেঁয়াজ, সবজি, মাছ ও মাংস — রান্নার জন্য প্রস্তুত',
    headerBg: 'bg-[#0F766E] text-white',
    cardBg: 'bg-gradient-to-br from-[#E6FFFA] to-[#CCFBF1]',
    cardBorder: 'border-[#0F766E]/25 hover:border-[#0F766E]/55',
    accentText: 'text-[#0F766E]',
    chipBg: 'bg-[#0F766E] text-white',
    emptyHint: 'রেডি টু কুক আইটেম শীঘ্রই আসছে। অর্ডার করতে দোকানে কল করুন।',
  },
];

export const MARKET_MAP: Record<MarketKey, MarketMeta> = MARKETS.reduce(
  (acc, m) => {
    acc[m.key] = m;
    return acc;
  },
  {} as Record<MarketKey, MarketMeta>
);

export function getProductMarket(product: { id?: string; iconKey?: string }): MarketKey {
  const icon = String(product.iconKey ?? '').toLowerCase();
  const id = String(product.id ?? '').toLowerCase();
  if (icon.startsWith('rtc:') || id.startsWith('rtc_')) return 'ready_to_cook';
  if (icon.startsWith('fish:') || id.startsWith('fish_')) return 'fish';
  if (icon.startsWith('meat:') || id.startsWith('meat_')) return 'meat';
  if (icon.startsWith('fruit:') || id.startsWith('fruit_')) return 'fruit';
  return 'veg';
}

export function stripMarketIconPrefix(iconKey?: string): string {
  const raw = String(iconKey ?? 'potato');
  const idx = raw.indexOf(':');
  return idx >= 0 ? raw.slice(idx + 1) : raw;
}

export function buildMarketIconKey(market: MarketKey, baseKey?: string): string {
  const clean = stripMarketIconPrefix(baseKey || '');
  if (market === 'veg') return clean || 'potato';
  if (market === 'ready_to_cook') {
    if (baseKey?.startsWith('rtc:')) return `rtc:${clean || 'veg'}`;
    return `rtc:${clean && clean !== 'potato' ? clean : 'veg'}`;
  }
  if (market === 'fish') return `fish:${clean && clean !== 'potato' ? clean : 'rohu'}`;
  if (market === 'meat') return `meat:${clean && clean !== 'potato' ? clean : 'beef'}`;
  return `fruit:${clean && clean !== 'potato' ? clean : 'mango'}`;
}

export const REJECT_REASONS = [
  'সবজি শেষ হয়ে গেছে',
  'এলাকার বাইরে',
  'আজ ডেলিভারি সম্ভব নয়',
  'অন্যান্য কারণ',
];

export type PromoTheme = 'green' | 'amber' | 'red';

export interface PromoHistoryEntry {
  version: number;
  badge: string;
  title: string;
  message: string;
  publishedAt: string;
}

export interface PromoAd {
  isActive: boolean;
  badge: string;
  title: string;
  message: string;
  imageUrl: string;
  ctaLabel?: string;
  theme: PromoTheme;
  version: number;
  publishedAt?: string | null;
  updatedAt?: string | null;
  history: PromoHistoryEntry[];
}

export const DEFAULT_PROMO: PromoAd = {
  isActive: false,
  badge: 'আজকের অফার',
  title: '',
  message: '',
  imageUrl: '',
  ctaLabel: 'অফার দেখুন',
  theme: 'green',
  version: 0,
  publishedAt: null,
  updatedAt: null,
  history: [],
};

export const DEFAULT_SETTINGS: Omit<ShopSettings, 'updatedAt' | 'lastPriceUpdateAt'> = {
  isOpen: true,
  shopName: 'সবজিওয়ালা',
  phone: '01711000000',
  whatsapp: '8801711000000',
  paidDeliveryCharge: 30,
  freeDeliveryMinOrder: 300,
  deliverySlots: [
    'সকাল ৮:০০ – ১০:০০',
    'সকাল ১০:০০ – ১২:০০',
    'দুপুর ১২:০০ – ২:০০',
    'বিকাল ৪:০০ – ৬:০০',
    'সন্ধ্যা ৬:০০ – ৮:০০',
  ],
  priceStep: 5,
  reminderMinutes: 10,
  loyaltyEnabled: true,
  loyaltyPointsUnit: 10,
  loyaltyMoneyValue: 10,
  loyaltyEarnSpendUnit: 100,
  loyaltyEarnPoints: 5,
  discountEnabled: true,
  discountStartAt: null,
  discountEndAt: null,
  discountReminderVersion: 0,
  shopClosedNotice:
    'এখন দোকান বন্ধ আছে। আপনি চাইলে অগ্রিম অর্ডার করে রাখতে পারেন; সকাল ৭টা থেকে ৮টার মধ্যে ডেলিভারি পেয়ে যাবেন।',
  productDiscounts: {},
  deliveryModes: [
    {
      id: 'mode_1h',
      labelBn: '১ ঘণ্টার মধ্যে লাগবে',
      labelEn: 'Within 1 hour',
      descriptionBn: 'জরুরি দ্রুত ডেলিভারি',
      descriptionEn: 'Express urgent delivery',
      charge: 50,
      freeAboveMinOrder: false,
      isCustom: false,
      isActive: true,
    },
    {
      id: 'mode_2h',
      labelBn: '২ ঘণ্টার মধ্যে লাগবে',
      labelEn: 'Within 2 hours',
      descriptionBn: 'স্ট্যান্ডার্ড দ্রুত ডেলিভারি',
      descriptionEn: 'Standard fast delivery',
      charge: 30,
      freeAboveMinOrder: false,
      isCustom: false,
      isActive: true,
    },
    {
      id: 'mode_flexible',
      labelBn: 'আপনারা যখন খুশি তখন দিতে পারেন',
      labelEn: 'Any convenient time (Flexible)',
      descriptionBn: 'সুবিধামতো সময়ে পৌঁছে দেওয়া হবে',
      descriptionEn: 'Delivered at our next convenient slot',
      charge: 20,
      freeAboveMinOrder: true,
      isCustom: false,
      isActive: true,
    },
    {
      id: 'mode_custom',
      labelBn: 'কাস্টম সময় নির্ধারণ করুন',
      labelEn: 'Set custom time',
      descriptionBn: 'নিজের সুবিধামতো সময় বা ঘণ্টা লিখে দিন',
      descriptionEn: 'Write your preferred time or hours',
      charge: 40,
      freeAboveMinOrder: false,
      isCustom: true,
      isActive: true,
    },
  ],
  policies: {
    terms: {
      titleBn: 'শর্তাবলী (Terms & Conditions)',
      titleEn: 'Terms & Conditions',
      contentBn:
        'সবজিওয়ালা থেকে অর্ডার করার মাধ্যমে আপনি আমাদের নির্ধারিত নিয়মাবলীতে সম্মত হচ্ছেন।\n\n১. বাজারদরের পরিবর্তনের কারণে পণ্যের দাম যেকোনো সময় আপডেট হতে পারে; অর্ডার কনফার্মের সময়কার দামই চূড়ান্ত হিসেবে গণ্য হবে।\n২. সঠিক মোবাইল নম্বর ও পূর্ণ ঠিকানা প্রদান করা কাস্টমারের দায়িত্ব।\n৩. অর্ডার গৃহীত (Accepted) হওয়ার পর সেটি বাতিল করা সম্ভব নয়।',
      contentEn:
        'By placing an order with Sobjiwala, you agree to our standard service terms.\n\n1. Product prices may update with daily market rates; the confirmed order price is final.\n2. Please provide a valid phone number and complete delivery address.\n3. Once an order is accepted by the shop, it cannot be cancelled.',
      updatedAt: null,
    },
    privacy: {
      titleBn: 'গোপনীয়তা নীতি (Privacy Policy)',
      titleEn: 'Privacy Policy',
      contentBn:
        'আপনার ব্যক্তিগত তথ্যের নিরাপত্তা আমাদের কাছে অত্যন্ত গুরুত্বপূর্ণ।\n\n১. আপনার নাম, মোবাইল নম্বর, ঠিকানা ও লোকেশন শুধুমাত্র অর্ডার ডেলিভারি ও গ্রাহক সেবার কাজে ব্যবহার করা হয়।\n২. আপনার তথ্য কোনো তৃতীয় পক্ষের কাছে বিক্রি বা শেয়ার করা হয় না।\n৩. আপনি যেকোনো সময় প্রোফাইল থেকে আপনার তথ্য আপডেট বা ঠিকানা মুছে ফেলতে পারবেন।',
      contentEn:
        'Your personal privacy is important to us.\n\n1. Your name, phone number, address, and location are used solely to fulfill deliveries and support.\n2. We never sell or share your personal information with third parties.\n3. You may update your profile or delete saved addresses at any time.',
      updatedAt: null,
    },
    refund: {
      titleBn: 'রিটার্ন ও রিফান্ড নীতি (Return/Refund)',
      titleEn: 'Return & Refund Policy',
      contentBn:
        'আমরা সবসময় তাজা ও মানসম্মত পণ্য সরবরাহের চেষ্টা করি।\n\n১. ডেলিভারির সময় পণ্যটি দেখে গ্রহণ করার অনুরোধ করা হচ্ছে।\n২. কোনো পণ্য নষ্ট, পচা বা কম পরিমাণে পেলে ডেলিভারির ২ ঘণ্টার মধ্যে ছবি বা অভিযোগ সেকশনের মাধ্যমে জানান।\n৩. যাচাই সাপেক্ষে পণ্য বদলে দেওয়া বা পরবর্তী অর্ডারে সমপরিমাণ মূল্য সমন্বয়/রিফান্ড করা হবে।',
      contentEn:
        'We strive to deliver fresh, top-quality produce.\n\n1. Please inspect your items upon delivery.\n2. If any item is damaged, spoiled, or missing, report it within 2 hours via our Complaint section or phone.\n3. Verified claims will be replaced or refunded/adjusted on your next order.',
      updatedAt: null,
    },
    delivery: {
      titleBn: 'ডেলিভারি নীতি (Delivery Policy)',
      titleEn: 'Delivery Policy',
      contentBn:
        'দ্রুত ও নিরাপদ ডেলিভারি নিশ্চিত করতে আমাদের নিয়মাবলী:\n\n১. চেকআউটে নির্বাচিত ডেলিভারি মোড ও সময় অনুযায়ী চার্জ নির্ধারিত হয়।\n২. দোকান বন্ধ থাকলে আপনি অগ্রিম অর্ডার করে রাখতে পারেন—যা পরবর্তী সকাল ৭টা থেকে ৮টার মধ্যে পৌঁছে দেওয়া হবে।\n৩. প্রাকৃতিক দুর্যোগ বা যানজটের কারণে সামান্য বিলম্ব হলে আমাদের টিম আপনাকে জানিয়ে দেবে।',
      contentEn:
        'Our delivery service guidelines:\n\n1. Delivery charges depend on the delivery speed/mode chosen at checkout.\n2. When the shop is closed, you may place a pre-order for delivery tomorrow between 7:00 AM and 8:00 AM.\n3. We will inform you promptly if weather or traffic causes any slight delay.',
      updatedAt: null,
    },
  },
  areasConfig: {
    areas: [],
    userAreaMap: {},
    allowUnassignedDiscount: false,
  },
};

export interface DeliveryMode {
  id: string;
  labelBn: string;
  labelEn: string;
  descriptionBn: string;
  descriptionEn: string;
  charge: number;
  freeAboveMinOrder: boolean;
  isCustom: boolean;
  isActive: boolean;
}

export const DEFAULT_DELIVERY_MODES: DeliveryMode[] = DEFAULT_SETTINGS.deliveryModes;

export type PolicyKey = 'terms' | 'privacy' | 'refund' | 'delivery';

export interface PolicyDoc {
  titleBn: string;
  titleEn: string;
  contentBn: string;
  contentEn: string;
  updatedAt: string | null;
}

export type PoliciesConfig = Record<PolicyKey, PolicyDoc>;

export const DEFAULT_POLICIES: PoliciesConfig = DEFAULT_SETTINGS.policies;

export interface AreaZone {
  id: string;
  name: string;
  discountEnabled: boolean;
}

export interface AreasConfig {
  areas: AreaZone[];
  userAreaMap: Record<string, string>;
  allowUnassignedDiscount: boolean;
}

export const DEFAULT_AREAS_CONFIG: AreasConfig = {
  areas: [],
  userAreaMap: {},
  allowUnassignedDiscount: false,
};

export type DiscountType = 'percent' | 'fixed';

export interface ProductDiscountConfig {
  enabled: boolean;
  type: DiscountType;
  value: number;
}

export type ComboSlug = 'family' | 'bachelor' | 'discount' | 'ready_to_cook';

export interface ComboItem {
  productId: string;
  qty: number;
}

export interface ComboPackage {
  id: string;
  slug: ComboSlug;
  nameBn: string;
  nameEn: string;
  subtitleBn: string;
  subtitleEn: string;
  isVisible: boolean;
  discountEnabled: boolean;
  overridePrice: number | null;
  items: ComboItem[];
}

export const DEFAULT_SHOP_CLOSED_NOTICE =
  'এখন দোকান বন্ধ আছে। আপনি চাইলে অগ্রিম অর্ডার করে রাখতে পারেন; সকাল ৭টা থেকে ৮টার মধ্যে ডেলিভারি পেয়ে যাবেন।';

export const DEFAULT_SHOP_CLOSED_NOTICE_EN =
  'The shop is currently closed. You can place a pre-order now for delivery tomorrow between 7:00 AM and 8:00 AM.';

export const DEFAULT_COMBOS: ComboPackage[] = [
  {
    id: 'combo_discount',
    slug: 'discount',
    nameBn: 'ডিসকাউন্ট কম্বো',
    nameEn: 'Discount Combo',
    subtitleBn: 'বিশেষ ছাড়ে সেরা সবজির সাশ্রয়ী প্যাকেজ',
    subtitleEn: 'Special discounted bundle with extra savings',
    isVisible: true,
    discountEnabled: false,
    overridePrice: null,
    items: [],
  },
  {
    id: 'combo_family',
    slug: 'family',
    nameBn: 'ফ্যামিলি কম্বো',
    nameEn: 'Family Combo',
    subtitleBn: 'পুরো পরিবারের কয়েক দিনের তাজা বাজার একসাথে',
    subtitleEn: 'Fresh multi-day grocery pack for the whole family',
    isVisible: true,
    discountEnabled: false,
    overridePrice: null,
    items: [],
  },
  {
    id: 'combo_bachelor',
    slug: 'bachelor',
    nameBn: 'ব্যাচেলর কম্বো',
    nameEn: 'Bachelor Combo',
    subtitleBn: 'কম বাজেটে সহজ ও দ্রুত রান্নার দরকারি বাজার',
    subtitleEn: 'Budget-friendly essentials for quick solo cooking',
    isVisible: true,
    discountEnabled: false,
    overridePrice: null,
    items: [],
  },
  {
    id: 'combo_ready_to_cook',
    slug: 'ready_to_cook',
    nameBn: 'রেডি টু কুক কম্বো',
    nameEn: 'Ready to Cook Combo',
    subtitleBn: 'কাটা ও পরিষ্কার করা বাজার — সরাসরি চুলায় রান্না',
    subtitleEn: 'Pre-cut and cleaned pack ready for instant cooking',
    isVisible: true,
    discountEnabled: false,
    overridePrice: null,
    items: [],
  },
];

export type FeedbackType = 'review' | 'complaint';

export type FeedbackStatus = 'open' | 'reviewed' | 'resolved';

export interface FeedbackItem {
  id: string;
  type: FeedbackType;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  orderId: string;
  orderNumber: string;
  rating: number | null;
  subject: string;
  message: string;
  status: FeedbackStatus;
  adminReply: string;
  repliedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export const COMPLAINT_SUBJECTS: Array<{ key: string; bn: string; en: string }> = [
  { key: 'quality', bn: 'পণ্যের মান খারাপ / পচা', en: 'Poor quality / spoiled item' },
  { key: 'missing', bn: 'অর্ডারে পণ্য কম ছিল', en: 'Missing or wrong item' },
  { key: 'delay', bn: 'ডেলিভারিতে দেরি হয়েছে', en: 'Late delivery' },
  { key: 'price', bn: 'দাম বা বিল নিয়ে সমস্যা', en: 'Pricing or billing issue' },
  { key: 'behavior', bn: 'রাইডার / ব্যবহার নিয়ে অভিযোগ', en: 'Delivery service / behavior' },
  { key: 'other', bn: 'অন্যান্য অভিযোগ', en: 'Other complaint' },
];

export type ReferralStatus = 'pending' | 'rewarded' | 'rejected';

export interface ReferralSettings {
  isEnabled: boolean;
  isVisibleToCustomers: boolean;
  referrerPoints: number;
  refereeBonusEnabled: boolean;
  refereePoints: number;
  minOrderAmount: number;
  updatedAt?: string | null;
}

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  isEnabled: true,
  isVisibleToCustomers: true,
  referrerPoints: 50,
  refereeBonusEnabled: true,
  refereePoints: 20,
  minOrderAmount: 300,
  updatedAt: null,
};

export interface ReferralRecord {
  id: string;
  referrerId: string;
  refereeId: string;
  referralCode: string;
  referrerName: string;
  referrerPhone: string;
  refereeName: string;
  refereePhone: string;
  deviceId: string;
  referrerDeviceId: string;
  qualifyingOrderId: string;
  qualifyingOrderNumber: string;
  orderAmount: number;
  referrerPointsAwarded: number;
  refereePointsAwarded: number;
  status: ReferralStatus;
  rejectionReason: string;
  rewardedAt?: string | null;
  resolvedBy?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}


