import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  MARKET_MAP,
  STATUS_LABELS,
  UNIT_LABELS,
  type MarketKey,
  type OrderStatus,
  type VegCategory,
  type VegUnit,
} from '../types';
import { formatBnTime, parseDateValue, toBnNumber } from '../utils/bengali';

export type AppLang = 'bn' | 'en';

export const LANG_STORAGE_KEY = 'sobjiwala_lang_v1';

export function getSavedLang(): AppLang {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    return raw === 'en' ? 'en' : 'bn';
  } catch {
    return 'bn';
  }
}

const UNIT_LABELS_EN: Record<VegUnit, string> = {
  kg: 'kg',
  piece: 'pc',
  bundle: 'bundle',
  hali: 'hali (4 pcs)',
  dozen: 'dozen',
};

const CATEGORY_LABELS_EN: Record<'all' | VegCategory, string> = {
  all: 'All',
  leafy: 'Leafy',
  fruit: 'Fruit Veg',
  root: 'Roots',
  spice: 'Spices',
};

const STATUS_LABELS_EN: Record<OrderStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  on_the_way: 'On the way',
  delivered: 'Delivered',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

const MARKET_EN: Record<
  MarketKey,
  { label: string; shortLabel: string; subtitle: string; emptyHint: string }
> = {
  veg: {
    label: 'Vegetable Market',
    shortLabel: 'Vegetables',
    subtitle: 'Fresh greens, veggies & spices',
    emptyHint: 'No vegetables added yet.',
  },
  fish: {
    label: 'Fish Market',
    shortLabel: 'Fish',
    subtitle: 'Fresh river & local fish',
    emptyHint: 'Fish items are coming soon. Call the shop to order.',
  },
  meat: {
    label: 'Meat Market',
    shortLabel: 'Meat',
    subtitle: 'Beef, mutton & chicken cuts',
    emptyHint: 'Meat items are coming soon. Call the shop to order.',
  },
  fruit: {
    label: 'Fruit Market',
    shortLabel: 'Fruits',
    subtitle: 'Fresh seasonal fruits',
    emptyHint: 'Fruit items are coming soon. Call the shop to order.',
  },
  ready_to_cook: {
    label: 'Ready to Cook',
    shortLabel: 'Ready to Cook',
    subtitle: 'Cut potato, onion, veggies, fish & meat — ready to cook',
    emptyHint: 'Ready-to-cook items are coming soon. Call the shop to order.',
  },
};

const PRODUCT_NAME_EN_BY_ID: Record<string, string> = {
  // Vegetables
  potato: 'Potato',
  onion: 'Onion',
  tomato: 'Tomato',
  brinjal: 'Brinjal (Eggplant)',
  spinach: 'Spinach',
  garlic: 'Garlic',
  ginger: 'Ginger',
  okra: 'Okra (Lady Finger)',
  potol: 'Pointed Gourd (Potol)',
  kochu: 'Taro Root (Kochu)',
  lau: 'Bottle Gourd (Lau)',
  kumra: 'Pumpkin',
  red_spinach: 'Red Spinach',
  green_chili: 'Green Chili',
  lemon: 'Lemon',
  coriander: 'Coriander Leaves',
  carrot: 'Carrot',
  cauliflower: 'Cauliflower',
  cabbage: 'Cabbage',
  cucumber: 'Cucumber',
  // Fish
  fish_rohu: 'Rohu Fish',
  fish_katla: 'Katla Fish',
  fish_hilsa: 'Hilsa (Ilish)',
  fish_tilapia: 'Tilapia Fish',
  fish_pangas: 'Pangas Fish',
  fish_shrimp: 'Shrimp',
  // Meat
  meat_beef: 'Beef',
  meat_mutton: 'Mutton',
  meat_broiler: 'Broiler Chicken',
  meat_sonali: 'Sonali Chicken',
  meat_duck: 'Duck Meat',
  // Fruit
  fruit_mango: 'Ripe Mango',
  fruit_banana: 'Banana',
  fruit_apple: 'Apple',
  fruit_orange: 'Orange',
  fruit_guava: 'Guava',
  fruit_coconut: 'Green Coconut',
  // Ready to Cook
  rtc_potato: 'Cut Potato',
  rtc_onion: 'Sliced Onion',
  rtc_mixed_veg: 'Mixed Cut Vegetables',
  rtc_potol_okra: 'Cut Potol & Okra',
  rtc_garlic: 'Peeled Garlic',
  rtc_fish_rohu: 'Cleaned & Cut Rohu Fish',
  rtc_fish_shrimp: 'Cleaned Shrimp',
  rtc_meat_chicken: 'Cut & Ready Chicken',
};

