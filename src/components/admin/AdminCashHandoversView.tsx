import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { Order, RiderCashHandover, RiderCashHandoverStatus } from '../../types';
import { isSameDay, roundMoney } from '../../utils/bengali';
import { supabase, SUPABASE_RIDER_CASH_SQL } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

interface AdminCashHandoversViewProps {
  handovers: RiderCashHandover[];
  orders: Order[];
  schemaError?: string;
  onRetry: () => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

type FilterTab = 'pending' | 'accepted' | 'rejected' | 'all';

export const AdminCashHandoversView: React.FC<AdminCashHandoversViewProps> = ({
  handovers,
  orders,
  schemaError = '',
  onRetry,
  onBack,
  onToast,
}) => {
  const { firebaseUser } = useAuth();
  const { tr, num, taka, time } = useLanguage();
  const [filter, setFilter] = useState<FilterTab>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});

  const summary = useMemo(() => {
    const pendingList = handovers.filter((h) => h.status === 'pending');
    const acceptedList = handovers.filter((h) => h.status === 'accepted');
    const acceptedToday = acceptedList.filter((h) =>
      isSameDay(h.resolvedAt || h.updatedAt || h.createdAt)
    );
    return {
      pendingCount: pendingList.length,
      pendingAmount: pendingList.reduce((s, h) => s + h.amount, 0),
      acceptedTodayAmount: acceptedToday.reduce((s, h) => s + h.amount, 0),
      totalAcceptedAmount: acceptedList.reduce((s, h) => s + h.amount, 0),
      rejectedCount: handovers.filter((h) => h.status === 'rejected').length,
    };
  }, [handovers]);

  // Per-rider cash accountability table
  const riderSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        riderId: string;
        riderName: string;
        riderPhone: string;
        todayDeliveredCount: number;
        todayDeliveredAmount: number;
        totalCodDelivered: number;
        acceptedHandover: number;
        pendingHandover: number;
      }
    >();

    const ensure = (riderId: string, name?: string, phone?: string) => {
      let item = map.get(riderId);
      if (!item) {
        item = {
          riderId,
          riderName: name || tr('রাইডার', 'Rider'),
          riderPhone: phone || '',
          todayDeliveredCount: 0,
          todayDeliveredAmount: 0,
          totalCodDelivered: 0,
          acceptedHandover: 0,
          pendingHandover: 0,
        };
        map.set(riderId, item);
      } else {
        if (!item.riderName && name) item.riderName = name;
        if (!item.riderPhone && phone) item.riderPhone = phone;
      }
      return item;
    };

    orders.forEach((o) => {
      if (!o.riderId || o.status !== 'delivered') return;
      const r = ensure(o.riderId, o.riderName, o.riderPhone);
      if (isSameDay(o.deliveredAt || o.updatedAt || o.createdAt)) {
        r.todayDeliveredCount += 1;
        r.todayDeliveredAmount += o.total;
      }
      if (o.paymentMethod === 'cod') {
        r.totalCodDelivered += o.total;
      }
    });

    handovers.forEach((h) => {
      if (!h.riderId) return;
      const r = ensure(h.riderId, h.riderName, h.riderPhone);
      if (h.status === 'accepted') r.acceptedHandover += h.amount;
      if (h.status === 'pending') r.pendingHandover += h.amount;
    });

    return Array.from(map.values()).sort((a, b) => {
      const aUnsettled = Math.max(0, a.totalCodDelivered - a.acceptedHandover);
      const bUnsettled = Math.max(0, b.totalCodDelivered - b.acceptedHandover);
      return bUnsettled - aUnsettled;
    });
  }, [orders, handovers, tr]);

  const filtered = useMemo(() => {
    if (filter === 'all') return handovers;
    return handovers.filter((h) => h.status === filter);
  }, [handovers, filter]);

  const handleResolve = async (
    handover: RiderCashHandover,
    nextStatus: Extract<RiderCashHandoverStatus, 'accepted' | 'rejected'>
  ) => {
    setBusyId(handover.id);
    try {
      const nowIso = new Date().toISOString();
      const noteText = (adminNotes[handover.id] || '').trim().slice(0, 300);
      const { error } = await supabase
        .from('rider_cash_handovers')
        .update({
          status: nextStatus,
          admin_note: noteText,
          accepted_by: firebaseUser?.id || null,
          resolved_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', handover.id);

      if (error) throw error;

      onToast(
        nextStatus === 'accepted'
          ? tr(
              `${handover.riderName}-এর ${taka(handover.amount)} ক্যাশ গ্রহণ করা হয়েছে!`,
              `Accepted ${taka(handover.amount)} cash from ${handover.riderName}!`
            )
          : tr(
              `${handover.riderName}-এর ${taka(handover.amount)} জমার অনুরোধ বাতিল করা হয়েছে।`,
              `Rejected ${taka(handover.amount)} handover from ${handover.riderName}.`
            ),
        nextStatus === 'accepted' ? 'success' : 'info'
      );
      setAdminNotes((prev) => {
        const next = { ...prev };
        delete next[handover.id];
        return next;
      });
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('ক্যাশ আপডেট করা যায়নি।', 'Could not update cash handover.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 pb-12 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label={tr('পিছনে যান', 'Go back')}
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#111B21]">
              {tr('রাইডার ক্যাশ হিসাব', 'Rider Cash Handovers')}
            </h2>
            <p className="text-xs text-[#54656F]">
              {tr(
                'রাইডারের দেওয়া ক্যাশ যাচাই করুন এবং গ্রহণ করুন',
                'Verify and accept cash handed over by riders'
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[42px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-[#075E54] flex items-center gap-1.5"
        >
          <RefreshCw className="w-4 h-4" />
          {tr('রিফ্রেশ', 'Refresh')}
        </button>
      </div>

      {/* Missing Schema Notice */}
      {schemaError && (
        <div className="bg-amber-50 border border-amber-200 rounded-3xl p-5 space-y-3 text-amber-950">
          <div className="space-y-1">
            <p className="font-bold text-base">
              {tr(
                'রাইডার ক্যাশ টেবিল এখনও তৈরি হয়নি',
                'Rider cash handover table is not created yet'
              )}
            </p>
            <p className="text-xs text-amber-800 leading-relaxed">
              {tr(
                'নিচের SQL কপি করে Supabase Dashboard → SQL Editor → New Query-তে পেস্ট করে একবার Run করুন।',
                'Copy the SQL below and run it once in Supabase Dashboard → SQL Editor → New Query.'
              )}{' '}
              ({schemaError})
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(SUPABASE_RIDER_CASH_SQL);
                onToast(
                  tr(
                    'SQL কপি হয়েছে — Supabase SQL Editor-এ Run করুন।',
                    'SQL copied — run it in Supabase SQL Editor.'
                  ),
                  'success'
                );
              } catch {
                onToast(
                  tr(
                    'কপি করা যায়নি, supabase_rider_cash_migration.sql ফাইল থেকে কপি করুন।',
                    'Could not copy; please copy from supabase_rider_cash_migration.sql.'
                  ),
                  'error'
                );
              }
            }}
            className="min-h-[42px] px-4 rounded-xl bg-amber-700 text-white text-sm font-bold flex items-center gap-2"
          >
            <Copy className="w-4 h-4" />
            {tr('SQL কপি করুন', 'Copy SQL')}
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-amber-50 border border-amber-200 rounded-3xl p-4 space-y-1">
          <p className="text-xs font-semibold text-amber-800 flex items-center gap-1.5">
            <Clock className="w-4 h-4" />
            {tr('অপেক্ষমাণ ক্যাশ গ্রহণ', 'Pending Acceptance')}
          </p>
          <p className="text-2xl font-bold text-amber-900 tabular-nums">
            {taka(summary.pendingAmount)}
          </p>
          <p className="text-xs text-amber-800 tabular-nums">
            {tr(`${num(summary.pendingCount)}টি অনুরোধ`, `${num(summary.pendingCount)} request(s)`)}
          </p>
        </div>
        <div className="bg-[#E8F5E9] border border-[#128C7E]/25 rounded-3xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#075E54] flex items-center gap-1.5">
            <Banknote className="w-4 h-4" />
            {tr('আজ গ্রহণ করেছি', 'Accepted Today')}
          </p>
          <p className="text-2xl font-bold text-[#075E54] tabular-nums">
            {taka(summary.acceptedTodayAmount)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-3xl p-4 space-y-1">
          <p className="text-xs font-semibold text-[#54656F] flex items-center gap-1.5">
            <Wallet className="w-4 h-4" />
            {tr('সর্বমোট গৃহীত ক্যাশ', 'Total Accepted')}
          </p>
          <p className="text-2xl font-bold text-[#111B21] tabular-nums">
            {taka(summary.totalAcceptedAmount)}
          </p>
        </div>
      </div>

      {/* Per-Rider Live Accountability */}
      {riderSummaries.length > 0 && (
        <section className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-base font-bold text-[#111B21] flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#075E54]" />
            {tr('রাইডার অনুযায়ী ক্যাশ হিসাব', 'Cash Breakdown by Rider')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {riderSummaries.map((r) => {
              const todayAmt = roundMoney(r.todayDeliveredAmount);
              const acceptedAmt = roundMoney(r.acceptedHandover);
              const pendingAmt = roundMoney(r.pendingHandover);
              const cashInHand = Math.max(
                0,
                roundMoney(r.totalCodDelivered - r.acceptedHandover - r.pendingHandover)
              );
              return (
                <div
                  key={r.riderId}
                  className="p-4 rounded-2xl bg-[#F6F8F7] border border-slate-200 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-[#111B21] truncate">{r.riderName}</p>
                      {r.riderPhone && (
                        <p className="text-xs text-[#54656F] tabular-nums">{r.riderPhone}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] text-[#54656F]">
                        {pendingAmt > 0
                          ? tr('নতুন ক্যাশ (পেন্ডিং বাদে)', 'New Cash (excl. pending)')
                          : tr('রাইডারের হাতে আছে', 'Cash in Hand')}
                      </p>
                      <p
                        className={`text-lg font-extrabold tabular-nums ${
                          cashInHand > 0 ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {taka(cashInHand)}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 pt-2.5 border-t border-slate-200/80 text-xs items-start">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[#54656F] truncate">{tr('আজ ডেলিভারি', 'Today')}</p>
                      <p className="font-bold text-[#111B21] tabular-nums leading-snug">
                        {taka(todayAmt)}
                      </p>
                      <p className="text-[11px] text-[#54656F] tabular-nums">
                        {tr(
                          `${num(r.todayDeliveredCount)}টি অর্ডার`,
                          `${num(r.todayDeliveredCount)} order(s)`
                        )}
                      </p>
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[#54656F] truncate">{tr('গৃহীত জমা', 'Received')}</p>
                      <p className="font-bold text-emerald-700 tabular-nums leading-snug">
                        {taka(acceptedAmt)}
                      </p>
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[#54656F] truncate">{tr('অপেক্ষায়', 'Pending')}</p>
                      <p className="font-bold text-amber-700 tabular-nums leading-snug">
                        {taka(pendingAmt)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          {
            key: 'pending' as const,
            label: `${tr('অপেক্ষায়', 'Pending')} (${num(summary.pendingCount)})`,
          },
          {
            key: 'accepted' as const,
            label: `${tr('গৃহীত', 'Accepted')} (${num(
              handovers.filter((h) => h.status === 'accepted').length
            )})`,
          },
          {
            key: 'rejected' as const,
            label: `${tr('বাতিল', 'Rejected')} (${num(summary.rejectedCount)})`,
          },
          {
            key: 'all' as const,
            label: `${tr('সব', 'All')} (${num(handovers.length)})`,
          },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
              filter === t.key
                ? 'bg-[#075E54] text-white'
                : 'bg-white text-[#54656F] border border-slate-200 hover:text-[#111B21]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Handovers List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-[#54656F]">
            {tr('এই তালিকায় কোনো ক্যাশ জমার তথ্য নেই।', 'No cash handovers in this list.')}
          </div>
        ) : (
          filtered.map((h) => {
            const busy = busyId === h.id;
            return (
              <article
                key={h.id}
                className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-[#111B21]">
                        {h.riderName || tr('রাইডার', 'Rider')}
                      </h3>
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-lg ${
                          h.status === 'pending'
                            ? 'bg-amber-100 text-amber-900'
                            : h.status === 'accepted'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {h.status === 'pending'
                          ? tr('এক্সেপ্টের অপেক্ষায়', 'Awaiting Acceptance')
                          : h.status === 'accepted'
                          ? tr('টাকা গ্রহণ করা হয়েছে', 'Accepted')
                          : tr('বাতিল', 'Rejected')}
                      </span>
                    </div>
                    <p className="text-xs text-[#54656F] mt-0.5 tabular-nums">
                      {h.riderPhone ? `${h.riderPhone} · ` : ''}
                      {time(h.createdAt)}
                    </p>
                  </div>
                  <p className="text-2xl font-extrabold text-[#075E54] tabular-nums">
                    {taka(h.amount)}
                  </p>
                </div>

                {h.note && (
                  <p className="text-sm bg-[#F6F8F7] text-[#111B21] rounded-2xl px-3.5 py-2">
                    {tr('রাইডারের নোট', 'Rider note')}: {h.note}
                  </p>
                )}

                {h.status !== 'pending' && (
                  <div className="text-xs text-[#54656F] space-y-1">
                    {h.resolvedAt && (
                      <p>
                        {h.status === 'accepted'
                          ? tr('গ্রহণ করা হয়েছে', 'Accepted at')
                          : tr('বাতিল করা হয়েছে', 'Rejected at')}
                        : {time(h.resolvedAt)}
                      </p>
                    )}
                    {h.adminNote && (
                      <p className="text-[#111B21] font-medium">
                        {tr('অ্যাডমিন নোট', 'Admin note')}: {h.adminNote}
                      </p>
                    )}
                  </div>
                )}

                {h.status === 'pending' && (
                  <div className="space-y-3 pt-1 border-t border-slate-100">
                    <input
                      type="text"
                      value={adminNotes[h.id] || ''}
                      onChange={(e) =>
                        setAdminNotes((prev) => ({ ...prev, [h.id]: e.target.value }))
                      }
                      placeholder={tr(
                        'মন্তব্য (ঐচ্ছিক, যেমন: গুনে বুঝে পেলাম)',
                        'Note (optional, e.g. Counted & received)'
                      )}
                      className="w-full min-h-[42px] px-3.5 rounded-2xl border border-slate-200 text-sm focus:border-[#128C7E] focus:outline-none"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResolve(h, 'accepted')}
                        className="min-h-[48px] px-4 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                        {busy
                          ? tr('আপডেট হচ্ছে...', 'Updating...')
                          : tr('হ্যাঁ, আমি টাকা এক্সেপ্ট করলাম', 'Yes, I Accepted the Cash')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleResolve(h, 'rejected')}
                        className="min-h-[48px] px-4 rounded-2xl bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                      >
                        <XCircle className="w-4 h-4" />
                        {tr('পাইনি / বাতিল', 'Reject')}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};
