import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUp, ArrowDown, Search } from 'lucide-react';
import {
  MARKETS,
  getProductMarket,
  type MarketKey,
  type Product,
  type VegCategory,
} from '../../types';
import { useLanguage, getEnglishMarketLabel, getEnglishProductName } from '../../context/LanguageContext';
import { matchesMultilingualSearch } from '../../utils/search';
import { VegVisual } from '../VegVisual';
import { ScrollableTabBar } from '../ScrollableTabBar';

interface TodayPriceTableProps {
  products: Product[];
  lastPriceUpdateAt?: string | null;
  onBack: () => void;
}

export const TodayPriceTable: React.FC<TodayPriceTableProps> = ({
  products,
  lastPriceUpdateAt,
  onBack,
}) => {
  const { tr, taka, time, unitLabel, catLabel, marketLabel, marketShort, productName } = useLanguage();
  const [marketFilter, setMarketFilter] = useState<'all' | MarketKey>('all');
  const [category, setCategory] = useState<'all' | VegCategory>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => !p.isHidden)
      .filter((p) => (marketFilter === 'all' ? true : getProductMarket(p) === marketFilter))
      .filter((p) =>
        marketFilter === 'veg' && category !== 'all' ? p.category === category : true
      )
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
  }, [products, marketFilter, category, search]);

  return (
    <div className="space-y-4 pb-24 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={tr('পিছনে যান', 'Go back')}
          className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] hover:bg-slate-50"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h2 className="text-xl font-bold text-[#111B21]">{tr('আজকের দাম', "Today's Prices")}</h2>
          <p className="text-xs text-[#54656F]">
            {tr('শেষ আপডেট:', 'Last updated:')} {time(lastPriceUpdateAt)}
          </p>
        </div>
      </div>

      {/* Search + Category filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-5 h-5 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr(
              'বাংলা / English / Banglish-এ খুঁজুন (যেমন: আলু, alu, potato)...',
              'Search in Bangla, English or Banglish (e.g. alu, আলু, potato)...'
            )}
            className="w-full min-h-[46px] pl-11 pr-4 rounded-2xl bg-white border border-slate-200 text-base focus:border-[#128C7E]"
          />
        </div>

        <ScrollableTabBar>
          <button
            type="button"
            onClick={() => {
              setMarketFilter('all');
              setCategory('all');
            }}
            className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
              marketFilter === 'all'
                ? 'bg-[#075E54] text-white'
                : 'bg-white text-[#54656F] border border-slate-200 hover:text-[#111B21]'
            }`}
          >
            {tr('সব বাজার', 'All Markets')}
          </button>
          {MARKETS.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => {
                setMarketFilter(m.key);
                setCategory('all');
              }}
              className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                marketFilter === m.key
                  ? m.chipBg
                  : 'bg-white text-[#54656F] border border-slate-200 hover:text-[#111B21]'
              }`}
            >
              {marketLabel(m.key)}
            </button>
          ))}
        </ScrollableTabBar>

        {marketFilter === 'veg' && (
          <ScrollableTabBar>
            {(['all', 'leafy', 'fruit', 'root', 'spice'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  category === cat
                    ? 'bg-[#075E54] text-white'
                    : 'bg-white text-[#54656F] border border-slate-200'
                }`}
              >
                {catLabel(cat)}
              </button>
            ))}
          </ScrollableTabBar>
        )}
      </div>

      {/* Price Table */}
      <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-slate-200 text-xs font-semibold text-[#54656F]">
                <th className="py-3 px-2.5 sm:px-4">{tr('পণ্য', 'Item')}</th>
                <th className="py-3 px-2 sm:px-3 text-right">{tr('আজকের দাম', 'Today')}</th>
                <th className="py-3 px-2 sm:px-3 text-right hidden sm:table-cell">{tr('গতকাল', 'Yesterday')}</th>
                <th className="py-3 px-2.5 sm:px-4 text-right">{tr('অবস্থা', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const diff = p.price - p.yesterdayPrice;
                const available = p.isAvailable && p.stockQty !== 0;
                const mk = getProductMarket(p);
                const dName = productName(p.id, p.name);
                return (
                  <tr key={p.id} className={available ? '' : 'opacity-60'}>
                    <td className="py-3 px-2.5 sm:px-4">
                      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                        <VegVisual
                          imageUrl={p.imageUrl}
                          iconKey={p.iconKey}
                          name={dName}
                          grayscale={!available}
                          className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm sm:text-base font-semibold text-[#111B21] leading-snug break-words">{dName}</div>
                          <div className="text-[11px] sm:text-xs text-[#54656F] leading-snug">
                            {marketShort(mk)} · {tr('প্রতি', 'per')} {unitLabel(p.unit)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 sm:px-3 text-right tabular-nums">
                      <div className="text-base font-bold text-[#075E54] whitespace-nowrap">
                        {taka(p.price)}
                      </div>
                      {diff !== 0 && (
                        <div
                          className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                            diff > 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {diff > 0 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                          {taka(Math.abs(diff))}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-2 sm:px-3 text-right text-sm text-[#54656F] tabular-nums whitespace-nowrap hidden sm:table-cell">
                      {taka(p.yesterdayPrice)}
                    </td>
                    <td className="py-3 px-2.5 sm:px-4 text-right text-xs font-semibold whitespace-nowrap">
                      <span className={available ? 'text-emerald-700' : 'text-slate-500'}>
                        {available ? tr('আজ আছে', 'Available') : tr('আজ নেই', 'Sold out')}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-sm text-[#54656F]">
                    {tr('কোনো পণ্য পাওয়া যায়নি', 'No items found')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
