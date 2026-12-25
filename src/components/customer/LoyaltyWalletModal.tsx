import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coins, Gift, Sparkles, X } from 'lucide-react';
import type { ShopSettings } from '../../types';
import { supabase } from '../../lib/supabase';
import { useLanguage } from '../../context/LanguageContext';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

interface LoyaltyPointsModalProps {
  userId?: string;
  loyaltyPoints: number;
  settings: ShopSettings;
  showReferButton?: boolean;
  onOpenRefer?: () => void;
  onClose: () => void;
}

interface LoyaltyTxRow {
  id: string;
  kind: string;
  points_delta: number;
  order_number: string;
  created_at: string;
}

export const LoyaltyPointsModal: React.FC<LoyaltyPointsModalProps> = ({
  userId,
  loyaltyPoints,
  settings,
  showReferButton,
  onOpenRefer,
  onClose,
}) => {
  const { tr, num, taka, time } = useLanguage();
  const [pointTx, setPointTx] = useState<LoyaltyTxRow[]>([]);
  const [loadingTx, setLoadingTx] = useState(Boolean(userId));

  useBodyScrollLock(true);

  useEffect(() => {
    if (!userId) {
      setLoadingTx(false);
      return;
    }
    let active = true;
    setLoadingTx(true);
    supabase
      .from('loyalty_transactions')
      .select('id, kind, points_delta, order_number, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(12)
      .then(({ data, error }) => {
        if (!active) return;
        if (!error && data) {
          setPointTx(data as LoyaltyTxRow[]);
        }
        setLoadingTx(false);
      });
    return () => {
      active = false;
    };
  }, [userId, loyaltyPoints]);

  const pts = Math.max(0, Math.floor(Number(loyaltyPoints ?? 0)));
  const pUnit = Math.max(1, Math.floor(Number(settings.loyaltyPointsUnit) || 10));
  const mVal = Math.max(1, Math.floor(Number(settings.loyaltyMoneyValue) || 10));
  const spendUnit = Math.max(1, Math.floor(Number(settings.loyaltyEarnSpendUnit) || 100));
  const earnRate = Math.max(0, Math.floor(Number(settings.loyaltyEarnPoints) || 0));
  const approxMoney = Math.floor((pts / pUnit) * mVal);
  const remainder = pts % pUnit;
  const needed = pts >= pUnit ? 0 : pUnit - pts;
  const progressPct = pts >= pUnit ? 100 : Math.min(100, Math.round((remainder / pUnit) * 100));

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-[2px] flex items-start sm:items-center justify-center p-3 sm:p-4 pt-6 sm:pt-4 overflow-y-auto overscroll-contain animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] bg-white rounded-3xl overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Vibrant Header Banner */}
        <div className="relative bg-gradient-to-br from-violet-600 via-purple-600 to-fuchsia-600 text-white p-5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('বন্ধ করুন', 'Close')}
            className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-start justify-between gap-3 pr-10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-white/20 border border-white/30 text-yellow-300 flex items-center justify-center shrink-0 shadow-inner">
                <Coins className="w-7 h-7" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-purple-100 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                  {tr('আমার কয়েন / পয়েন্ট', 'My Coins / Points')}
                </p>
                <p className="text-3xl font-extrabold text-white tabular-nums leading-tight">
                  {num(pts)}{' '}
                  <span className="text-sm font-bold text-purple-100">
                    {tr('পয়েন্ট', 'pts')}
                  </span>
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 bg-white/15 border border-white/25 rounded-2xl px-4 py-2.5">
            <span className="text-xs font-semibold text-purple-50">
              {tr('বর্তমান পয়েন্টের সমান ছাড়', 'Current cash discount value')}
            </span>
            <span className="text-lg font-extrabold text-yellow-200 tabular-nums shrink-0">
              {taka(approxMoney)}
            </span>
          </div>
        </div>

        {/* Scrollable Details Body */}
        <div className="p-4 sm:p-5 overflow-y-auto overscroll-contain space-y-4">
          {/* Progress bar toward first redemption */}
          {settings.loyaltyEnabled && (
            <div className="rounded-2xl bg-violet-50 border border-violet-200 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-violet-900">
                <span>
                  {needed > 0
                    ? tr(
                        `আর মাত্র ${num(needed)} পয়েন্ট জমা হলেই ${taka(mVal)} ছাড়!`,
                        `Just ${num(needed)} more pts for ${taka(mVal)} off!`
                      )
                    : tr(
                        `আপনি এখনই ${taka(approxMoney)} পর্যন্ত ছাড় ভাঙ্গাতে পারবেন!`,
                        `You can redeem up to ${taka(approxMoney)} off right now!`
                      )}
                </span>
                <span className="tabular-nums shrink-0">
                  {num(pts)}/{num(pUnit)}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-violet-200/80 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* How to earn & how to redeem */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3.5 flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-[#075E54] flex items-center justify-center shrink-0">
                <Gift className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <p className="font-bold text-[#111B21]">
                  {tr('কীভাবে পয়েন্ট পাবেন', 'How to Earn')}
                </p>
                <p className="text-[#54656F] leading-snug">
                  {earnRate > 0
                    ? tr(
                        `প্রতি ${taka(spendUnit)} অর্ডারে +${num(earnRate)} পয়েন্ট আপনার অ্যাকাউন্টে যোগ হবে।`,
                        `Earn +${num(earnRate)} pts for every ${taka(spendUnit)} spent.`
                      )
                    : tr(
                        'বর্তমানে নতুন পয়েন্ট অর্জন সাময়িকভাবে বন্ধ আছে।',
                        'Earning new points is currently paused.'
                      )}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-purple-50/80 border border-purple-200/80 p-3.5 flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                <Coins className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <p className="font-bold text-[#111B21]">
                  {tr('কত পয়েন্টে কত ছাড়', 'Redemption Rate')}
                </p>
                <p className="text-[#54656F] leading-snug">
                  {settings.loyaltyEnabled
                    ? tr(
                        `${num(pUnit)} পয়েন্ট = ${taka(mVal)} ছাড়। চেকআউটে "পয়েন্ট ভাঙ্গান" টিক দিলেই সবজি, মাছ, মাংস বা ফল কেনায় ছাড় পাবেন।`,
                        `${num(pUnit)} pts = ${taka(mVal)} off. Check "Redeem Points" at checkout on any order.`
                      )
                    : tr(
                        'বর্তমানে পয়েন্ট ভাঙ্গানো সাময়িকভাবে বন্ধ আছে।',
                        'Point redemption is temporarily paused.'
                      )}
                </p>
              </div>
            </div>
          </div>

          {/* Quick Conversion Examples */}
          {settings.loyaltyEnabled && (
            <div className="rounded-2xl bg-[#F6F8F7] border border-slate-200 p-3.5 space-y-2">
              <p className="text-xs font-bold text-[#111B21]">
                {tr('এক নজরে কত পয়েন্টে কত টাকা', 'Points to Discount Guide')}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 5].map((mult) => (
                  <div
                    key={mult}
                    className="rounded-xl bg-white border border-slate-200 py-2 px-2 text-center"
                  >
                    <p className="text-xs font-extrabold text-purple-700 tabular-nums">
                      {num(pUnit * mult)} {tr('পয়েন্ট', 'pts')}
                    </p>
                    <p className="text-[11px] font-bold text-[#075E54] tabular-nums mt-0.5">
                      = {taka(mVal * mult)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Points History */}
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2">
            <p className="text-xs font-bold text-[#111B21]">
              {tr('সাম্প্রতিক পয়েন্ট ইতিহাস', 'Recent Points Activity')}
            </p>
            {loadingTx ? (
              <p className="text-xs text-[#54656F] py-3 text-center">
                {tr('লোড হচ্ছে...', 'Loading...')}
              </p>
            ) : pointTx.length === 0 ? (
              <p className="text-xs text-[#54656F] py-3 text-center">
                {tr(
                  'এখনও কোনো পয়েন্ট লেনদেন নেই। অর্ডার করলেই পয়েন্ট জমা হবে!',
                  'No points activity yet. Place an order to start earning!'
                )}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {pointTx.map((tx) => {
                  const isPositive = tx.points_delta > 0;
                  const kindText =
                    tx.kind === 'earn'
                      ? tr('অর্ডার থেকে অর্জিত', 'Earned on order')
                      : tx.kind === 'redeem'
                      ? tr('অর্ডারে ব্যবহৃত', 'Redeemed on order')
                      : tx.kind === 'refund'
                      ? tr('বাতিল অর্ডার সমন্বয়', 'Refund / adjustment')
                      : tx.kind === 'referral_bonus'
                      ? tr('রেফারেল বোনাস', 'Referral bonus')
                      : tx.kind === 'referee_bonus'
                      ? tr('স্বাগতম রেফারেল বোনাস', 'Welcome referral bonus')
                      : tr('পয়েন্ট সমন্বয়', 'Points adjustment');
                  return (
                    <div
                      key={tx.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#111B21] truncate">
                          {kindText} {tx.order_number ? `(${tx.order_number})` : ''}
                        </p>
                        <p className="text-[11px] text-[#54656F]">{time(tx.created_at)}</p>
                      </div>
                      <span
                        className={`font-extrabold tabular-nums shrink-0 ${
                          isPositive ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {isPositive ? `+${num(tx.points_delta)}` : num(tx.points_delta)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer button */}
        <div className="p-4 pt-2 border-t border-slate-100 shrink-0 bg-white space-y-2">
          {showReferButton && onOpenRefer && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRefer();
              }}
              className="w-full min-h-[44px] rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Gift className="w-4 h-4" />
              {tr('বন্ধুদের রেফার করে আরও পয়েন্ট আয় করুন', 'Refer friends to earn more points')}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-700 hover:to-fuchsia-700 text-white font-bold text-sm transition-colors"
          >
            {tr('ঠিক আছে', 'Got it')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