const PRODUCT_NAME_EN_BY_BN: Record<string, string> = {
  'আলু': 'Potato',
  'পেঁয়াজ': 'Onion',
  'টমেটো': 'Tomato',
  'বেগুন': 'Brinjal (Eggplant)',
  'পালং শাক': 'Spinach',
  'রসুন': 'Garlic',
  'আদা': 'Ginger',
  'ঢেঁড়স': 'Okra (Lady Finger)',
  'পটল': 'Pointed Gourd (Potol)',
  'কচুর মুখী': 'Taro Root (Kochu)',
  'লাউ': 'Bottle Gourd (Lau)',
  'কুমড়া': 'Pumpkin',
  'লাল শাক': 'Red Spinach',
  'কাঁচা মরিচ': 'Green Chili',
  'লেবু': 'Lemon',
  'ধনেপাতা': 'Coriander Leaves',
  'গাজর': 'Carrot',
  'ফুলকপি': 'Cauliflower',
  'বাঁধাকপি': 'Cabbage',
  'শসা': 'Cucumber',
  'রুই মাছ': 'Rohu Fish',
  'কাতলা মাছ': 'Katla Fish',
  'ইলিশ মাছ': 'Hilsa (Ilish)',
  'তেলাপিয়া মাছ': 'Tilapia Fish',
  'পাঙ্গাস মাছ': 'Pangas Fish',
  'চিংড়ি মাছ': 'Shrimp',
  'গরুর মাংস': 'Beef',
  'খাসির মাংস': 'Mutton',
  'ব্রয়লার মুরগি': 'Broiler Chicken',
  'সোনালী মুরগি': 'Sonali Chicken',
  'হাঁসের মাংস': 'Duck Meat',
  'পাকা আম': 'Ripe Mango',
  'সবরি কলা': 'Banana',
  'আপেল': 'Apple',
  'কমলা': 'Orange',
  'পেয়ারা': 'Guava',
  'ডাব': 'Green Coconut',
  'কাটা আলু': 'Cut Potato',
  'কাটা পেঁয়াজ': 'Sliced Onion',
  'মিক্সড কাটা সবজি': 'Mixed Cut Vegetables',
  'কাটা পটল ও ঢেঁড়স': 'Cut Potol & Okra',
  'ছোলা রসুন': 'Peeled Garlic',
  'কাটা ও পরিষ্কার রুই মাছ': 'Cleaned & Cut Rohu Fish',
  'পরিষ্কার চিংড়ি মাছ': 'Cleaned Shrimp',
  'কাটা ও রেডি মুরগির মাংস': 'Cut & Ready Chicken',
};

export function getEnglishProductName(id: string | undefined, name: string): string {
  if (id && PRODUCT_NAME_EN_BY_ID[id]) return PRODUCT_NAME_EN_BY_ID[id];
  return PRODUCT_NAME_EN_BY_BN[name.trim()] || '';
}

export function getEnglishMarketLabel(key: MarketKey): string {
  return MARKET_EN[key]?.label || '';
}

const SLOT_EN_MAP: Record<string, string> = {
  'সকাল ৮:০০ – ১০:০০': 'Morning 8:00 – 10:00 AM',
  'সকাল ১০:০০ – ১২:০০': 'Morning 10:00 – 12:00 PM',
  'দুপুর ১২:০০ – ২:০০': 'Noon 12:00 – 2:00 PM',
  'বিকাল ৪:০০ – ৬:০০': 'Afternoon 4:00 – 6:00 PM',
  'সন্ধ্যা ৬:০০ – ৮:০০': 'Evening 6:00 – 8:00 PM',
  'দ্রুত ডেলিভারি (১ ঘণ্টার মধ্যে)': 'Express Delivery (within 1 hour)',
  'নির্ধারিত সময়': 'Scheduled slot',
};

const REASON_EN_MAP: Record<string, string> = {
  'সবজি শেষ হয়ে গেছে': 'Out of stock',
  'এলাকার বাইরে': 'Outside delivery area',
  'আজ ডেলিভারি সম্ভব নয়': 'Delivery unavailable today',
  'অন্যান্য কারণ': 'Other reason',
};

const ADDR_LABEL_EN_MAP: Record<string, string> = {
  'বাসা': 'Home',
  'অফিস': 'Office',
  'অন্যান্য': 'Other',
};

