import React, { useState } from 'react';
import { X, Trash2, Check, Coins } from 'lucide-react';
import type { Product, ShopSettings } from '../../types';
import { roundMoney } from '../../utils/bengali';
import { estimateProductPoints } from '../../utils/loyalty';
import { getProductDiscount } from '../../utils/pricing';
import { useLanguage } from '../../context/LanguageContext';
import { VegVisual } from '../VegVisual';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

interface QtyPickerSheetProps {
  product: Product;
  settings?: Pick<
    ShopSettings,
    'loyaltyEarnSpendUnit' | 'loyaltyEarnPoints' | 'discountEnabled' | 'productDiscounts'
  > &
    Partial<Pick<ShopSettings, 'discountStartAt' | 'discountEndAt' | 'areasConfig'>>;
  userId?: string | null;
  nowMs?: number;
  initialQty?: number;
  onConfirm: (qty: number) => void;
  onRemove?: () => void;
  onClose: () => void;
}

const KG_PRESETS = [
  { bn: '২৫০ গ্রাম', en: '250 g', value: 0.25 },
  { bn: '৫০০ গ্রাম', en: '500 g', value: 0.5 },
  { bn: '১ কেজি', en: '1 kg', value: 1 },
  { bn: '২ কেজি', en: '2 kg', value: 2 },
  { bn: '৫ কেজি', en: '5 kg', value: 5 },
];

const UNIT_PRESETS = [1, 2, 3, 4, 5];

