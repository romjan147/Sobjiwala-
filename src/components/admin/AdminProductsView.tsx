import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  Camera,
  Sparkles,
  X,
  Percent,
} from 'lucide-react';
import {
  MARKETS,
  buildMarketIconKey,
  getProductMarket,
  type DiscountType,
  type MarketKey,
  type Product,
  type ShopSettings,
  type VegCategory,
  type VegUnit,
} from '../../types';
import {
  compressImageToDataUrl,
  getDateKey,
} from '../../utils/bengali';
import {
  SEED_EXTRA_MARKET_PRODUCTS,
  SEED_PRODUCTS,
  SEED_READY_TO_COOK_PRODUCTS,
} from '../../data/seedProducts';
import { buildStoreConfigPayload, supabase } from '../../lib/supabase';
import { getProductDiscount } from '../../utils/pricing';
import { VegVisual } from '../VegVisual';
import { ScrollableTabBar } from '../ScrollableTabBar';
import { useLanguage } from '../../context/LanguageContext';

interface AdminProductsViewProps {
  products: Product[];
  settings: ShopSettings;
  onSettingsChange: (next: ShopSettings) => void;
  onProductDeleted?: (productId: string) => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const EMPTY_FORM = {
  market: 'veg' as MarketKey,
  name: '',
  imageUrl: '',
  iconKey: 'potato',
  category: 'fruit' as VegCategory,
  unit: 'kg' as VegUnit,
  price: 50,
  minOrder: 0.25,
  stockQty: -1,
  isAvailable: true,
  isHidden: false,
  discountEnabled: false,
  discountType: 'percent' as DiscountType,
  discountValue: 10,
};

export const AdminProductsView: React.FC<AdminProductsViewProps> = ({
  products,
  settings,
  onSettingsChange,
  onProductDeleted,
  onBack,
  onToast,
}) => {
  const { tr, num, taka, unitLabel, catLabel, marketLabel, marketShort, productName } =
    useLanguage();
  const [marketFilter, setMarketFilter] = useState<'all' | MarketKey>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [togglingGlobalDiscount, setTogglingGlobalDiscount] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedingExtra, setSeedingExtra] = useState(false);
  const [seedingRtc, setSeedingRtc] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const topAnchorRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!formOpen) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    topAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const t = window.setTimeout(() => {
      nameInputRef.current?.focus({ preventScroll: true });
    }, 180);
    return () => window.clearTimeout(t);
  }, [formOpen, editing?.id]);

  const openAdd = () => {
    setEditing(null);
    const defaultMarket: MarketKey = marketFilter === 'all' ? 'veg' : marketFilter;
    setForm({
      ...EMPTY_FORM,
      market: defaultMarket,
      iconKey: buildMarketIconKey(defaultMarket, ''),
      minOrder: defaultMarket === 'fish' || defaultMarket === 'meat' ? 0.5 : 0.25,
    });
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    const existingDisc = settings.productDiscounts?.[p.id];
    setEditing(p);
    setForm({
      market: getProductMarket(p),
      name: p.name,
      imageUrl: p.imageUrl,
      iconKey: p.iconKey,
      category: p.category,
      unit: p.unit,
      price: p.price,
      minOrder: p.minOrder,
      stockQty: p.stockQty,
      isAvailable: p.isAvailable,
      isHidden: p.isHidden,
      discountEnabled: Boolean(existingDisc?.enabled),
      discountType: existingDisc?.type === 'fixed' ? 'fixed' : 'percent',
      discountValue: existingDisc?.value ?? 10,
    });
    setFormOpen(true);
  };

  const handleToggleGlobalDiscount = async () => {
    setTogglingGlobalDiscount(true);
    try {
      const nextEnabled = !settings.discountEnabled;
      const nextSettings: ShopSettings = {
        ...settings,
        discountEnabled: nextEnabled,
      };
      const { error } = await supabase.from('settings').upsert(
        buildStoreConfigPayload({
          discountEnabled: nextSettings.discountEnabled,
          discountStartAt: nextSettings.discountStartAt ?? null,
          discountEndAt: nextSettings.discountEndAt ?? null,
          discountReminderVersion: nextSettings.discountReminderVersion ?? 0,
          shopClosedNotice: nextSettings.shopClosedNotice,
          productDiscounts: nextSettings.productDiscounts,
        })
      );
      if (error) throw error;
      onSettingsChange(nextSettings);
      onToast(
        nextEnabled
          ? tr('গ্লোবাল ডিসকাউন্ট চালু হয়েছে — কাস্টমাররা ছাড় দেখতে পাবেন!', 'Global discount ON — customers can see discounts!')
          : tr('গ্লোবাল ডিসকাউন্ট বন্ধ করা হয়েছে — সব ছাড় লুকানো আছে।', 'Global discount OFF — all discounts are hidden.'),
        'info'
      );
    } catch (err) {
      onToast(
        (err as Error)?.message || tr('ডিসকাউন্ট সেটিংস আপডেট করা যায়নি।', 'Could not update discount setting.'),
        'error'
      );
    } finally {
      setTogglingGlobalDiscount(false);
    }
  };

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 420, 320, 0.65);
      setForm((prev) => ({ ...prev, imageUrl: dataUrl }));
      onToast(
        tr('ছবি ছোট করে প্রস্তুত করা হয়েছে।', 'Photo compressed and ready.'),
        'success'
      );
    } catch {
      onToast(tr('ছবি আপলোড করতে সমস্যা হয়েছে।', 'Could not upload photo.'), 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim().slice(0, 80);
    if (!cleanName) {
      onToast(tr('পণ্যের নাম লিখুন।', 'Please enter a product name.'), 'error');
      return;
    }

    setSaving(true);
    try {
      const safePrice = Math.max(0, Math.min(100000, Number(form.price) || 0));
      const safeMin = Math.max(0.1, Math.min(1000, Number(form.minOrder) || 0.25));
      const safeStock = Math.max(-1, Math.min(100000, Number(form.stockQty)));

      const nextIconKey = buildMarketIconKey(form.market, form.iconKey);
      const dbCategory: VegCategory = form.market === 'veg' ? form.category : 'fruit';

      let targetId = editing?.id ?? '';
      if (editing) {
        const { error } = await supabase
          .from('products')
          .update({
            name: cleanName,
            image_url: form.imageUrl.slice(0, 250000),
            icon_key: nextIconKey,
            category: dbCategory,
            unit: form.unit,
            yesterday_price: editing.price !== safePrice ? editing.price : editing.yesterdayPrice,
            price: safePrice,
            min_order: safeMin,
            stock_qty: safeStock,
            is_available: form.isAvailable,
            is_hidden: form.isHidden,
            updated_at: new Date().toISOString(),
          })
          .eq('id', editing.id);
        if (error) throw error;
        onToast(
          tr(`${cleanName} আপডেট হয়েছে।`, `${cleanName} updated.`),
          'success'
        );
      } else {
        const slug = `${form.market}_${Date.now()}`;
        targetId = slug;
        const { error } = await supabase.from('products').insert({
          id: slug,
          name: cleanName,
          image_url: form.imageUrl.slice(0, 250000),
          icon_key: nextIconKey,
          category: dbCategory,
          unit: form.unit,
          price: safePrice,
          yesterday_price: safePrice,
          min_order: safeMin,
          stock_qty: safeStock,
          is_available: form.isAvailable,
          is_hidden: form.isHidden,
          sort_order: products.length + 1,
        });
        if (error) throw error;
        onToast(
          tr(
            `${cleanName} (${marketLabel(form.market)}) যোগ হয়েছে!`,
            `Added ${cleanName} to ${marketLabel(form.market)}!`
          ),
          'success'
        );
      }

      // Persist per-product discount in settings.id = 'store_config'
      const nextDiscounts = { ...(settings.productDiscounts || {}) };
      const safeDiscVal = Math.max(0, Number(form.discountValue) || 0);
      if (form.discountEnabled && safeDiscVal > 0) {
        nextDiscounts[targetId] = {
          enabled: true,
          type: form.discountType,
          value: form.discountType === 'percent' ? Math.min(95, safeDiscVal) : safeDiscVal,
        };
      } else {
        delete nextDiscounts[targetId];
      }
      const nextSettings: ShopSettings = { ...settings, productDiscounts: nextDiscounts };
      const { error: cfgErr } = await supabase.from('settings').upsert(
        buildStoreConfigPayload({
          discountEnabled: nextSettings.discountEnabled,
          discountStartAt: nextSettings.discountStartAt ?? null,
          discountEndAt: nextSettings.discountEndAt ?? null,
          discountReminderVersion: nextSettings.discountReminderVersion ?? 0,
          shopClosedNotice: nextSettings.shopClosedNotice,
          productDiscounts: nextSettings.productDiscounts,
        })
      );
      if (!cfgErr) {
        onSettingsChange(nextSettings);
      }

      setFormOpen(false);
      setEditing(null);
    } catch (error) {
      onToast(
        (error as Error)?.message || tr('পণ্য সেভ করা যায়নি।', 'Could not save item.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleHide = async (p: Product) => {
    const displayName = productName(p.id, p.name);
    try {
      const { error } = await supabase
        .from('products')
        .update({
          is_hidden: !p.isHidden,
          updated_at: new Date().toISOString(),
        })
        .eq('id', p.id);
      if (error) throw error;
      onToast(
        !p.isHidden
          ? tr(
              `${displayName} কাস্টমার অ্যাপ থেকে লুকানো হয়েছে।`,
              `${displayName} is now hidden from customers.`
            )
          : tr(
              `${displayName} এখন কাস্টমার অ্যাপে দেখাবে।`,
              `${displayName} is now visible to customers.`
            ),
        'info'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message || tr('পরিবর্তন করা যায়নি।', 'Could not update item.'),
        'error'
      );
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const deletedId = deleteTarget.id;
    const displayName = productName(deleteTarget.id, deleteTarget.name);
    try {
      const { error } = await supabase.from('products').delete().eq('id', deletedId);
      if (error) throw error;
      onProductDeleted?.(deletedId);
      onToast(
        tr(`${displayName} মুছে ফেলা হয়েছে।`, `${displayName} deleted.`),
        'info'
      );
      setDeleteTarget(null);
    } catch (error) {
      onToast(
        (error as Error)?.message || tr('পণ্য মুছে ফেলা যায়নি।', 'Could not delete item.'),
        'error'
      );
    }
  };

  const handleSeed20Products = async () => {
    setSeeding(true);
    try {
      const dateKey = getDateKey();
      const nowIso = new Date().toISOString();
      const rows = SEED_PRODUCTS.map((p) => ({
        id: p.id,
        name: p.name,
        image_url: p.imageUrl,
        icon_key: p.iconKey,
        category: p.category,
        unit: p.unit,
        price: p.price,
        yesterday_price: p.yesterdayPrice,
        min_order: p.minOrder,
        stock_qty: p.stockQty,
        is_available: p.isAvailable,
        is_hidden: p.isHidden,
        sort_order: p.sortOrder,
        updated_at: nowIso,
      }));
      const { error } = await supabase.from('products').upsert(rows);
      if (error) throw error;

      const histRows = SEED_PRODUCTS.map((p) => ({
        id: `${p.id}_${dateKey}`,
        product_id: p.id,
        product_name: p.name,
        price: p.price,
        date_key: dateKey,
        recorded_at: nowIso,
      }));
      await supabase.from('price_history').upsert(histRows);

      onToast(
        tr('২০টি নমুনা সবজি সফলভাবে যোগ হয়েছে!', 'Added 20 sample vegetables!'),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('নমুনা সবজি যোগ করা যায়নি।', 'Could not add sample vegetables.'),
        'error'
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleSeedExtraMarkets = async () => {
    setSeedingExtra(true);
    try {
      const dateKey = getDateKey();
      const nowIso = new Date().toISOString();
      const rows = SEED_EXTRA_MARKET_PRODUCTS.map((p) => ({
        id: p.id,
        name: p.name,
        image_url: p.imageUrl,
        icon_key: p.iconKey,
        category: p.category,
        unit: p.unit,
        price: p.price,
        yesterday_price: p.yesterdayPrice,
        min_order: p.minOrder,
        stock_qty: p.stockQty,
        is_available: p.isAvailable,
        is_hidden: p.isHidden,
        sort_order: p.sortOrder,
        updated_at: nowIso,
      }));
      const { error } = await supabase.from('products').upsert(rows);
      if (error) throw error;

      const histRows = SEED_EXTRA_MARKET_PRODUCTS.map((p) => ({
        id: `${p.id}_${dateKey}`,
        product_id: p.id,
        product_name: p.name,
        price: p.price,
        date_key: dateKey,
        recorded_at: nowIso,
      }));
      await supabase.from('price_history').upsert(histRows);

      onToast(
        tr(
          'মাছ, মাংস ও ফলের ১৭টি নমুনা পণ্য যোগ হয়েছে!',
          'Added 17 sample fish, meat & fruit items!'
        ),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('নমুনা পণ্য যোগ করা যায়নি।', 'Could not add sample items.'),
        'error'
      );
    } finally {
      setSeedingExtra(false);
    }
  };

  const handleSeedReadyToCook = async () => {
    setSeedingRtc(true);
    try {
      const dateKey = getDateKey();
      const nowIso = new Date().toISOString();
      const rows = SEED_READY_TO_COOK_PRODUCTS.map((p) => ({
        id: p.id,
        name: p.name,
        image_url: p.imageUrl,
        icon_key: p.iconKey,
        category: p.category,
        unit: p.unit,
        price: p.price,
        yesterday_price: p.yesterdayPrice,
        min_order: p.minOrder,
        stock_qty: p.stockQty,
        is_available: p.isAvailable,
        is_hidden: p.isHidden,
        sort_order: p.sortOrder,
        updated_at: nowIso,
      }));
      const { error } = await supabase.from('products').upsert(rows);
      if (error) throw error;

      const histRows = SEED_READY_TO_COOK_PRODUCTS.map((p) => ({
        id: `${p.id}_${dateKey}`,
        product_id: p.id,
        product_name: p.name,
        price: p.price,
        date_key: dateKey,
        recorded_at: nowIso,
      }));
      await supabase.from('price_history').upsert(histRows);

      onToast(
        tr(
          'রেডি টু কুক-এর ৮টি নমুনা আইটেম যোগ হয়েছে!',
          'Added 8 sample Ready to Cook items!'
        ),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('নমুনা পণ্য যোগ করা যায়নি।', 'Could not add sample items.'),
        'error'
      );
    } finally {
      setSeedingRtc(false);
    }
  };

  const hasExtraMarkets = products.some((p) => {
    const mk = getProductMarket(p);
    return mk === 'fish' || mk === 'meat' || mk === 'fruit';
  });
  const hasReadyToCook = products.some((p) => getProductMarket(p) === 'ready_to_cook');
  const filteredProducts =
    marketFilter === 'all'
      ? products
      : products.filter((p) => getProductMarket(p) === marketFilter);

  return (
    <div ref={topAnchorRef} className="space-y-4 pb-16 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            aria-label={tr('পিছনে যান', 'Go back')}
            className="min-w-[42px] min-h-[42px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-2xl font-bold text-[#111B21] leading-snug">
              {tr('পণ্য যোগ ও এডিট', 'Add & Edit Items')}
            </h2>
            <p className="text-xs text-[#54656F] leading-snug">
              {tr(
                `সবজি, মাছ, মাংস, ফল ও রেডি টু কুক · মোট ${num(products.length)}টি পণ্য`,
                `Veg, Fish, Meat, Fruit & Ready to Cook · ${num(products.length)} items total`
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="min-h-[44px] px-4 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-5 h-5" />
          {tr('নতুন পণ্য', 'New Item')}
        </button>
      </div>

      {/* Global Master Discount Toggle */}
      <div className={`rounded-2xl border p-3.5 sm:p-4 flex items-center justify-between gap-3 ${
        settings.discountEnabled
          ? 'bg-rose-50/70 border-rose-200'
          : 'bg-slate-50 border-slate-200'
      }`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            settings.discountEnabled ? 'bg-rose-600 text-white' : 'bg-slate-300 text-slate-600'
          }`}>
            <Percent className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#111B21]">
              {tr('গ্লোবাল ডিসকাউন্ট সিস্টেম', 'Global Discount System')}
            </p>
            <p className="text-xs text-[#54656F] leading-snug">
              {settings.discountEnabled
                ? tr('চালু — কাস্টমাররা ডিসকাউন্টসহ পণ্য দেখতে পাবেন', 'ON — customers can see discounts')
                : tr('বন্ধ — কাস্টমার অ্যাপে সব ডিসকাউন্ট লুকানো আছে', 'OFF — all discount badges are hidden')}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={togglingGlobalDiscount}
          onClick={handleToggleGlobalDiscount}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
            settings.discountEnabled
              ? 'bg-rose-600 hover:bg-rose-700 text-white'
              : 'bg-slate-700 hover:bg-slate-800 text-white'
          }`}
        >
          {settings.discountEnabled ? tr('চালু (ON)', 'ON') : tr('বন্ধ (OFF)', 'OFF')}
        </button>
      </div>

      {/* Top Inline Add/Edit Product Form — appears right at the top immediately on tap */}
      {formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-3xl border-2 border-[#075E54]/30 shadow-md p-4 sm:p-6 space-y-4 animate-fade-in"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h3 className="text-lg sm:text-xl font-bold text-[#075E54]">
              {editing
                ? tr('পণ্য এডিট করুন', 'Edit Item')
                : tr('নতুন পণ্য যোগ করুন', 'Add New Item')}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditing(null);
              }}
              aria-label={tr('বন্ধ করুন', 'Close')}
              className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Image Upload with Auto Compression */}
          <div className="flex items-center gap-3">
            <VegVisual
              imageUrl={form.imageUrl}
              iconKey={form.iconKey}
              name={form.name || tr('পণ্য', 'Item')}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-slate-200 shrink-0"
            />
            <label className="flex-1 min-w-0 min-h-[48px] px-3 rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer text-center leading-snug">
              <Camera className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span>{tr('গ্যালারি বা ক্যামেরা থেকে ছবি নিন', 'Pick photo from gallery or camera')}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoPick}
                className="hidden"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-[#111B21]">
              {tr('কোন বাজারের পণ্য? *', 'Which market? *')}
            </label>
            <div className="flex flex-wrap gap-2">
              {MARKETS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      market: m.key,
                      iconKey: buildMarketIconKey(m.key, ''),
                    }))
                  }
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                    form.market === m.key
                      ? `${m.chipBg} border-transparent`
                      : 'bg-white text-[#54656F] border-slate-200'
                  }`}
                >
                  {marketLabel(m.key)}
                </button>
              ))}
            </div>
          </div>

          {form.market === 'ready_to_cook' && (
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[#111B21]">
                {tr('আইটেমের ধরন / আইকন', 'Item Type / Icon')}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'rtc:veg', bn: 'কাটা সবজি', en: 'Cut Veg' },
                  { key: 'rtc:potato', bn: 'কাটা আলু', en: 'Potato' },
                  { key: 'rtc:onion', bn: 'কাটা পেঁয়াজ', en: 'Onion' },
                  { key: 'rtc:spice', bn: 'ছোলা মসলা', en: 'Spice' },
                  { key: 'rtc:fish', bn: 'কাটা মাছ', en: 'Fish' },
                  { key: 'rtc:shrimp', bn: 'চিংড়ি', en: 'Shrimp' },
                  { key: 'rtc:meat', bn: 'কাটা মাংস', en: 'Meat' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, iconKey: opt.key }))}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      form.iconKey === opt.key
                        ? 'bg-[#0F766E] text-white border-transparent'
                        : 'bg-[#F6F8F7] text-[#54656F] border-slate-200'
                    }`}
                  >
                    {tr(opt.bn, opt.en)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-[#111B21]">
              {tr('পণ্যের নাম *', 'Product Name *')}
            </label>
            <input
              ref={nameInputRef}
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={
                form.market === 'ready_to_cook'
                  ? tr('যেমন: কাটা আলু, কাটা পেঁয়াজ, মিক্সড সবজি', 'e.g., Cut Potato, Sliced Onion, Mixed Veg')
                  : form.market === 'fish'
                  ? tr('যেমন: রুই মাছ, ইলিশ মাছ', 'e.g., Rohu Fish, Hilsa')
                  : form.market === 'meat'
                  ? tr('যেমন: গরুর মাংস, ব্রয়লার মুরগি', 'e.g., Beef, Broiler Chicken')
                  : form.market === 'fruit'
                  ? tr('যেমন: আম, কলা, আপেল', 'e.g., Mango, Banana, Apple')
                  : tr('যেমন: পটল, ঢেঁড়স', 'e.g., Potato, Tomato')
              }
              className="w-full min-h-[46px] px-3.5 rounded-2xl border border-slate-300 text-base"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {form.market === 'veg' ? (
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#111B21]">
                  {tr('সবজির ধরন', 'Category')}
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as VegCategory })}
                  className="w-full min-h-[46px] px-3 rounded-2xl border border-slate-300 bg-white text-base"
                >
                  <option value="leafy">{catLabel('leafy')}</option>
                  <option value="fruit">{catLabel('fruit')}</option>
                  <option value="root">{catLabel('root')}</option>
                  <option value="spice">{catLabel('spice')}</option>
                </select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#111B21]">
                  {tr('বাজারের বিভাগ', 'Market')}
                </label>
                <div className="min-h-[46px] px-3 rounded-2xl border border-slate-200 bg-[#F6F8F7] text-sm font-bold text-[#111B21] flex items-center">
                  {marketLabel(form.market)}
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[#111B21]">
                {tr('একক নির্বাচন (কেজি / পিস)', 'Unit (KG / Piece)')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      unit: 'kg',
                      minOrder: prev.minOrder >= 1 ? 0.25 : prev.minOrder,
                    }))
                  }
                  className={`min-h-[44px] rounded-2xl text-sm font-bold border transition-colors ${
                    form.unit === 'kg'
                      ? 'bg-[#075E54] text-white border-[#075E54]'
                      : 'bg-white text-[#54656F] border-slate-300'
                  }`}
                >
                  {tr('কেজি (KG)', 'KG')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      unit: 'piece',
                      minOrder: prev.minOrder < 1 ? 1 : prev.minOrder,
                    }))
                  }
                  className={`min-h-[44px] rounded-2xl text-sm font-bold border transition-colors ${
                    form.unit === 'piece'
                      ? 'bg-[#075E54] text-white border-[#075E54]'
                      : 'bg-white text-[#54656F] border-slate-300'
                  }`}
                >
                  {tr('পিস (Piece)', 'Piece')}
                </button>
              </div>
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value as VegUnit })}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 bg-[#F6F8F7] text-xs font-semibold text-[#54656F]"
              >
                <option value="kg">{tr('অন্যান্য একক:', 'Other unit:')} {unitLabel('kg')}</option>
                <option value="piece">{unitLabel('piece')}</option>
                <option value="bundle">{unitLabel('bundle')}</option>
                <option value="hali">{unitLabel('hali')}</option>
                <option value="dozen">{unitLabel('dozen')}</option>
              </select>
            </div>
          </div>

          {/* Per-Product Discount Section */}
          <div className="p-4 rounded-2xl bg-rose-50/50 border border-rose-200/80 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Percent className="w-4 h-4 text-rose-600 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-[#111B21]">
                    {tr('এই পণ্যে ডিসকাউন্ট দিন', 'Product Discount')}
                  </p>
                  <p className="text-[11px] text-[#54656F]">
                    {tr('চাইলে শতাংশ (%) বা নির্দিষ্ট টাকা ছাড় দিন', 'Set percentage (%) or fixed taka off')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, discountEnabled: !prev.discountEnabled }))}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap ${
                  form.discountEnabled
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {form.discountEnabled ? tr('চালু', 'ON') : tr('বন্ধ', 'OFF')}
              </button>
            </div>

            {form.discountEnabled && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, discountType: 'percent' }))}
                    className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                      form.discountType === 'percent'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-[#54656F] border-slate-200'
                    }`}
                  >
                    {tr('শতাংশ (%) ছাড়', 'Percent (%) Off')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, discountType: 'fixed' }))}
                    className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                      form.discountType === 'fixed'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-[#54656F] border-slate-200'
                    }`}
                  >
                    {tr('টাকা (৳) ছাড়', 'Fixed (৳) Off')}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="number"
                    min={1}
                    max={form.discountType === 'percent' ? 95 : Math.max(1, Number(form.price) - 1)}
                    value={form.discountValue}
                    onChange={(e) => setForm({ ...form, discountValue: Number(e.target.value) })}
                    placeholder={form.discountType === 'percent' ? 'যেমন: 10' : 'যেমন: 15'}
                    className="w-36 min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm font-bold tabular-nums"
                  />
                  {(() => {
                    const preview = getProductDiscount(
                      { id: '__preview__', price: Number(form.price) || 0 },
                      {
                        discountEnabled: true,
                        productDiscounts: {
                          __preview__: {
                            enabled: true,
                            type: form.discountType,
                            value: Number(form.discountValue) || 0,
                          },
                        },
                      }
                    );
                    if (!preview.hasDiscount) return null;
                    return (
                      <div className="text-xs font-bold text-rose-700 bg-white border border-rose-200 px-3 py-1.5 rounded-xl tabular-nums">
                        <span className="line-through text-slate-400 mr-1.5">{taka(preview.originalPrice)}</span>
                        <span className="text-[#075E54]">{taka(preview.finalPrice)}</span>
                        <span className="ml-1.5 text-rose-600">({tr(preview.labelBn, preview.labelEn)})</span>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs sm:text-sm font-semibold text-[#111B21]">
                {tr('দাম (টাকা)', 'Price (৳)')}
              </label>
              <input
                type="number"
                required
                min={0}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
                className="w-full min-h-[46px] px-3 rounded-2xl border border-slate-300 text-base tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs sm:text-sm font-semibold text-[#111B21]">
                {tr('সর্বনিম্ন পরিমাণ', 'Min Qty')}
              </label>
              <input
                type="number"
                step="0.25"
                min={0.25}
                value={form.minOrder}
                onChange={(e) => setForm({ ...form, minOrder: Number(e.target.value) })}
                className="w-full min-h-[46px] px-3 rounded-2xl border border-slate-300 text-base tabular-nums"
              />
            </div>
            <div className="space-y-1.5 col-span-2 sm:col-span-1">
              <label className="text-xs sm:text-sm font-semibold text-[#111B21]">
                {tr('স্টক (-১ মানে অসীম)', 'Stock (-1 = ∞)')}
              </label>
              <input
                type="number"
                min={-1}
                value={form.stockQty}
                onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) })}
                className="w-full min-h-[46px] px-3 rounded-2xl border border-slate-300 text-base tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="flex items-center gap-2 text-sm font-semibold text-[#111B21] cursor-pointer">
              <input
                type="checkbox"
                checked={form.isAvailable}
                onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })}
                className="w-5 h-5 accent-[#075E54]"
              />
              {tr('আজ আছে', 'In stock today')}
            </label>
            <label className="flex items-center gap-2 text-sm font-semibold text-[#111B21] cursor-pointer">
              <input
                type="checkbox"
                checked={form.isHidden}
                onChange={(e) => setForm({ ...form, isHidden: e.target.checked })}
                className="w-5 h-5 accent-slate-600"
              />
              {tr('লুকিয়ে রাখো (মৌসুমি)', 'Hide (seasonal)')}
            </label>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditing(null);
              }}
              className="min-h-[48px] px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-semibold text-sm shrink-0"
            >
              {tr('বাতিল', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[48px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-base disabled:opacity-60"
            >
              {saving
                ? tr('সেভ হচ্ছে...', 'Saving...')
                : editing
                ? tr('পরিবর্তন সেভ করুন', 'Save Changes')
                : tr('পণ্য যোগ করুন', 'Add Item')}
            </button>
          </div>
        </form>
      )}

      {/* Market filter tabs with visible horizontal swipe hint */}
      <ScrollableTabBar>
        <button
          type="button"
          onClick={() => setMarketFilter('all')}
          className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 ${
            marketFilter === 'all'
              ? 'bg-[#075E54] text-white'
              : 'bg-white text-[#54656F] border border-slate-200'
          }`}
        >
          {tr('সব', 'All')} ({num(products.length)})
        </button>
        {MARKETS.map((m) => {
          const count = products.filter((p) => getProductMarket(p) === m.key).length;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => setMarketFilter(m.key)}
              className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 ${
                marketFilter === m.key
                  ? m.chipBg
                  : 'bg-white text-[#54656F] border border-slate-200'
              }`}
            >
              {marketLabel(m.key)} ({num(count)})
            </button>
          );
        })}
      </ScrollableTabBar>

      {/* One-click seed for 20 sample vegetables */}
      {products.length === 0 && (
        <div className="bg-[#E8F5E9] border border-[#128C7E]/30 rounded-3xl p-6 text-center space-y-3">
          <h3 className="text-lg font-bold text-[#075E54]">
            {tr(
              'দ্রুত শুরু করতে ২০টি নমুনা সবজি যোগ করুন',
              'Add 20 sample vegetables to start fast'
            )}
          </h3>
          <p className="text-sm text-[#111B21]/80 max-w-md mx-auto">
            {tr(
              'আলু, পেঁয়াজ, রসুন, আদা, টমেটো, বেগুন, ঢেঁড়স, পটল, লাউ, পালং শাক, লাল শাক, কাঁচা মরিচসহ মোট ২০টি সবজি বাস্তবসম্মত দামে এক ক্লিকেই যোগ হবে।',
              'Add 20 common vegetables (potato, onion, tomato, greens, chili & more) with realistic prices in one tap.'
            )}
          </p>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed20Products}
            className="min-h-[50px] px-6 rounded-2xl bg-[#075E54] text-white font-bold inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Sparkles className="w-5 h-5" />
            {seeding
              ? tr('যোগ হচ্ছে...', 'Adding...')
              : tr('২০টি নমুনা সবজি যোগ করুন', 'Add 20 Sample Vegetables')}
          </button>
        </div>
      )}

      {/* One-click seed for Fish, Meat & Fruit markets */}
      {!hasExtraMarkets && (
        <div className="bg-[#E6F4FC] border border-[#0B5D8F]/25 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-base font-bold text-[#0B5D8F]">
              {tr(
                'মাছ, মাংস ও ফলের বাজার দ্রুত চালু করুন',
                'Quick-start Fish, Meat & Fruit markets'
              )}
            </h3>
            <p className="text-xs text-[#111B21]/80">
              {tr(
                'রুই, ইলিশ, চিংড়ি, গরুর/খাসির মাংস, মুরগি, আম, কলা, আপেলসহ ১৭টি নমুনা পণ্য এক ক্লিকে যোগ করুন।',
                'Add 17 sample fish, meat & fruit items in one tap.'
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={seedingExtra}
            onClick={handleSeedExtraMarkets}
            className="min-h-[46px] px-5 rounded-2xl bg-[#0B5D8F] hover:bg-[#094b74] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {seedingExtra
              ? tr('যোগ হচ্ছে...', 'Adding...')
              : tr('নমুনা যোগ করুন', 'Add Samples')}
          </button>
        </div>
      )}

      {/* One-click seed for Ready to Cook items */}
      {!hasReadyToCook && (
        <div className="bg-[#E6FFFA] border border-[#0F766E]/25 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-base font-bold text-[#0F766E]">
              {tr(
                'রেডি টু কুক অপশন দ্রুত চালু করুন',
                'Quick-start Ready to Cook items'
              )}
            </h3>
            <p className="text-xs text-[#111B21]/80">
              {tr(
                'কাটা আলু, কাটা পেঁয়াজ, মিক্সড কাটা সবজি, ছোলা রসুন, পরিষ্কার রুই, চিংড়ি ও কাটা মুরগির মাংসসহ ৮টি নমুনা আইটেম এক ক্লিকে যোগ করুন।',
                'Add 8 sample cut veggies, peeled garlic, cleaned fish & ready chicken items in one tap.'
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={seedingRtc}
            onClick={handleSeedReadyToCook}
            className="min-h-[46px] px-5 rounded-2xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {seedingRtc
              ? tr('যোগ হচ্ছে...', 'Adding...')
              : tr('নমুনা যোগ করুন', 'Add Samples')}
          </button>
        </div>
      )}

      {/* Product List */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {filteredProducts.map((p) => {
          const marketKey = getProductMarket(p);
          const mk = MARKETS.find((m) => m.key === marketKey) || MARKETS[0];
          const displayName = productName(p.id, p.name);
          return (
            <div
              key={p.id}
              className={`bg-white rounded-3xl border p-4 flex items-center gap-3.5 ${
                p.isHidden ? 'border-dashed border-slate-300 opacity-70' : 'border-slate-200'
              }`}
            >
              <VegVisual
                imageUrl={p.imageUrl}
                iconKey={p.iconKey}
                name={displayName}
                grayscale={!p.isAvailable || p.isHidden}
                className="w-16 h-16 rounded-2xl shrink-0"
              />
              <div className="flex-1 min-w-0 space-y-1">
                <h3 className="font-bold text-[#111B21] text-base leading-snug line-clamp-2 break-words">{displayName}</h3>
                {(() => {
                  const discCfg = settings.productDiscounts?.[p.id];
                  const disc = getProductDiscount(p, settings);
                  return (
                    <div className="space-y-0.5">
                      <p className="text-xs text-[#54656F] leading-snug tabular-nums">
                        <span className={`font-bold ${mk.accentText}`}>{marketShort(marketKey)}</span>
                        {marketKey === 'veg' ? ` · ${catLabel(p.category)}` : ''} ·{' '}
                        {disc.hasDiscount ? (
                          <>
                            <span className="line-through text-slate-400 mr-1">{taka(disc.originalPrice)}</span>
                            <span className="font-bold text-[#075E54]">{taka(disc.finalPrice)}/{unitLabel(p.unit)}</span>
                          </>
                        ) : (
                          <span>{taka(p.price)}/{unitLabel(p.unit)}</span>
                        )}
                      </p>
                      {discCfg?.enabled && (
                        <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                          settings.discountEnabled
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}>
                          <Percent className="w-2.5 h-2.5" />
                          {disc.hasDiscount ? tr(disc.labelBn, disc.labelEn) : tr('ছাড় সেট (লুকানো)', 'Discount set (hidden)')}
                        </span>
                      )}
                    </div>
                  );
                })()}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    aria-label={tr('এডিট', 'Edit')}
                    className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] text-xs font-semibold flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {tr('এডিট', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleHide(p)}
                    title={p.isHidden ? tr('দেখান', 'Show') : tr('লুকিয়ে রাখুন', 'Hide')}
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-[#54656F] flex items-center justify-center"
                  >
                    {p.isHidden ? <Eye className="w-4 h-4 text-[#075E54]" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(p)}
                    title={tr('মুছে ফেলুন', 'Delete')}
                    className="min-h-[38px] min-w-[38px] rounded-xl bg-red-50 hover:bg-red-100 text-red-700 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>



      {/* Delete confirmation */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-[#111B21]">
              {tr('পণ্য মুছে ফেলবেন?', 'Delete this item?')}
            </h3>
            <p className="text-sm text-[#54656F]">
              {tr(
                'আপনি কি নিশ্চিতভাবে ',
                'Are you sure you want to delete '
              )}
              <span className="font-bold text-[#111B21]">
                {productName(deleteTarget.id, deleteTarget.name)}
              </span>
              {tr(' মুছে ফেলতে চান?', '?')}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[46px] rounded-2xl bg-slate-100 font-semibold"
              >
                {tr('না', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="min-h-[46px] rounded-2xl bg-red-600 text-white font-bold"
              >
                {tr('হ্যাঁ, মুছুন', 'Yes, Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
