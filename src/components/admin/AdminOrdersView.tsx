import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Phone,
  MessageCircle,
  CheckCircle2,
  XCircle,
  Truck,
  PackageCheck,
  MapPin,
  ShoppingBasket,
  ArrowLeft,
  ListChecks,
  Mail,
  MessageSquareWarning,
  ShieldCheck,
  ShoppingBag,
  Star,
  User as UserIcon,
  ChevronRight,
  Printer,
  Clock,
  X,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  REJECT_REASONS,
  type FeedbackItem,
  type Order,
  type OrderStatus,
  type Product,
  type Rider,
  type ShopSettings,
  type VegUnit,
} from '../../types';
import {
  buildWhatsAppLink,
  isSameDay,
} from '../../utils/bengali';
import { mapRiderRow, supabase } from '../../lib/supabase';
import { useLanguage } from '../../context/LanguageContext';
import { LocationMap } from '../LocationMap';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { ThermalMemoModal } from './ThermalMemoModal';

export type OrderFilter = 'pending' | 'accepted' | 'on_the_way' | 'delivered' | 'closed' | 'today';

interface AdminOrdersViewProps {
  orders: Order[];
  products: Product[];
  settings?: ShopSettings;
  feedbackList?: FeedbackItem[];
  customerEmailMap?: Record<string, string>;
  initialFilter?: OrderFilter;
  onOpenFeedback?: (searchSeed?: string) => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AdminOrdersView: React.FC<AdminOrdersViewProps> = ({
  orders,
  products,
  settings = DEFAULT_SETTINGS,
  feedbackList = [],
  customerEmailMap = {},
  initialFilter = 'pending',
  onOpenFeedback,
  onBack,
  onToast,
}) => {
  const { tr, num, taka, qty, time, statusLabel, productName, slotLabel, reasonLabel } = useLanguage();
  const [filter, setFilter] = useState<OrderFilter>(initialFilter);
  const [summaryScope, setSummaryScope] = useState<'all' | 'today'>('all');
  const [showPackingList, setShowPackingList] = useState(false);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);
  const [reasonModal, setReasonModal] = useState<{
    order: Order;
    targetStatus: 'rejected' | 'cancelled';
  } | null>(null);
  const [selectedReason, setSelectedReason] = useState(REJECT_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [deliveryOverrideModal, setDeliveryOverrideModal] = useState<{
    order: Order;
    note: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [riders, setRiders] = useState<Rider[]>([]);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [detailMapOpen, setDetailMapOpen] = useState(false);
  const [memoOrder, setMemoOrder] = useState<{ order: Order; justAccepted?: boolean } | null>(null);

  const detailOrder = useMemo(
    () => (detailOrderId ? orders.find((o) => o.id === detailOrderId) ?? null : null),
    [detailOrderId, orders]
  );

  useBodyScrollLock(Boolean(detailOrder || memoOrder));

  useEffect(() => {
    let active = true;
    const loadRiders = async () => {
      const { data, error } = await supabase
        .from('riders')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: true });
      if (!active || error || !data) return;
      setRiders(data.map((r) => mapRiderRow(r as Record<string, unknown>)));
    };
    loadRiders();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (filter === 'today') return isSameDay(o.createdAt);
      if (filter === 'closed') {
        if (o.status !== 'rejected' && o.status !== 'cancelled') return false;
        if (summaryScope === 'today') return isSameDay(o.cancelledAt || o.updatedAt || o.createdAt);
        return true;
      }
      if (filter === 'delivered') {
        if (o.status !== 'delivered') return false;
        if (summaryScope === 'today') return isSameDay(o.deliveredAt || o.updatedAt || o.createdAt);
        return true;
      }
      return o.status === filter;
    });
  }, [orders, filter, summaryScope]);

  // Packing / market list: sum all vegetables across today's accepted/on_the_way orders
  const packingList = useMemo(() => {
    const agg = new Map<string, { productId: string; name: string; unit: VegUnit; qty: number }>();
    orders
      .filter((o) => isSameDay(o.createdAt) && (o.status === 'accepted' || o.status === 'on_the_way'))
      .forEach((o) => {
        o.items.forEach((item) => {
          const key = `${item.productId}_${item.unit}`;
          const prev = agg.get(key);
          if (prev) {
            prev.qty = Number((prev.qty + item.qty).toFixed(2));
          } else {
            agg.set(key, { productId: item.productId, name: item.name, unit: item.unit, qty: item.qty });
          }
        });
      });
    return Array.from(agg.values()).sort((a, b) => a.name.localeCompare(b.name, 'bn'));
  }, [orders]);

  const counts = useMemo(() => {
    return {
      pending: orders.filter((o) => o.status === 'pending').length,
      accepted: orders.filter((o) => o.status === 'accepted').length,
      on_the_way: orders.filter((o) => o.status === 'on_the_way').length,
      delivered: orders.filter((o) => o.status === 'delivered').length,
      closed: orders.filter((o) => o.status === 'rejected' || o.status === 'cancelled').length,
      today: orders.filter((o) => isSameDay(o.createdAt)).length,
    };
  }, [orders]);

  const orderCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    orders.forEach((o) => {
      if (o.userId) map.set(o.userId, (map.get(o.userId) || 0) + 1);
    });
    return map;
  }, [orders]);

  const handleAcceptOrder = async (order: Order) => {
    setBusyId(order.id);
    try {
      const nowIso = new Date().toISOString();
      const { error: orderErr } = await supabase
        .from('orders')
        .update({
          status: 'accepted',
          accepted_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', order.id);
      if (orderErr) throw orderErr;

      // Automatically decrement optional stockQty (stockQty >= 0) and mark unavailable at 0
      const productMap = new Map<string, Product>();
      products.forEach((p) => productMap.set(p.id, p));

      for (const item of order.items) {
        const prod = productMap.get(item.productId);
        if (prod && prod.stockQty >= 0) {
          const nextStock = Math.max(0, Number((prod.stockQty - item.qty).toFixed(2)));
          await supabase
            .from('products')
            .update({
              stock_qty: nextStock,
              is_available: nextStock > 0 ? prod.isAvailable : false,
              updated_at: nowIso,
            })
            .eq('id', prod.id);
        }
      }

      onToast(
        tr(`অর্ডার ${order.orderNumber} গ্রহণ করা হয়েছে!`, `Order ${order.orderNumber} accepted!`),
        'success'
      );
      setMemoOrder({
        order: { ...order, status: 'accepted', acceptedAt: nowIso },
        justAccepted: true,
      });
    } catch (error) {
      onToast((error as Error)?.message || tr('অর্ডার গ্রহণ করা যায়নি।', 'Could not accept order.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusUpdate = async (order: Order, nextStatus: OrderStatus) => {
    setBusyId(order.id);
    try {
      const nowIso = new Date().toISOString();
      const payload: Record<string, unknown> = {
        status: nextStatus,
        updated_at: nowIso,
      };
      if (nextStatus === 'on_the_way') payload.dispatched_at = nowIso;
      if (nextStatus === 'delivered') payload.delivered_at = nowIso;

      const { error } = await supabase.from('orders').update(payload).eq('id', order.id);
      if (error) throw error;
      onToast(`${tr('অর্ডার', 'Order')} ${order.orderNumber}: ${statusLabel(nextStatus)}`, 'success');
    } catch (error) {
      onToast((error as Error)?.message || tr('স্ট্যাটাস আপডেট করা যায়নি।', 'Could not update status.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminOverrideDelivery = async () => {
    if (!deliveryOverrideModal) return;
    const { order, note } = deliveryOverrideModal;
    const reasonText = note.trim() || 'রাইডার অ্যাপে সমস্যা ছিল / ফোনে নিশ্চিত করা হয়েছে';
    const tag = `[অ্যাডমিন নিশ্চিতকরণ: ${reasonText}]`;
    const mergedNote = order.note
      ? `${order.note}\n${tag}`.slice(0, 400)
      : tag.slice(0, 400);

    setBusyId(order.id);
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('orders')
        .update({
          status: 'delivered',
          delivered_at: nowIso,
          note: mergedNote,
          updated_at: nowIso,
        })
        .eq('id', order.id);
      if (error) throw error;
      onToast(
        tr(
          `অর্ডার ${order.orderNumber} অ্যাডমিন থেকে ডেলিভারি সম্পন্ন করা হয়েছে।`,
          `Order ${order.orderNumber} marked delivered by admin.`
        ),
        'success'
      );
      setDeliveryOverrideModal(null);
    } catch (error) {
      onToast((error as Error)?.message || tr('ডেলিভারি আপডেট করা যায়নি।', 'Could not update delivery.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignRider = async (order: Order, riderId: string) => {
    setBusyId(order.id);
    try {
      const nowIso = new Date().toISOString();
      if (!riderId) {
        const { error } = await supabase
          .from('orders')
          .update({
            rider_id: null,
            rider_name: '',
            rider_phone: '',
            updated_at: nowIso,
          })
          .eq('id', order.id);
        if (error) throw error;
        onToast(
          tr(`অর্ডার ${order.orderNumber} থেকে রাইডার সরানো হয়েছে।`, `Rider removed from order ${order.orderNumber}.`),
          'info'
        );
        return;
      }

      const rider = riders.find((r) => r.id === riderId);
      if (!rider) return;
      if (!rider.userId) {
        onToast(
          tr(
            `${rider.name} এখনও রাইডার অ্যাপে লগইন করেননি (বা সেটিংস থেকে অ্যাকাউন্ট সংযুক্ত হয়নি)।`,
            `${rider.name} has not signed in to the rider app yet (or account is not linked in settings).`
          ),
          'error'
        );
        return;
      }

      const { error } = await supabase
        .from('orders')
        .update({
          rider_id: rider.userId,
          rider_name: rider.name,
          rider_phone: rider.phone,
          updated_at: nowIso,
        })
        .eq('id', order.id);
      if (error) throw error;
      onToast(
        tr(
          `${rider.name}-কে অর্ডার ${order.orderNumber} অ্যাসাইন করা হয়েছে!`,
          `Order ${order.orderNumber} assigned to ${rider.name}!`
        ),
        'success'
      );
    } catch (error) {
      onToast((error as Error)?.message || tr('রাইডার অ্যাসাইন করা যায়নি।', 'Could not assign rider.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRejectOrCancel = async () => {
    if (!reasonModal) return;
    const { order, targetStatus } = reasonModal;
    const finalReason =
      selectedReason === 'অন্যান্য কারণ' && customReason.trim()
        ? customReason.trim()
        : selectedReason;

    setBusyId(order.id);
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('orders')
        .update({
          status: targetStatus,
          cancel_reason: finalReason.slice(0, 300),
          cancelled_by: 'admin',
          cancelled_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', order.id);
      if (error) throw error;
      onToast(
        tr(
          `অর্ডার ${order.orderNumber} ${statusLabel(targetStatus)} করা হয়েছে।`,
          `Order ${order.orderNumber} marked ${statusLabel(targetStatus)}.`
        ),
        'info'
      );
      setReasonModal(null);
      setCustomReason('');
    } catch (error) {
      onToast((error as Error)?.message || tr('অর্ডার বাতিল করা যায়নি।', 'Could not update order.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 pb-12 animate-fade-in">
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
            <h2 className="text-xl sm:text-2xl font-bold text-[#111B21]">{tr('অর্ডার ব্যবস্থাপনা', 'Order Management')}</h2>
            <p className="text-xs text-[#54656F]">{tr(`মোট অপেক্ষমাণ: ${num(counts.pending)}টি`, `Pending: ${num(counts.pending)}`)}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowPackingList((v) => !v)}
          className={`min-h-[44px] px-4 rounded-2xl text-sm font-bold flex items-center gap-2 transition-colors ${
            showPackingList
              ? 'bg-[#075E54] text-white'
              : 'bg-[#E8F5E9] text-[#075E54] hover:bg-[#DCF8C6]'
          }`}
        >
          <ListChecks className="w-5 h-5" />
          {tr('প্যাকিং / বাজার তালিকা', 'Packing List')}
        </button>
      </div>

      {/* Packing List Panel */}
      {showPackingList && (
        <div className="bg-white rounded-3xl border border-[#128C7E]/30 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-[#075E54] flex items-center gap-2">
              <ShoppingBasket className="w-5 h-5" />
              {tr('আজকের গৃহীত অর্ডারের মোট বাজার তালিকা', "Today's Total Packing List")}
            </h3>
            <span className="text-xs text-[#54656F] tabular-nums">
              {tr(`${num(packingList.length)}টি আইটেম`, `${num(packingList.length)} items`)}
            </span>
          </div>
          {packingList.length === 0 ? (
            <p className="text-sm text-[#54656F] py-3">
              {tr('আজ এখনও কোনো গৃহীত অর্ডার নেই।', 'No accepted orders for today yet.')}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {packingList.map((item) => (
                <div
                  key={`${item.productId}-${item.unit}`}
                  className="px-4 py-3 rounded-2xl bg-[#F6F8F7] border border-slate-200 flex items-center justify-between"
                >
                  <span className="font-bold text-[#111B21]">{productName(item.productId, item.name)}</span>
                  <span className="font-bold text-[#075E54] tabular-nums">
                    {tr('মোট', 'Total')} {qty(item.qty, item.unit)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { key: 'pending' as const, label: `${statusLabel('pending')} (${num(counts.pending)})` },
          { key: 'accepted' as const, label: `${statusLabel('accepted')} (${num(counts.accepted)})` },
          { key: 'on_the_way' as const, label: `${statusLabel('on_the_way')} (${num(counts.on_the_way)})` },
          { key: 'delivered' as const, label: `${statusLabel('delivered')} (${num(counts.delivered)})` },
          { key: 'closed' as const, label: `${tr('বাতিল/প্রত্যাখ্যাত', 'Closed')} (${num(counts.closed)})` },
          { key: 'today' as const, label: `${tr('আজকের সব', 'Today All')} (${num(counts.today)})` },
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

      {/* Delivered / Cancelled Customer Summary Panel */}
      {(filter === 'delivered' || filter === 'closed') && (
        <section
          className={`rounded-3xl border p-4 sm:p-5 space-y-3 ${
            filter === 'delivered'
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-red-50/70 border-red-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3
                className={`text-base sm:text-lg font-bold flex items-center gap-2 ${
                  filter === 'delivered' ? 'text-emerald-900' : 'text-red-900'
                }`}
              >
                {filter === 'delivered' ? (
                  <PackageCheck className="w-5 h-5" />
                ) : (
                  <XCircle className="w-5 h-5" />
                )}
                {filter === 'delivered'
                  ? tr('কাদের কাছে ডেলিভারি হয়েছে', 'Delivered Customers List')
                  : tr('কাদের অর্ডার বাতিল/প্রত্যাখ্যাত হয়েছে', 'Cancelled / Rejected Customers List')}
              </h3>
              <p
                className={`text-xs font-semibold tabular-nums mt-0.5 ${
                  filter === 'delivered' ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                {tr(
                  `মোট ${num(filtered.length)}টি অর্ডার · মোট মূল্য ${taka(
                    filtered.reduce((s, o) => s + o.total, 0)
                  )}`,
                  `${num(filtered.length)} order(s) · Total ${taka(
                    filtered.reduce((s, o) => s + o.total, 0)
                  )}`
                )}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-white/80 border border-slate-200">
              <button
                type="button"
                onClick={() => setSummaryScope('all')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors ${
                  summaryScope === 'all'
                    ? filter === 'delivered'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-red-700 text-white'
                    : 'text-[#54656F]'
                }`}
              >
                {tr('সব সময়', 'All Time')}
              </button>
              <button
                type="button"
                onClick={() => setSummaryScope('today')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors ${
                  summaryScope === 'today'
                    ? filter === 'delivered'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-red-700 text-white'
                    : 'text-[#54656F]'
                }`}
              >
                {tr('আজকের', 'Today')}
              </button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white/90 rounded-2xl border border-slate-200 p-8 text-center text-sm text-[#54656F]">
              {tr('এই তালিকায় কোনো অর্ডার নেই।', 'No orders in this list.')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filtered.map((o) => (
                <button
                  key={`summary-${o.id}`}
                  type="button"
                  onClick={() => {
                    setDetailMapOpen(false);
                    setDetailOrderId(o.id);
                  }}
                  className="text-left w-full bg-white hover:bg-slate-50 rounded-2xl border border-slate-200/90 hover:border-[#128C7E]/50 px-3.5 py-3 flex items-start justify-between gap-3 transition-all active:scale-[0.99] shadow-sm"
                >
                  <div className="min-w-0 space-y-0.5 flex-1">
                    <p className="font-bold text-sm text-[#111B21] truncate">
                      {o.customerName}{' '}
                      <span className="font-normal text-xs text-[#54656F] tabular-nums">
                        ({o.orderNumber})
                      </span>
                    </p>
                    <p className="text-xs text-[#54656F] tabular-nums">
                      {o.customerPhone} · {time(o.deliveredAt || o.cancelledAt || o.updatedAt || o.createdAt)}
                    </p>
                    {o.deliverySlot && (
                      <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-lg inline-flex items-center gap-1 max-w-full">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span className="truncate">{slotLabel(o.deliverySlot)}</span>
                      </p>
                    )}
                    {filter === 'delivered' && o.riderName && (
                      <p className="text-[11px] font-semibold text-emerald-700">
                        {tr('রাইডার', 'Rider')}: {o.riderName}
                      </p>
                    )}
                    {filter === 'closed' && (
                      <p className="text-[11px] font-semibold text-red-700">
                        {statusLabel(o.status)}
                        {o.cancelledBy
                          ? ` (${
                              o.cancelledBy === 'customer'
                                ? tr('কাস্টমার', 'Customer')
                                : o.cancelledBy === 'admin'
                                ? tr('অ্যাডমিন', 'Admin')
                                : o.cancelledBy
                            })`
                          : ''}
                        {o.cancelReason ? ` · ${reasonLabel(o.cancelReason)}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`text-sm font-extrabold tabular-nums ${
                        filter === 'delivered' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {taka(o.total)}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#075E54]">
                      {tr('আরও বিস্তারিত', 'More details')}
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Compact Clickable Customer Cards for active & today tabs (full details + actions inside More Details modal) */}
      {filter !== 'delivered' && filter !== 'closed' && (
        filtered.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-[#54656F]">
            {tr('এই তালিকায় কোনো অর্ডার নেই।', 'No orders in this list.')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {filtered.map((o) => {
              const statusBadgeClass =
                o.status === 'pending'
                  ? 'bg-red-100 text-red-800'
                  : o.status === 'accepted'
                  ? 'bg-amber-100 text-amber-900'
                  : o.status === 'on_the_way'
                  ? 'bg-sky-100 text-sky-900'
                  : o.status === 'delivered'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-700';

              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    setDetailMapOpen(false);
                    setDetailOrderId(o.id);
                  }}
                  className="text-left w-full bg-white hover:bg-slate-50 rounded-2xl border border-slate-200/90 hover:border-[#128C7E]/50 px-3.5 py-3 flex items-start justify-between gap-3 transition-all active:scale-[0.99] shadow-sm"
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-bold text-sm text-[#111B21] truncate max-w-full">
                        {o.customerName}{' '}
                        <span className="font-normal text-xs text-[#54656F] tabular-nums">
                          ({o.orderNumber})
                        </span>
                      </p>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg shrink-0 ${statusBadgeClass}`}>
                        {statusLabel(o.status)}
                      </span>
                    </div>
                    <p className="text-xs text-[#54656F] tabular-nums">
                      {o.customerPhone} · {time(o.createdAt)}
                    </p>
                    {o.deliverySlot && (
                      <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-lg inline-flex items-center gap-1 max-w-full">
                        <Clock className="w-3 h-3 shrink-0 text-amber-700" />
                        <span className="truncate">{slotLabel(o.deliverySlot)}</span>
                      </p>
                    )}
                    {o.riderName && (
                      <p className="text-[11px] font-semibold text-[#075E54] flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{o.riderName}</span>
                      </p>
                    )}
                    {o.cancelReason && (o.status === 'cancelled' || o.status === 'rejected') && (
                      <p className="text-[11px] font-semibold text-red-700 truncate">
                        {reasonLabel(o.cancelReason)}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-sm font-extrabold text-[#075E54] tabular-nums">
                      {taka(o.total)}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#075E54]">
                      {tr('আরও বিস্তারিত', 'More details')}
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )
      )}

      {/* Reject / Cancel Reason Modal */}
      {reasonModal && (
        <div
          className="fixed inset-0 z-[140] bg-black/50 flex items-center justify-center p-4"
          onClick={() => setReasonModal(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-[#111B21]">
              {reasonModal.targetStatus === 'rejected'
                ? tr('প্রত্যাখ্যানের কারণ', 'Rejection Reason')
                : tr('জরুরি বাতিলের কারণ', 'Cancellation Reason')}
            </h3>
            <div className="space-y-2">
              {REJECT_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedReason(r)}
                  className={`w-full text-left px-4 py-3 rounded-2xl border text-sm font-semibold ${
                    selectedReason === r
                      ? 'bg-red-50 border-red-400 text-red-800'
                      : 'bg-white border-slate-200 text-[#111B21]'
                  }`}
                >
                  {reasonLabel(r)}
                </button>
              ))}
            </div>
            {selectedReason === 'অন্যান্য কারণ' && (
              <input
                type="text"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder={tr('কারণ লিখুন...', 'Enter reason...')}
                className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 text-sm"
              />
            )}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="min-h-[46px] rounded-2xl bg-slate-100 text-[#111B21] font-semibold"
              >
                {tr('ফিরে যান', 'Back')}
              </button>
              <button
                type="button"
                onClick={handleConfirmRejectOrCancel}
                className="min-h-[46px] rounded-2xl bg-red-600 text-white font-bold"
              >
                {tr('নিশ্চিত করুন', 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Delivery Override Confirmation Modal */}
      {deliveryOverrideModal && (
        <div
          className="fixed inset-0 z-[140] bg-black/50 flex items-center justify-center p-4"
          onClick={() => setDeliveryOverrideModal(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-xl font-bold text-[#111B21] flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
                {tr('অ্যাডমিন ডেলিভারি নিশ্চিতকরণ', 'Admin Delivery Override')}
              </h3>
              <p className="text-sm text-[#54656F] leading-snug">
                {tr('অর্ডার', 'Order')}{' '}
                <span className="font-bold text-[#111B21]">{deliveryOverrideModal.order.orderNumber}</span>{' '}
                ({tr('রাইডার', 'Rider')}:{' '}
                <span className="font-semibold text-[#111B21]">
                  {deliveryOverrideModal.order.riderName || tr('নির্ধারিত', 'Assigned')}
                </span>
                ) —{' '}
                {tr(
                  'সাধারণত রাইডার অ্যাপ থেকে এটি সম্পন্ন করা হয়।',
                  'Normally completed from the rider app.'
                )}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[#111B21]">
                {tr('কারণ / মন্তব্য (ঐচ্ছিক)', 'Reason / Note (Optional)')}
              </label>
              <input
                type="text"
                value={deliveryOverrideModal.note}
                onChange={(e) =>
                  setDeliveryOverrideModal((prev) =>
                    prev ? { ...prev, note: e.target.value } : prev
                  )
                }
                placeholder={tr(
                  'যেমন: রাইডার অ্যাপে সমস্যা ছিল / ফোনে নিশ্চিত করা হয়েছে',
                  'e.g. Rider app issue / confirmed over phone'
                )}
                className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 text-sm focus:border-[#128C7E]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeliveryOverrideModal(null)}
                className="min-h-[46px] rounded-2xl bg-slate-100 text-[#111B21] font-semibold"
              >
                {tr('ফিরে যান', 'Back')}
              </button>
              <button
                type="button"
                disabled={busyId === deliveryOverrideModal.order.id}
                onClick={handleAdminOverrideDelivery}
                className="min-h-[46px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold disabled:opacity-60"
              >
                {tr('ডেলিভারি নিশ্চিত করুন', 'Confirm Delivered')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order More Details Modal (portaled to body for ALL tabs, includes live actions) */}
      {detailOrder &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-black/55 flex items-start justify-center p-3 sm:p-6 pt-6 sm:pt-10 overflow-y-auto"
            onClick={() => setDetailOrderId(null)}
          >
            <div
              className="w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col animate-fade-in"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="px-5 py-4 bg-[#F6F8F7] border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-[#111B21] tabular-nums">
                      {detailOrder.orderNumber}
                    </h3>
                    <span
                      className={`text-xs font-bold px-2.5 py-0.5 rounded-lg ${
                        detailOrder.status === 'delivered'
                          ? 'bg-emerald-100 text-emerald-800'
                          : detailOrder.status === 'pending'
                          ? 'bg-red-100 text-red-800'
                          : detailOrder.status === 'accepted'
                          ? 'bg-amber-100 text-amber-900'
                          : detailOrder.status === 'on_the_way'
                          ? 'bg-sky-100 text-sky-900'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {statusLabel(detailOrder.status)}
                    </span>
                  </div>
                  <p className="text-xs text-[#54656F] mt-0.5">
                    {time(detailOrder.createdAt)} ·{' '}
                    {detailOrder.deliveryType === 'free'
                      ? tr('ফ্রি ডেলিভারি', 'Free Delivery')
                      : tr('দ্রুত পেইড ডেলিভারি', 'Express Paid Delivery')}{' '}
                    ({slotLabel(detailOrder.deliverySlot)})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailOrderId(null)}
                  aria-label={tr('বন্ধ করুন', 'Close')}
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white border border-slate-200 text-[#54656F] hover:text-[#111B21] flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Modal Body */}
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {/* Customer Info */}
                {(() => {
                  const customerEmail = customerEmailMap[detailOrder.userId] || '';
                  const customerTotalOrders = orderCountByUser.get(detailOrder.userId) || 1;
                  const linkedFeedback = feedbackList.filter((f) => f.orderId === detailOrder.id);
                  const linkedReviews = linkedFeedback.filter((f) => f.type === 'review');
                  const linkedComplaints = linkedFeedback.filter((f) => f.type === 'complaint');
                  return (
                    <div className="p-4 rounded-2xl bg-[#F6F8F7] space-y-2.5">
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#54656F] flex items-center gap-1">
                          <UserIcon className="w-3.5 h-3.5 text-[#075E54]" />
                          {tr('অর্ডারকারী', 'Ordered by')}
                        </p>
                        <p className="font-bold text-[#111B21] text-base">{detailOrder.customerName}</p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#54656F]">
                          <span className="font-semibold text-[#111B21] text-sm tabular-nums">
                            {detailOrder.customerPhone}
                          </span>
                          {customerEmail && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="w-3.5 h-3.5" />
                              {customerEmail}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 font-semibold text-[#075E54] tabular-nums">
                            <ShoppingBag className="w-3.5 h-3.5" />
                            {tr(
                              `মোট ${num(customerTotalOrders)}টি অর্ডার`,
                              `${num(customerTotalOrders)} order(s)`
                            )}
                          </span>
                        </div>
                        <p className="text-sm text-[#111B21] leading-snug flex items-start gap-1.5 pt-0.5">
                          <MapPin className="w-4 h-4 text-[#075E54] shrink-0 mt-0.5" />
                          <span>{detailOrder.addressText}</span>
                        </p>
                        {detailOrder.deliverySlot && (
                          <div className="mt-1 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-bold flex items-center gap-2">
                            <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                            <span>
                              {tr('ডেলিভারি সময়:', 'Delivery Time:')}{' '}
                              {slotLabel(detailOrder.deliverySlot)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`tel:${detailOrder.customerPhone}`}
                          className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 text-[#111B21] font-semibold text-sm flex items-center gap-1.5"
                        >
                          <Phone className="w-4 h-4 text-[#075E54]" />
                          {tr('কল', 'Call')}
                        </a>
                        <a
                          href={buildWhatsAppLink(
                            detailOrder.customerPhone,
                            tr(
                              `আসসালামু আলাইকুম ${detailOrder.customerName}, সবজিওয়ালা থেকে বলছি। আপনার অর্ডার ${detailOrder.orderNumber} সম্পর্কে জানাচ্ছি।`,
                              `Assalamu Alaikum ${detailOrder.customerName}, calling from Sobjiwala regarding your order ${detailOrder.orderNumber}.`
                            )
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#E8F5E9] text-[#075E54] font-semibold text-sm flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-4 h-4" />
                          {tr('হোয়াটসঅ্যাপ', 'WhatsApp')}
                        </a>
                      </div>

                      {(linkedReviews.length > 0 || linkedComplaints.length > 0) && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {linkedReviews.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const orderNum = detailOrder.orderNumber;
                                setDetailOrderId(null);
                                onOpenFeedback?.(orderNum);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold hover:bg-amber-100"
                            >
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                              {tr(
                                `রিভিউ (${num(linkedReviews[0].rating || 0)}/৫)`,
                                `Review (${num(linkedReviews[0].rating || 0)}/5)`
                              )}
                            </button>
                          )}
                          {linkedComplaints.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const orderNum = detailOrder.orderNumber;
                                setDetailOrderId(null);
                                onOpenFeedback?.(orderNum);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold hover:bg-rose-100"
                            >
                              <MessageSquareWarning className="w-3.5 h-3.5" />
                              {tr(
                                `অভিযোগ (${num(linkedComplaints.length)})`,
                                `Complaint (${num(linkedComplaints.length)})`
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Map toggle */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setDetailMapOpen((v) => !v)}
                    className="text-sm font-semibold text-[#128C7E] hover:underline flex items-center gap-1.5"
                  >
                    <MapPin className="w-4 h-4" />
                    {detailMapOpen
                      ? tr('ম্যাপ লুকান', 'Hide map')
                      : tr('ম্যাপে কাস্টমারের লোকেশন দেখুন', 'View customer location on map')}
                  </button>
                  {detailMapOpen && (
                    <LocationMap
                      lat={detailOrder.lat}
                      lng={detailOrder.lng}
                      readonly
                      showNavigateButton
                      heightClass="h-48"
                    />
                  )}
                </div>

                {/* Items list & totals */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-2 text-sm">
                  <p className="text-xs font-bold text-[#54656F] pb-1 border-b border-slate-100">
                    {tr('অর্ডারকৃত পণ্যের তালিকা', 'Ordered Items')}
                  </p>
                  {detailOrder.items.map((item, idx) => (
                    <div key={`detail-${item.productId}-${idx}`} className="flex justify-between gap-2">
                      <span className="text-[#111B21]">
                        <span className="font-semibold">{productName(item.productId, item.name)}</span> —{' '}
                        {qty(item.qty, item.unit)}
                      </span>
                      <span className="font-semibold text-[#111B21] tabular-nums shrink-0">
                        {taka(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-slate-100 space-y-1 text-xs text-[#54656F]">
                    <div className="flex justify-between">
                      <span>{tr('পণ্যের মোট', 'Subtotal')}</span>
                      <span className="tabular-nums font-semibold text-[#111B21]">{taka(detailOrder.subtotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>{tr('ডেলিভারি চার্জ', 'Delivery')}</span>
                      <span className="tabular-nums font-semibold text-[#111B21]">
                        {detailOrder.deliveryCharge === 0 ? tr('ফ্রি', 'Free') : taka(detailOrder.deliveryCharge)}
                      </span>
                    </div>
                    {(detailOrder.pointsDiscount ?? 0) > 0 && (
                      <div className="flex justify-between text-emerald-700 font-semibold">
                        <span>
                          {tr(
                            `পয়েন্ট ছাড় (${num(detailOrder.pointsRedeemed ?? 0)} পয়েন্ট)`,
                            `Points discount (${num(detailOrder.pointsRedeemed ?? 0)} pts)`
                          )}
                        </span>
                        <span className="tabular-nums">−{taka(detailOrder.pointsDiscount ?? 0)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-extrabold text-[#075E54] pt-1.5 border-t border-slate-100">
                      <span>{tr('সর্বমোট বিল', 'Total Bill')}</span>
                      <span className="tabular-nums">{taka(detailOrder.total)}</span>
                    </div>
                  </div>
                </div>

                {/* Rider / Status metadata / Notes */}
                {(detailOrder.riderName || detailOrder.deliveredAt || detailOrder.cancelledAt || detailOrder.cancelReason || detailOrder.note) && (
                  <div className="space-y-2 text-xs">
                    {detailOrder.riderName && (
                      <p className="flex items-center gap-1.5 text-[#54656F]">
                        <Truck className="w-4 h-4 text-[#075E54]" />
                        {tr('রাইডার', 'Rider')}:{' '}
                        <span className="font-bold text-[#111B21]">
                          {detailOrder.riderName}
                          {detailOrder.riderPhone ? ` (${detailOrder.riderPhone})` : ''}
                        </span>
                      </p>
                    )}
                    {detailOrder.deliveredAt && (
                      <p className="text-emerald-700 font-semibold">
                        {tr('ডেলিভারি সম্পন্ন', 'Delivered at')}: {time(detailOrder.deliveredAt)}
                      </p>
                    )}
                    {detailOrder.cancelledAt && (
                      <p className="text-red-700 font-semibold">
                        {tr('বাতিলের সময়', 'Cancelled at')}: {time(detailOrder.cancelledAt)}
                        {detailOrder.cancelledBy
                          ? ` (${
                              detailOrder.cancelledBy === 'customer'
                                ? tr('কাস্টমার', 'Customer')
                                : detailOrder.cancelledBy === 'admin'
                                ? tr('অ্যাডমিন', 'Admin')
                                : detailOrder.cancelledBy
                            })`
                          : ''}
                      </p>
                    )}
                    {detailOrder.cancelReason && (
                      <p className="text-sm text-red-800 bg-red-50 rounded-xl px-3 py-2">
                        {tr('বাতিল/প্রত্যাখ্যানের কারণ', 'Reason')}: {reasonLabel(detailOrder.cancelReason)}
                      </p>
                    )}
                    {detailOrder.note && (
                      <p className="text-sm text-amber-900 bg-amber-50 rounded-xl px-3 py-2 whitespace-pre-line">
                        {tr('নোট', 'Note')}: {detailOrder.note}
                      </p>
                    )}
                  </div>
                )}

                {/* Active Order Controls (Accept / Reject / Assign Rider / Dispatch / Deliver) */}
                {detailOrder.status === 'pending' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busyId === detailOrder.id}
                      onClick={() => handleAcceptOrder(detailOrder)}
                      className="min-h-[48px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-5 h-5" />
                      {tr('গ্রহণ করুন', 'Accept')}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === detailOrder.id}
                      onClick={() => {
                        setSelectedReason(REJECT_REASONS[0]);
                        setReasonModal({ order: detailOrder, targetStatus: 'rejected' });
                      }}
                      className="min-h-[48px] rounded-2xl bg-red-50 hover:bg-red-100 text-red-700 font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      <XCircle className="w-5 h-5" />
                      {tr('প্রত্যাখ্যান করুন', 'Reject')}
                    </button>
                  </div>
                )}

                {(detailOrder.status === 'accepted' || detailOrder.status === 'on_the_way') && (
                  <div className="p-3.5 rounded-2xl bg-[#E8F5E9]/70 border border-[#128C7E]/25 space-y-2.5">
                    <div className="flex items-center gap-2 text-sm text-[#075E54] font-bold">
                      <Truck className="w-4 h-4 shrink-0" />
                      <span>
                        {detailOrder.riderName
                          ? `${tr('রাইডার', 'Rider')}: ${detailOrder.riderName}${detailOrder.riderPhone ? ` (${detailOrder.riderPhone})` : ''}`
                          : tr('কোনো রাইডার অ্যাসাইন করা হয়নি', 'No rider assigned')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        disabled={busyId === detailOrder.id}
                        value={
                          riders.find((r) => r.userId && r.userId === detailOrder.riderId)?.id || ''
                        }
                        onChange={(e) => handleAssignRider(detailOrder, e.target.value)}
                        className="flex-1 min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-[#111B21]"
                      >
                        <option value="">{tr('রাইডার বাছাই করুন...', 'Select rider...')}</option>
                        {riders.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.phone}){r.userId ? '' : tr(' — লগইন বাকি', ' — not signed in yet')}
                          </option>
                        ))}
                      </select>
                      {detailOrder.riderPhone && (
                        <a
                          href={`tel:${detailOrder.riderPhone}`}
                          aria-label={tr('রাইডারকে কল করুন', 'Call rider')}
                          className="min-w-[42px] min-h-[42px] rounded-xl bg-white border border-slate-200 text-[#075E54] flex items-center justify-center shrink-0"
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {detailOrder.status === 'accepted' && (
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={busyId === detailOrder.id}
                      onClick={() => handleStatusUpdate(detailOrder, 'on_the_way')}
                      className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#128C7E] hover:bg-[#0e7468] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      <Truck className="w-4 h-4" />
                      {detailOrder.riderId
                        ? tr('ম্যানুয়ালি পথে পাঠান', 'Dispatch Manually')
                        : tr('ডেলিভারির জন্য বের হয়েছি', 'Start Delivery')}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === detailOrder.id}
                      onClick={() => {
                        setSelectedReason(REJECT_REASONS[3]);
                        setReasonModal({ order: detailOrder, targetStatus: 'cancelled' });
                      }}
                      className="min-h-[46px] px-4 rounded-2xl bg-red-50 text-red-700 font-semibold text-sm"
                    >
                      {tr('জরুরি বাতিল', 'Cancel')}
                    </button>
                  </div>
                )}

                {detailOrder.status === 'on_the_way' && (
                  detailOrder.riderId ? (
                    <button
                      type="button"
                      disabled={busyId === detailOrder.id}
                      onClick={() => setDeliveryOverrideModal({ order: detailOrder, note: '' })}
                      className="w-full min-h-[46px] px-4 rounded-2xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      {tr(
                        'রাইডার অ্যাপে সমস্যা? অ্যাডমিন থেকে ডেলিভারি সম্পন্ন করুন',
                        'Rider app issue? Complete delivery as Admin'
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === detailOrder.id}
                      onClick={() => handleStatusUpdate(detailOrder, 'delivered')}
                      className="w-full min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      <PackageCheck className="w-5 h-5" />
                      {tr('ডেলিভারি হয়েছে', 'Mark Delivered')}
                    </button>
                  )
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F6F8F7] shrink-0 flex items-center gap-2.5">
                {detailOrder.status !== 'cancelled' && detailOrder.status !== 'rejected' && (
                  <button
                    type="button"
                    onClick={() => setMemoOrder({ order: detailOrder })}
                    className="flex-1 min-h-[44px] px-4 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Printer className="w-4 h-4 shrink-0" />
                    {tr('প্রিন্ট মেমো', 'Print Memo')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailOrderId(null)}
                  className={`${
                    detailOrder.status !== 'cancelled' && detailOrder.status !== 'rejected'
                      ? 'px-5'
                      : 'w-full'
                  } min-h-[44px] rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-[#111B21] font-bold text-sm`}
                >
                  {tr('বন্ধ করুন', 'Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {memoOrder && (
        <ThermalMemoModal
          order={memoOrder.order}
          settings={settings}
          justAccepted={memoOrder.justAccepted}
          onClose={() => setMemoOrder(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