export const QtyPickerSheet: React.FC<QtyPickerSheetProps> = ({
  product,
  settings,
  userId,
  nowMs,
  initialQty,
  onConfirm,
  onRemove,
  onClose,
}) => {
  const { tr, num, taka, qty: formatQtyLang, unitLabel, productName } = useLanguage();
  useBodyScrollLock(true);
  const displayName = productName(product.id, product.name);
  const defaultQty = initialQty ?? (product.unit === 'kg' ? Math.max(product.minOrder, 0.5) : Math.max(product.minOrder, 1));
  const [qty, setQty] = useState<number>(defaultQty);
  const [customInput, setCustomInput] = useState<string>(String(defaultQty));

  const maxStock = product.stockQty >= 0 ? product.stockQty : Infinity;
  const disc = getProductDiscount(product, settings, { userId, nowMs });
  const lineTotal = roundMoney(qty * disc.finalPrice);
  const estimatedPts = settings ? estimateProductPoints(settings, lineTotal) : 0;
  const isOverStock = qty > maxStock;
  const isBelowMin = qty < product.minOrder;

  const selectPreset = (val: number) => {
    setQty(val);
    setCustomInput(String(val));
  };

  const handleCustomChange = (raw: string) => {
    setCustomInput(raw);
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      setQty(parsed);
    }
  };

  const handleSubmit = () => {
    if (qty <= 0 || isOverStock || isBelowMin) return;
    onConfirm(Number(qty.toFixed(2)));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 overscroll-contain"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto overscroll-contain bg-white rounded-t-3xl sm:rounded-3xl shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-12 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

        <div className="p-5 sm:p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <VegVisual
                imageUrl={product.imageUrl}
                iconKey={product.iconKey}
                name={displayName}
                className="w-16 h-16 rounded-2xl shrink-0 border border-slate-100"
              />
              <div>
                <h3 className="text-xl font-bold text-[#111B21]">{displayName}</h3>
                {disc.hasDiscount ? (
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                    <span className="text-sm text-slate-400 line-through">{taka(disc.originalPrice)}</span>
                    <span className="text-base text-[#075E54] font-bold">
                      {taka(disc.finalPrice)} / {unitLabel(product.unit)}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[11px] font-bold">
                      {tr(disc.labelBn, disc.labelEn)}
                    </span>
                  </div>
                ) : (
                  <p className="text-base text-[#075E54] font-semibold tabular-nums">
                    {taka(product.price)} / {unitLabel(product.unit)}
                  </p>
                )}
                {product.stockQty >= 0 && (
                  <p className="text-xs text-[#54656F]">
                    {tr('মজুত আছে:', 'In stock:')} {formatQtyLang(product.stockQty, product.unit)}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('বন্ধ করুন', 'Close')}
              className="p-2 rounded-xl text-[#54656F] hover:bg-slate-100 min-w-[44px] min-h-[44px] flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Preset Buttons */}
          <div className="space-y-2">
            <p className="text-sm font-semibold text-[#111B21]">{tr('পরিমাণ বেছে নিন', 'Choose quantity')}</p>
            <div className="grid grid-cols-3 gap-2.5">
              {product.unit === 'kg'
                ? KG_PRESETS.map((p) => {
                    const active = Math.abs(qty - p.value) < 0.001;
                    const disabled = p.value > maxStock;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        disabled={disabled}
                        onClick={() => selectPreset(p.value)}
                        className={`min-h-[48px] px-2 rounded-2xl text-sm font-semibold border transition-colors tabular-nums ${
                          active
                            ? 'bg-[#075E54] text-white border-[#075E54]'
                            : 'bg-white text-[#111B21] border-slate-200 hover:border-[#128C7E]'
                        } disabled:opacity-40 disabled:cursor-not-allowed`}
                      >
                        {tr(p.bn, p.en)}
                      </button>
                    );
                  })
                : UNIT_PRESETS.map((val) => {
                    const active = Math.abs(qty - val) < 0.001;
                    const disabled = val > maxStock;
                    return (
                      <button
                        key={val}
                        type="button"
                        disabled={disabled}
                        onClick={() => selectPreset(val)}
                        className={`min-h-[48px] px-2 rounded-2xl text-sm font-semibold border transition-colors tabular-nums ${
                          active
                            ? 'bg-[#075E54] text-white border-[#075E54]'
                            : 'bg-white text-[#111B21] border-slate-200 hover:border-[#128C7E]'
                        } disabled:opacity-40 disabled:cursor-not-allowed`}
                      >
                        {num(val)} {unitLabel(product.unit)}
                      </button>
                    );
                  })}
            </div>
          </div>

          {/* Custom numeric input */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-[#54656F]">
              {tr('অথবা নিজের মতো পরিমাণ লিখুন', 'Or enter custom quantity')} ({unitLabel(product.unit)})
            </label>
            <input
              type="number"
              inputMode="decimal"
              step={product.unit === 'kg' ? '0.25' : '1'}
              min={product.minOrder}
              value={customInput}
              onChange={(e) => handleCustomChange(e.target.value)}
              className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 text-lg font-semibold tabular-nums focus:border-[#128C7E]"
            />
            {isBelowMin && (
              <p className="text-xs text-red-600">
                {tr('সর্বনিম্ন অর্ডার:', 'Minimum order:')} {formatQtyLang(product.minOrder, product.unit)}
              </p>
            )}
            {isOverStock && (
              <p className="text-xs text-red-600">
                {tr('দুঃখিত, মজুতের চেয়ে বেশি দেওয়া যাবে না', 'Sorry, cannot exceed available stock')} ({formatQtyLang(product.stockQty, product.unit)})
              </p>
            )}
          </div>

          {/* Calculated summary */}
          <div className="bg-[#F6F8F7] rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-[#54656F]">{tr('নির্বাচিত পরিমাণ', 'Selected quantity')}</p>
                <p className="text-base font-bold text-[#111B21] tabular-nums">
                  {formatQtyLang(qty, product.unit)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-[#54656F]">{tr('মোট দাম', 'Total price')}</p>
                <p className="text-2xl font-bold text-[#075E54] tabular-nums">
                  {taka(lineTotal)}
                </p>
              </div>
            </div>
            {estimatedPts > 0 && (
              <div className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-violet-50 to-fuchsia-50 border border-purple-200/80 text-purple-800 text-xs font-bold">
                <Coins className="w-4 h-4 text-fuchsia-600 shrink-0" />
                <span>
                  {tr(
                    `এই পণ্যটি কিনলে আনুমানিক +${num(estimatedPts)} পয়েন্ট আপনার অ্যাকাউন্টে যোগ হবে!`,
                    `Buying this adds approx. +${num(estimatedPts)} pts to your account!`
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 pb-safe">
            {onRemove && initialQty && initialQty > 0 && (
              <button
                type="button"
                onClick={onRemove}
                aria-label={tr('কার্ট থেকে বাদ দিন', 'Remove from cart')}
                className="min-h-[52px] min-w-[52px] rounded-2xl bg-red-50 text-red-700 hover:bg-red-100 flex items-center justify-center transition-colors"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              disabled={qty <= 0 || isOverStock || isBelowMin}
              onClick={handleSubmit}
              className="flex-1 min-h-[52px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] disabled:opacity-50"
            >
              <Check className="w-5 h-5" />
              {initialQty && initialQty > 0
                ? tr('পরিমাণ আপডেট করুন', 'Update Quantity')
                : tr('কার্টে যোগ করুন', 'Add to Cart')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
