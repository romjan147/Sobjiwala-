import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Minus,
  Save,
  Search,
  Copy,
  AlertTriangle,
} from 'lucide-react';
import {
  MARKETS,
  getProductMarket,
  type MarketKey,
  type Product,
  type ShopSettings,
} from '../../types';
import { getDateKey } from '../../utils/bengali';
import { supabase } from '../../lib/supabase';
import { VegVisual } from '../VegVisual';
import { ScrollableTabBar } from '../ScrollableTabBar';
import { useLanguage, getEnglishMarketLabel, getEnglishProductName } from '../../context/LanguageContext';
import { matchesMultilingualSearch } from '../../utils/search';

interface DraftChange {
  price: number;
  stockQty: number;
  isAvailable: boolean;
}

interface AdminPricingViewProps {
  products: Product[];
  settings: ShopSettings;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AdminPricingView: React.FC<AdminPricingViewProps> = ({
  products,
  settings,
  onBack,
  onToast,
}) => {
  const { tr, num, taka, unitLabel, marketShort, productName } = useLanguage();
  const [search, setSearch] = useState('');
  const [marketFilter, setMarketFilter] = useState<'all' | MarketKey>('all');
  const [drafts, setDrafts] = useState<Record<string, DraftChange>>({});
  const [saving, setSaving] = useState(false);

  const step = settings.priceStep || 5;

  const getEffective = (p: Product): DraftChange => {
    return (
      drafts[p.id] ?? {
        price: p.price,
        stockQty: p.stockQty,
        isAvailable: p.isAvailable,
      }
    );
  };

  const updateDraft = (p: Product, patch: Partial<DraftChange>) => {
    setDrafts((prev) => {
      const current = prev[p.id] ?? {
        price: p.price,
        stockQty: p.stockQty,
        isAvailable: p.isAvailable,
      };
      const next = { ...current, ...patch };
      // If unchanged from DB, drop from draft map
      if (
        next.price === p.price &&
        next.stockQty === p.stockQty &&
        next.isAvailable === p.isAvailable
      ) {
        const clone = { ...prev };
        delete clone[p.id];
        return clone;
      }
      return { ...prev, [p.id]: next };
    });
  };

  const dirtyIds = Object.keys(drafts);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => (marketFilter === 'all' ? true : getProductMarket(p) === marketFilter))
      .filter((p) => {
        if (!q) return true;
        const mk = getProductMarket(p);
        return matchesMultilingualSearch(
          search,
          p,
          mk,
          getEnglishProductName(p.id, p.name),
          getEnglishMarketLabel(mk)
        );
      });
  }, [products, marketFilter, search]);

  const setAllAvailable = (val: boolean) => {
    const next: Record<string, DraftChange> = { ...drafts };
    products.forEach((p) => {
      const cur = next[p.id] ?? {
        price: p.price,
        stockQty: p.stockQty,
        isAvailable: p.isAvailable,
      };
      next[p.id] = { ...cur, isAvailable: val };
    });
    setDrafts(next);
  };

  const copyYesterdayPrices = () => {
    const next: Record<string, DraftChange> = { ...drafts };
    products.forEach((p) => {
      const cur = next[p.id] ?? {
        price: p.price,
        stockQty: p.stockQty,
        isAvailable: p.isAvailable,
      };
      next[p.id] = { ...cur, price: p.yesterdayPrice };
    });
    setDrafts(next);
    onToast(
      tr(
        'গতকালের দাম বসানো হয়েছে — সেভ করুন বাটন চাপুন।',
        "Yesterday's prices applied — tap Save to confirm."
      ),
      'info'
    );
  };

  const handleSaveAll = async () => {
    if (dirtyIds.length === 0) {
      onToast(tr('কোনো পরিবর্তন হয়নি।', 'No changes to save.'), 'info');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const dateKey = getDateKey();
      const prodMap = new Map<string, Product>();
      products.forEach((p) => prodMap.set(p.id, p));

      const productUpdates: Record<string, unknown>[] = [];
      const historyRows: Record<string, unknown>[] = [];

      dirtyIds.forEach((id) => {
        const p = prodMap.get(id);
        const d = drafts[id];
        if (!p || !d) return;

        const safePrice = Math.max(0, Math.min(100000, Number(d.price) || 0));
        const safeStock = Math.max(-1, Math.min(100000, Number(d.stockQty)));
        const available = safeStock === 0 ? false : d.isAvailable;

        productUpdates.push({
          id,
          name: p.name,
          image_url: p.imageUrl,
          icon_key: p.iconKey,
          category: p.category,
          unit: p.unit,
          yesterday_price: p.price !== safePrice ? p.price : p.yesterdayPrice,
          price: safePrice,
          min_order: p.minOrder,
          stock_qty: safeStock,
          is_available: available,
          is_hidden: p.isHidden,
          sort_order: p.sortOrder,
          updated_at: nowIso,
        });

        historyRows.push({
          id: `${id}_${dateKey}`,
          product_id: id,
          product_name: p.name,
          price: safePrice,
          date_key: dateKey,
          recorded_at: nowIso,
        });
      });

      const { error: prodErr } = await supabase.from('products').upsert(productUpdates);
      if (prodErr) throw prodErr;

      if (historyRows.length > 0) {
        const { error: histErr } = await supabase.from('price_history').upsert(historyRows);
        if (histErr) console.error('Price history warning:', histErr);
      }

      const { error: setErr } = await supabase.from('settings').upsert({
        id: 'shop',
        is_open: settings.isOpen,
        shop_name: settings.shopName,
        phone: settings.phone,
        whatsapp: settings.whatsapp,
        paid_delivery_charge: settings.paidDeliveryCharge,
        free_delivery_min_order: settings.freeDeliveryMinOrder,
        delivery_slots: settings.deliverySlots,
        price_step: settings.priceStep,
        reminder_minutes: settings.reminderMinutes,
        last_price_update_at: nowIso,
        updated_at: nowIso,
      });
      if (setErr) throw setErr;

      const count = dirtyIds.length;
      setDrafts({});
      onToast(
        tr(
          `${num(count)}টি পণ্যের দাম ও স্টক আপডেট হয়েছে!`,
          `Updated price & stock for ${num(count)} item${count === 1 ? '' : 's'}!`
        ),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('দাম সেভ করতে সমস্যা হয়েছে।', 'Could not save prices.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleBackClick = () => {
    if (dirtyIds.length > 0) {
      const ok = window.confirm(
        tr(
          `${num(dirtyIds.length)}টি পণ্যের পরিবর্তন এখনও সেভ করা হয়নি। সেভ না করেই ফিরে যাবেন?`,
          `${num(dirtyIds.length)} unsaved change${dirtyIds.length === 1 ? '' : 's'}. Go back without saving?`
        )
      );
      if (!ok) return;
    }
    onBack();
  };

  return (
    <div className="space-y-4 pb-28 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleBackClick}
            aria-label={tr('পিছনে যান', 'Go back')}
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#111B21]">
              {tr('আজকের দাম ও স্টক', "Today's Prices & Stock")}
            </h2>
            <p className="text-xs text-[#54656F]">
              {tr(
                `প্রতি ট্যাপে ±${taka(step)} · অফলাইনেও নিরাপদ`,
                `±${taka(step)} per tap · Offline-safe`
              )}
            </p>
          </div>
        </div>
        {dirtyIds.length > 0 && (
          <div className="text-sm font-bold text-amber-800 bg-amber-50 border border-amber-200 px-3.5 py-2 rounded-xl flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            {tr(
              `${num(dirtyIds.length)}টি পরিবর্তন সেভ বাকি`,
              `${num(dirtyIds.length)} unsaved change${dirtyIds.length === 1 ? '' : 's'}`
            )}
          </div>
        )}
      </div>

      {/* Bulk Quick Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setAllAvailable(true)}
          className="min-h-[42px] px-4 rounded-xl bg-[#E8F5E9] text-[#075E54] text-sm font-bold"
        >
          {tr('সব আজ আছে', 'All in stock')}
        </button>
        <button
          type="button"
          onClick={() => setAllAvailable(false)}
          className="min-h-[42px] px-4 rounded-xl bg-slate-200 text-[#111B21] text-sm font-bold"
        >
          {tr('সব আজ নেই', 'All out of stock')}
        </button>
        <button
          type="button"
          onClick={copyYesterdayPrices}
          className="min-h-[42px] px-4 rounded-xl bg-white border border-slate-200 text-[#111B21] text-sm font-semibold flex items-center gap-1.5"
        >
          <Copy className="w-4 h-4 text-[#128C7E]" />
          {tr('গতকালের দাম কপি করো', "Copy yesterday's prices")}
        </button>
      </div>

      {/* Search + Category filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('পণ্য খুঁজুন...', 'Search items...')}
            className="w-full min-h-[46px] pl-11 pr-4 rounded-2xl bg-white border border-slate-200 text-base"
          />
        </div>
        <ScrollableTabBar>
          <button
            type="button"
            onClick={() => setMarketFilter('all')}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 ${
              marketFilter === 'all'
                ? 'bg-[#075E54] text-white'
                : 'bg-white text-[#54656F] border border-slate-200'
            }`}
          >
            {tr('সব বাজার', 'All Markets')}
          </button>
          {MARKETS.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMarketFilter(m.key)}
              className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 ${
                marketFilter === m.key
                  ? m.chipBg
                  : 'bg-white text-[#54656F] border border-slate-200'
              }`}
            >
              {marketShort(m.key)}
            </button>
          ))}
        </ScrollableTabBar>
      </div>

      {/* Rows */}
      <div className="bg-white rounded-3xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
        {filtered.map((p) => {
          const eff = getEffective(p);
          const diff = eff.price - p.yesterdayPrice;
          const isDirty = Boolean(drafts[p.id]);
          const displayName = productName(p.id, p.name);

          return (
            <div
              key={p.id}
              className={`p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 ${
                isDirty ? 'bg-amber-50/40' : ''
              }`}
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <VegVisual
                  imageUrl={p.imageUrl}
                  iconKey={p.iconKey}
                  name={displayName}
                  grayscale={!eff.isAvailable}
                  className="w-12 h-12 rounded-2xl shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="font-bold text-[#111B21] text-base leading-snug break-words">{displayName}</h3>
                    {p.isHidden && (
                      <span className="text-xs text-slate-400">{tr('(লুকানো)', '(Hidden)')}</span>
                    )}
                  </div>
                  <div className="text-xs text-[#54656F] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                    <span>{tr(`প্রতি ${unitLabel(p.unit)}`, `Per ${unitLabel(p.unit)}`)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{tr(`গতকাল ${taka(p.yesterdayPrice)}`, `Yesterday ${taka(p.yesterdayPrice)}`)}</span>
                    {diff !== 0 && (
                      <span
                        className={`font-bold inline-flex items-center ${
                          diff > 0 ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {diff > 0 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                        {num(Math.abs(diff))}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Price step controls + Stock + Availability toggle */}
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
                <div className="flex items-center gap-1 bg-[#F6F8F7] rounded-2xl p-1 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => updateDraft(p, { price: Math.max(0, eff.price - step) })}
                    aria-label={tr('দাম কমান', 'Decrease price')}
                    className="w-10 h-10 rounded-xl bg-white text-[#075E54] flex items-center justify-center shadow-sm active:scale-95"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={eff.price}
                    onChange={(e) => updateDraft(p, { price: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-16 text-center bg-transparent font-bold text-[#111B21] text-base tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => updateDraft(p, { price: eff.price + step })}
                    aria-label={tr('দাম বাড়ান', 'Increase price')}
                    className="w-10 h-10 rounded-xl bg-[#075E54] text-white flex items-center justify-center shadow-sm active:scale-95"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {/* Optional Stock Qty */}
                <div className="flex items-center gap-1.5">
                  <label className="text-xs text-[#54656F] sr-only">{tr('স্টক', 'Stock')}</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={-1}
                    title={tr('স্টক পরিমাণ (-১ মানে সীমাহীন)', 'Stock qty (-1 means unlimited)')}
                    value={eff.stockQty < 0 ? '' : eff.stockQty}
                    placeholder={tr('স্টক', 'Stock')}
                    onChange={(e) =>
                      updateDraft(p, {
                        stockQty: e.target.value === '' ? -1 : Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-16 min-h-[42px] px-2 text-center rounded-xl border border-slate-200 text-sm tabular-nums bg-white"
                  />
                </div>

                {/* Today Available Toggle */}
                <button
                  type="button"
                  onClick={() => updateDraft(p, { isAvailable: !eff.isAvailable })}
                  className={`min-h-[42px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                    eff.isAvailable
                      ? 'bg-[#075E54] text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {eff.isAvailable ? tr('আজ আছে', 'In stock') : tr('আজ নেই', 'Out')}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Sticky Save All Bar */}
      <div className="fixed bottom-4 left-4 right-4 z-30 flex justify-center pointer-events-none">
        <button
          type="button"
          disabled={saving || dirtyIds.length === 0}
          onClick={handleSaveAll}
          className="pointer-events-auto w-full max-w-lg min-h-[56px] px-6 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white text-lg font-bold shadow-xl flex items-center justify-center gap-2 transition-colors disabled:bg-slate-400 disabled:cursor-not-allowed"
        >
          <Save className="w-5 h-5" />
          {saving
            ? tr('সেভ হচ্ছে...', 'Saving...')
            : dirtyIds.length > 0
            ? tr(
                `সেভ করুন (${num(dirtyIds.length)}টি পরিবর্তন)`,
                `Save (${num(dirtyIds.length)} change${dirtyIds.length === 1 ? '' : 's'})`
              )
            : tr('সব পরিবর্তন সেভ করা আছে', 'All changes saved')}
        </button>
      </div>
    </div>
  );
};
