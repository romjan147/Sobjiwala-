import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Phone,
  MessageCircle,
  RotateCcw,
  CheckCircle2,
  Clock,
  Truck,
  PackageCheck,
  XCircle,
  Lock,
  Star,
  MessageSquareWarning,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Coins,
} from 'lucide-react';
import {
  type FeedbackItem,
  type FeedbackType,
  type Order,
  type OrderStatus,
  type ShopSettings,
} from '../../types';
import { buildWhatsAppLink } from '../../utils/bengali';
import { supabase } from '../../lib/supabase';
import { useLanguage } from '../../context/LanguageContext';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { CallOptionsModal, type CallTarget } from '../CallOptionsModal';

interface CustomerOrdersViewProps {
  orders: Order[];
  settings: ShopSettings;
  feedbackList?: FeedbackItem[];
  onReorder: (order: Order) => void;
  onOpenFeedback: (type: FeedbackType, order?: Order | null) => void;
  onBack?: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const PROGRESS_STEPS: { key: OrderStatus; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'pending', icon: Clock },
  { key: 'accepted', icon: CheckCircle2 },
  { key: 'on_the_way', icon: Truck },
  { key: 'delivered', icon: PackageCheck },
];

export const CustomerOrdersView: React.FC<CustomerOrdersViewProps> = ({
  orders,
  settings,
  feedbackList = [],
  onReorder,
  onOpenFeedback,
  onBack,
  onToast,
}) => {
  const { tr, num, taka, qty, time, statusLabel, productName, slotLabel, reasonLabel } = useLanguage();
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmCancelOrder, setConfirmCancelOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState(() => tr('ভুল করে অর্ডার করেছি', 'Ordered by mistake'));
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(() => new Set());

  const toggleOrderDetails = (id: string) => {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  useBodyScrollLock(Boolean(confirmCancelOrder));

  const handleConfirmCancel = async () => {
    if (!confirmCancelOrder) return;
    if (confirmCancelOrder.status !== 'pending') {
      onToast(tr('অর্ডার গৃহীত হয়েছে, এখন বাতিল করা যাবে না।', 'Order already accepted and cannot be cancelled.'), 'error');
      setConfirmCancelOrder(null);
      return;
    }

    setCancellingId(confirmCancelOrder.id);
    try {
      // Strictly enforced server-side by Supabase RLS + BEFORE UPDATE trigger:
      // customer can only cancel while existing status == 'pending'
      const { error } = await supabase
        .from('orders')
        .update({
          status: 'cancelled',
          cancel_reason: cancelReason.trim().slice(0, 300) || 'কাস্টমার কর্তৃক বাতিল',
          cancelled_by: 'customer',
          cancelled_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', confirmCancelOrder.id);

      if (error) {
        throw error;
      }
      onToast(tr('অর্ডার বাতিল করা হয়েছে।', 'Order cancelled.'), 'info');
    } catch (error) {
      onToast(tr('অর্ডার ইতোমধ্যে গৃহীত হয়েছে, এখন বাতিল করা যাবে না।', 'Order has already been accepted and cannot be cancelled.'), 'error');
      console.error('Cancel blocked by Supabase RLS/trigger:', error);
    } finally {
      setCancellingId(null);
      setConfirmCancelOrder(null);
    }
  };

  if (orders.length === 0) {
    return (
      <div className="space-y-4 pb-24 animate-fade-in">
        {onBack && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              aria-label={tr('পিছনে যান', 'Go back')}
              className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] hover:bg-slate-50 shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-xl font-bold text-[#111B21]">{tr('আমার অর্ডার', 'My Orders')}</h2>
          </div>
        )}
        <div className="max-w-md mx-auto py-12 text-center space-y-4">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-white border border-slate-200 flex items-center justify-center text-[#128C7E]">
            <PackageCheck className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-bold text-[#111B21]">{tr('এখনও কোনো অর্ডার নেই', 'No orders yet')}</h2>
          <p className="text-base text-[#54656F]">
            {tr(
              'আপনার দেওয়া অর্ডারগুলো এখানে লাইভ স্ট্যাটাসসহ দেখতে পাবেন।',
              'You can track your orders and live status updates right here.'
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-28 lg:pb-10 animate-fade-in">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={tr('পিছনে যান', 'Go back')}
              className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] hover:bg-slate-50 shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <h2 className="text-xl sm:text-2xl font-bold text-[#111B21]">{tr('আমার অর্ডার', 'My Orders')}</h2>
        </div>
        <span className="text-sm text-[#54656F] tabular-nums shrink-0">
          {tr(`মোট ${num(orders.length)}টি`, `Total ${num(orders.length)}`)}
        </span>
      </div>

      <div className="space-y-4">
        {orders.map((order) => {
          const isTerminalBad = order.status === 'cancelled' || order.status === 'rejected';
          const isCompleted = order.status === 'delivered' || isTerminalBad;
          const isDetailsOpen = expandedOrderIds.has(order.id);
          const activeStepIdx = PROGRESS_STEPS.findIndex((s) => s.key === order.status);
          const canCancel = order.status === 'pending';
          const lockedAfterAccept =
            order.status === 'accepted' || order.status === 'on_the_way';
          const hasReview = feedbackList.some((f) => f.orderId === order.id && f.type === 'review');
          const hasComplaint = feedbackList.some((f) => f.orderId === order.id && f.type === 'complaint');
          const completedTimestamp =
            order.deliveredAt || order.cancelledAt || order.updatedAt || order.createdAt;

          // Completed orders: show Order Code, Final Bill, Date/Time, and Earned Points (customer-only)
          if (isCompleted && !isDetailsOpen) {
            const earnedPts = Math.max(0, Math.floor(Number(order.pointsEarned ?? 0)));
            return (
              <div
                key={order.id}
                className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-base sm:text-lg font-bold text-[#111B21] tabular-nums truncate">
                    {order.orderNumber}
                  </p>
                  <p className="text-xs text-[#54656F]">
                    {time(completedTimestamp)}
                  </p>
                  {!isTerminalBad && earnedPts > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-[11px] font-bold text-purple-800 tabular-nums">
                      <Coins className="w-3 h-3 text-fuchsia-600 shrink-0" />
                      {tr(`+${num(earnedPts)} পয়েন্ট যোগ হয়েছে`, `+${num(earnedPts)} pts earned`)}
                    </span>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className="text-lg font-bold text-[#075E54] tabular-nums">
                    {taka(order.total)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleOrderDetails(order.id)}
                    className="min-h-[36px] px-3 rounded-xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] text-xs font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    {tr('অর্ডারের বিস্তারিত', 'Order Details')}
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div key={order.id} className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-lg font-bold text-[#111B21] tabular-nums">
                      {order.orderNumber}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span
                      className={`text-sm font-bold ${
                        order.status === 'delivered'
                          ? 'text-emerald-700'
                          : isTerminalBad
                          ? 'text-red-700'
                          : order.status === 'pending'
                          ? 'text-amber-700'
                          : 'text-[#075E54]'
                      }`}
                    >
                      {statusLabel(order.status)}
                    </span>
                  </div>
                  <p className="text-xs text-[#54656F] mt-0.5">
                    {time(isCompleted ? completedTimestamp : order.createdAt)} · {slotLabel(order.deliverySlot)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className="text-xl font-bold text-[#075E54] tabular-nums">
                    {taka(order.total)}
                  </span>
                  {isCompleted && (
                    <button
                      type="button"
                      onClick={() => toggleOrderDetails(order.id)}
                      className="min-h-[32px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      {tr('সংক্ষেপে দেখুন', 'Hide Details')}
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* 4-step status tracker */}
              {!isTerminalBad ? (
                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {PROGRESS_STEPS.map((step, idx) => {
                    const done = idx <= activeStepIdx;
                    const Icon = step.icon;
                    return (
                      <div key={step.key} className="text-center space-y-1.5">
                        <div
                          className={`mx-auto w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                            done
                              ? 'bg-[#075E54] text-white'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <p
                          className={`text-[11px] leading-tight font-semibold ${
                            done ? 'text-[#075E54]' : 'text-slate-400'
                          }`}
                        >
                          {statusLabel(step.key)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-800">
                  <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{statusLabel(order.status)}</p>
                    {order.cancelReason && (
                      <p className="mt-0.5">{tr('কারণ', 'Reason')}: {reasonLabel(order.cancelReason)}</p>
                    )}
                  </div>
                </div>
              )}

              {/* Locked message after accept */}
              {lockedAfterAccept && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-sm text-amber-900">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <p className="leading-snug">
                    {tr(
                      'অর্ডার গৃহীত হয়েছে, এখন বাতিল করা যাবে না। সমস্যা হলে দোকানে কল করুন।',
                      'Order accepted and cannot be cancelled now. Call the shop if you need help.'
                    )}
                  </p>
                </div>
              )}

              {/* Assigned Rider Info */}
              {order.riderName && (order.status === 'accepted' || order.status === 'on_the_way') && (
                <div className="p-3.5 rounded-2xl bg-[#E8F5E9] border border-[#128C7E]/25 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-sm text-[#075E54]">
                    <Truck className="w-5 h-5 shrink-0" />
                    <div>
                      <p className="font-bold">{tr('ডেলিভারি রাইডার', 'Delivery Rider')}: {order.riderName}</p>
                      {order.riderPhone && (
                        <p className="text-xs tabular-nums">{order.riderPhone}</p>
                      )}
                    </div>
                  </div>
                  {order.riderPhone && (
                    <button
                      type="button"
                      onClick={() =>
                        setCallTarget({
                          name: order.riderName || tr('রাইডার', 'Rider'),
                          roleLabel: tr('ডেলিভারি রাইডার', 'Delivery Rider'),
                          phone: order.riderPhone!,
                          whatsapp: order.riderPhone!,
                          message: tr(
                            `আসসালামু আলাইকুম ${order.riderName || ''}, আমার অর্ডার ${order.orderNumber} নিয়ে কথা বলতে চাই।`,
                            `Assalamu Alaikum ${order.riderName || ''}, I would like to talk about order ${order.orderNumber}.`
                          ),
                        })
                      }
                      className="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#075E54] font-bold text-xs flex items-center gap-1.5 border border-[#128C7E]/20 shrink-0"
                    >
                      <Phone className="w-4 h-4" />
                      {tr('কল', 'Call')}
                    </button>
                  )}
                </div>
              )}

              {/* Ordered Items */}
              <div className="bg-[#F6F8F7] rounded-2xl p-3.5 space-y-1.5 text-sm">
                {order.items.map((item, idx) => (
                  <div key={`${item.productId}-${idx}`} className="flex items-center justify-between gap-3">
                    <span className="text-[#111B21]">
                      {productName(item.productId, item.name)} —{' '}
                      <span className="text-[#54656F] tabular-nums">{qty(item.qty, item.unit)}</span>
                    </span>
                    <span className="font-semibold text-[#111B21] tabular-nums shrink-0">
                      {taka(item.lineTotal)}
                    </span>
                  </div>
                ))}
                <div className="h-px bg-slate-200 my-1.5" />
                {isCompleted && order.addressText && (
                  <p className="text-xs text-[#54656F] pb-1">
                    {tr('ঠিকানা', 'Address')}: {order.addressText}
                  </p>
                )}
                <div className="flex justify-between text-xs text-[#54656F]">
                  <span>{tr('ডেলিভারি চার্জ', 'Delivery Charge')}</span>
                  <span className="tabular-nums">
                    {order.deliveryCharge === 0 ? tr('ফ্রি', 'Free') : taka(order.deliveryCharge)}
                  </span>
                </div>
                {(order.pointsDiscount ?? 0) > 0 && (
                  <div className="flex justify-between text-xs font-semibold text-emerald-700">
                    <span>
                      {tr(
                        `পয়েন্ট ছাড় (${num(order.pointsRedeemed ?? 0)} পয়েন্ট)`,
                        `Points Discount (${num(order.pointsRedeemed ?? 0)} pts)`
                      )}
                    </span>
                    <span className="tabular-nums">−{taka(order.pointsDiscount ?? 0)}</span>
                  </div>
                )}
                {(() => {
                  const earnedPts = Math.max(0, Math.floor(Number(order.pointsEarned ?? 0)));
                  if (earnedPts > 0 && !isTerminalBad) {
                    return (
                      <div className="mt-1.5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <Coins className="w-4 h-4 text-yellow-300 shrink-0" />
                          <span className="truncate">
                            {tr('এই অর্ডারে আপনার অ্যাকাউন্টে যোগ হয়েছে', 'Added to your account on this order')}
                          </span>
                        </span>
                        <span className="tabular-nums text-yellow-200 shrink-0">
                          +{num(earnedPts)} {tr('পয়েন্ট', 'pts')}
                        </span>
                      </div>
                    );
                  }
                  if (!isTerminalBad && earnedPts === 0) {
                    const spendUnit = Math.max(1, Math.floor(Number(settings.loyaltyEarnSpendUnit) || 100));
                    const earnRate = Math.max(0, Math.floor(Number(settings.loyaltyEarnPoints) || 0));
                    const expectedPts =
                      earnRate > 0 && order.subtotal >= spendUnit
                        ? Math.floor(order.subtotal / spendUnit) * earnRate
                        : 0;
                    if (expectedPts > 0) {
                      return (
                        <div className="mt-1.5 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-800 text-xs font-semibold">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Coins className="w-3.5 h-3.5 text-fuchsia-600 shrink-0" />
                            <span className="truncate">
                              {tr('পয়েন্ট হিসাব বাকি', 'Points pending')}
                            </span>
                          </span>
                          <span className="tabular-nums shrink-0 font-bold">
                            +{num(expectedPts)} {tr('পয়েন্ট', 'pts')}
                          </span>
                        </div>
                      );
                    }
                  }
                  return null;
                })()}
                {order.note && (
                  <p className="text-xs text-[#54656F] pt-1">{tr('নোট', 'Note')}: {order.note}</p>
                )}
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {canCancel && (
                  <button
                    type="button"
                    disabled={cancellingId === order.id}
                    onClick={() => setConfirmCancelOrder(order)}
                    className="min-h-[44px] px-4 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-sm transition-colors"
                  >
                    {tr('অর্ডার বাতিল করুন', 'Cancel Order')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onReorder(order)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-semibold text-sm flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  {tr('আবার অর্ডার করুন', 'Reorder')}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setCallTarget({
                      name: settings.shopName,
                      roleLabel: tr('দোকান', 'Shop'),
                      phone: settings.phone,
                      whatsapp: settings.whatsapp,
                      message: tr(
                        `আসসালামু আলাইকুম, আমার অর্ডার ${order.orderNumber} নিয়ে কথা বলতে চাই।`,
                        `Assalamu Alaikum, I would like to talk about order ${order.orderNumber}.`
                      ),
                    })
                  }
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-semibold text-sm flex items-center gap-1.5"
                >
                  <Phone className="w-4 h-4 text-[#075E54]" />
                  {tr('কল', 'Call')}
                </button>

                <a
                  href={buildWhatsAppLink(
                    settings.whatsapp,
                    tr(
                      `আসসালামু আলাইকুম, আমার অর্ডার ${order.orderNumber} নিয়ে কথা বলতে চাই।`,
                      `Assalamu Alaikum, I would like to talk about order ${order.orderNumber}.`
                    )
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#075E54] font-semibold text-sm flex items-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  {tr('হোয়াটসঅ্যাপ', 'WhatsApp')}
                </a>

                {order.status === 'delivered' && (
                  <button
                    type="button"
                    onClick={() => onOpenFeedback('review', order)}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-semibold text-sm flex items-center gap-1.5 transition-colors"
                  >
                    <Star className={`w-4 h-4 ${hasReview ? 'fill-amber-500 text-amber-500' : 'text-amber-600'}`} />
                    {hasReview ? tr('আবার রিভিউ', 'Review Again') : tr('রিভিউ দিন', 'Review')}
                  </button>
                )}

                {order.status !== 'pending' && (
                  <button
                    type="button"
                    onClick={() => onOpenFeedback('complaint', order)}
                    className="min-h-[44px] px-4 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-semibold text-sm flex items-center gap-1.5 transition-colors"
                  >
                    <MessageSquareWarning className="w-4 h-4" />
                    {hasComplaint ? tr('আরেকটি অভিযোগ', 'New Complaint') : tr('অভিযোগ', 'Complaint')}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Cancel confirmation dialog — portaled to body & pinned near the top of the screen */}
      {confirmCancelOrder &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-black/55 flex items-start justify-center p-4 pt-6 sm:pt-14 overflow-y-auto overscroll-contain"
            onClick={() => setConfirmCancelOrder(null)}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              className="w-full max-w-sm bg-white rounded-3xl p-6 space-y-4 shadow-2xl border border-slate-100 animate-fade-in"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold text-[#111B21]">
                {tr('অর্ডার বাতিল করবেন?', 'Cancel this order?')}
              </h3>
              <p className="text-sm text-[#54656F]">
                {tr('অর্ডার', 'Order')}{' '}
                <span className="font-bold text-[#111B21]">{confirmCancelOrder.orderNumber}</span>{' '}
                {tr('বাতিলের কারণ লিখুন:', '— enter cancellation reason:')}
              </p>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 text-sm focus:border-[#128C7E] focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmCancelOrder(null)}
                  className="min-h-[46px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-semibold"
                >
                  {tr('না, থাক', 'Keep Order')}
                </button>
                <button
                  type="button"
                  disabled={cancellingId === confirmCancelOrder.id}
                  onClick={handleConfirmCancel}
                  className="min-h-[46px] rounded-2xl bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-60"
                >
                  {cancellingId === confirmCancelOrder.id
                    ? tr('বাতিল হচ্ছে...', 'Cancelling...')
                    : tr('হ্যাঁ, বাতিল করুন', 'Yes, Cancel')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {callTarget && <CallOptionsModal target={callTarget} onClose={() => setCallTarget(null)} />}
    </div>
  );
};