function formatEnTime(ts?: string | Date | number | null): string {
  const date = parseDateValue(ts);
  if (!date) return 'Not updated yet';

  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  const timeStr = `${h12}:${minutes} ${ampm}`;

  if (isToday) return `Today ${timeStr}`;
  if (isYesterday) return `Yesterday ${timeStr}`;

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()} ${months[date.getMonth()]}, ${timeStr}`;
}

export interface LanguageContextValue {
  lang: AppLang;
  isEn: boolean;
  setLang: (next: AppLang) => void;
  toggleLang: () => void;
  tr: (bn: string, en: string) => string;
  num: (value: number | string | undefined | null) => string;
  taka: (amount: number | undefined | null) => string;
  qty: (value: number, unit: VegUnit) => string;
  time: (ts?: string | Date | number | null) => string;
  unitLabel: (unit: VegUnit) => string;
  catLabel: (cat: 'all' | VegCategory) => string;
  statusLabel: (status: OrderStatus) => string;
  marketLabel: (key: MarketKey) => string;
  marketShort: (key: MarketKey) => string;
  marketSubtitle: (key: MarketKey) => string;
  marketEmptyHint: (key: MarketKey) => string;
  productName: (id: string | undefined, name: string) => string;
  slotLabel: (slot: string) => string;
  reasonLabel: (reason: string) => string;
  addrLabelText: (label: string) => string;
  shopNameText: (name?: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLang>(() => getSavedLang());

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const toggleLang = useCallback(() => {
    setLang(lang === 'bn' ? 'en' : 'bn');
  }, [lang, setLang]);

  const value = useMemo<LanguageContextValue>(() => {
    const isEn = lang === 'en';
    const tr = (bn: string, en: string) => (isEn ? en : bn);
    const num = (v: number | string | undefined | null) => {
      if (v === undefined || v === null || Number.isNaN(v)) return isEn ? '0' : '০';
      return isEn ? String(v) : toBnNumber(v);
    };
    const taka = (amount: number | undefined | null) => {
      const n = Number(amount ?? 0);
      const rounded = Number.isInteger(n) ? n : Number(n.toFixed(1));
      return isEn ? `৳${rounded}` : `${toBnNumber(rounded)} টাকা`;
    };
    const qty = (q: number, unit: VegUnit) => {
      if (unit === 'kg') {
        if (q > 0 && q < 1) {
          const grams = Math.round(q * 1000);
          return isEn ? `${grams} g` : `${toBnNumber(grams)} গ্রাম`;
        }
        const clean = Number.isInteger(q) ? q : Number(q.toFixed(2));
        return isEn ? `${clean} kg` : `${toBnNumber(clean)} কেজি`;
      }
      const clean = Number.isInteger(q) ? q : Number(q.toFixed(1));
      return isEn ? `${clean} ${UNIT_LABELS_EN[unit]}` : `${toBnNumber(clean)} ${UNIT_LABELS[unit]}`;
    };
    const time = (ts?: string | Date | number | null) =>
      isEn ? formatEnTime(ts) : formatBnTime(ts);
    const unitLabel = (unit: VegUnit) => (isEn ? UNIT_LABELS_EN[unit] : UNIT_LABELS[unit]);
    const catLabel = (cat: 'all' | VegCategory) =>
      isEn ? CATEGORY_LABELS_EN[cat] : CATEGORY_LABELS[cat];
    const statusLabel = (status: OrderStatus) =>
      isEn ? STATUS_LABELS_EN[status] : STATUS_LABELS[status];
    const marketLabel = (key: MarketKey) =>
      isEn ? MARKET_EN[key].label : MARKET_MAP[key].label;
    const marketShort = (key: MarketKey) =>
      isEn ? MARKET_EN[key].shortLabel : MARKET_MAP[key].shortLabel;
    const marketSubtitle = (key: MarketKey) =>
      isEn ? MARKET_EN[key].subtitle : MARKET_MAP[key].subtitle;
    const marketEmptyHint = (key: MarketKey) =>
      isEn ? MARKET_EN[key].emptyHint : MARKET_MAP[key].emptyHint;
    const productName = (id: string | undefined, name: string) => {
      if (!isEn) return name;
      if (id && PRODUCT_NAME_EN_BY_ID[id]) return PRODUCT_NAME_EN_BY_ID[id];
      return PRODUCT_NAME_EN_BY_BN[name.trim()] || name;
    };
    const slotLabel = (slot: string) => (isEn ? SLOT_EN_MAP[slot] || slot : slot);
    const reasonLabel = (reason: string) => (isEn ? REASON_EN_MAP[reason] || reason : reason);
    const addrLabelText = (label: string) => (isEn ? ADDR_LABEL_EN_MAP[label] || label : label);
    const shopNameText = (name?: string) => {
      const clean = (name || '').trim();
      if (!isEn) return clean || 'সবজিওয়ালা';
      if (!clean || clean === 'সবজিওয়ালা') return 'Sobjiwala';
      return clean;
    };

    return {
      lang,
      isEn,
      setLang,
      toggleLang,
      tr,
      num,
      taka,
      qty,
      time,
      unitLabel,
      catLabel,
      statusLabel,
      marketLabel,
      marketShort,
      marketSubtitle,
      marketEmptyHint,
      productName,
      slotLabel,
      reasonLabel,
      addrLabelText,
      shopNameText,
    };
  }, [lang, setLang, toggleLang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}
