import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Mail,
  MessageCircle,
  MessageSquareWarning,
  Phone,
  RefreshCw,
  Send,
  ShoppingBag,
  Star,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import {
  COMPLAINT_SUBJECTS,
  type FeedbackItem,
  type FeedbackStatus,
  type Order,
} from '../../types';
import { buildWhatsAppLink } from '../../utils/bengali';
import {
  formatDisplayEmail,
  supabase,
  SUPABASE_FEEDBACK_SQL,
} from '../../lib/supabase';
import { useLanguage } from '../../context/LanguageContext';

type FeedbackFilter = 'all' | 'review' | 'complaint' | 'open' | 'resolved';

interface AdminFeedbackViewProps {
  feedbackList: FeedbackItem[];
  orders: Order[];
  schemaError: string;
  initialSearch?: string;
  onFeedbackChange?: React.Dispatch<React.SetStateAction<FeedbackItem[]>>;
  onRetry: () => void;
  onOpenOrders: () => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AdminFeedbackView: React.FC<AdminFeedbackViewProps> = ({
  feedbackList,
  orders,
  schemaError,
  initialSearch = '',
  onFeedbackChange,
  onRetry,
  onOpenOrders,
  onBack,
  onToast,
}) => {
  const { tr, num, isEn, time } = useLanguage();
  const [filter, setFilter] = useState<FeedbackFilter>('all');
  const [search, setSearch] = useState(initialSearch);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeedbackItem | null>(null);

  const orderCountByUser = useMemo(() => {
    const map = new Map<string, number>();
    orders.forEach((o) => {
      if (o.userId) map.set(o.userId, (map.get(o.userId) || 0) + 1);
    });
    return map;
  }, [orders]);

  const stats = useMemo(() => {
    const reviews = feedbackList.filter((f) => f.type === 'review');
    const complaints = feedbackList.filter((f) => f.type === 'complaint');
    const openComplaints = complaints.filter((f) => f.status !== 'resolved').length;
    const openTotal = feedbackList.filter((f) => f.status === 'open').length;
    const ratingSum = reviews.reduce((sum, r) => sum + (r.rating || 0), 0);
    const avgRating = reviews.length > 0 ? Number((ratingSum / reviews.length).toFixed(1)) : 0;

    return {
      total: feedbackList.length,
      reviewsCount: reviews.length,
      complaintsCount: complaints.length,
      openComplaints,
      openTotal,
      resolvedCount: feedbackList.filter((f) => f.status === 'resolved').length,
      avgRating,
    };
  }, [feedbackList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feedbackList.filter((item) => {
      if (filter === 'review' && item.type !== 'review') return false;
      if (filter === 'complaint' && item.type !== 'complaint') return false;
      if (filter === 'open' && item.status !== 'open') return false;
      if (filter === 'resolved' && item.status !== 'resolved') return false;
      if (!q) return true;
      return (
        item.customerName.toLowerCase().includes(q) ||
        item.customerPhone.toLowerCase().includes(q) ||
        item.customerEmail.toLowerCase().includes(q) ||
        item.orderNumber.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q)
      );
    });
  }, [feedbackList, filter, search]);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_FEEDBACK_SQL);
      onToast(
        tr(
          'SQL কপি হয়েছে — Supabase SQL Editor-এ পেস্ট করে Run করুন।',
          'SQL copied — paste and run in Supabase SQL Editor.'
        ),
        'success'
      );
    } catch {
      onToast(
        tr(
          'কপি করা যায়নি, supabase_feedback_migration.sql ফাইলটি দেখুন।',
          'Could not copy; please use supabase_feedback_migration.sql.'
        ),
        'error'
      );
    }
  };

  const handleUpdateItem = async (
    item: FeedbackItem,
    nextStatus: FeedbackStatus,
    replyText?: string
  ) => {
    setBusyId(item.id);
    try {
      const nowIso = new Date().toISOString();
      const trimmedReply = replyText !== undefined ? replyText.trim().slice(0, 1000) : item.adminReply;
      const { error } = await supabase
        .from('feedback')
        .update({
          status: nextStatus,
          admin_reply: trimmedReply,
          replied_at: trimmedReply ? nowIso : item.repliedAt || null,
          updated_at: nowIso,
        })
        .eq('id', item.id);
      if (error) throw error;

      onFeedbackChange?.((prev) =>
        prev.map((f) =>
          f.id === item.id
            ? {
                ...f,
                status: nextStatus,
                adminReply: trimmedReply,
                repliedAt: trimmedReply ? nowIso : f.repliedAt,
                updatedAt: nowIso,
              }
            : f
        )
      );

      if (replyText !== undefined) {
        setReplyDrafts((prev) => {
          const clone = { ...prev };
          delete clone[item.id];
          return clone;
        });
      }

      onToast(
        trimmedReply && replyText !== undefined
          ? tr('উত্তর পাঠানো হয়েছে!', 'Reply sent!')
          : nextStatus === 'resolved'
          ? tr('সমাধান হয়েছে হিসেবে চিহ্নিত করা হলো।', 'Marked as resolved.')
          : tr('দেখা হয়েছে হিসেবে চিহ্নিত করা হলো।', 'Marked as reviewed.'),
        'success'
      );
    } catch (err) {
      onToast(
        (err as Error)?.message || tr('আপডেট করা যায়নি।', 'Could not update item.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const deletedId = deleteTarget.id;
    setBusyId(deletedId);
    try {
      const { error } = await supabase.from('feedback').delete().eq('id', deletedId);
      if (error) throw error;
      onFeedbackChange?.((prev) => prev.filter((f) => f.id !== deletedId));
      onToast(tr('মুছে ফেলা হয়েছে।', 'Deleted.'), 'info');
      setDeleteTarget(null);
    } catch (err) {
      onToast(
        (err as Error)?.message || tr('মুছে ফেলা যায়নি।', 'Could not delete item.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 pb-16 animate-fade-in">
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
              {tr('কাস্টমার রিভিউ ও অভিযোগ', 'Customer Reviews & Complaints')}
            </h2>
            <p className="text-xs text-[#54656F]">
              {tr(
                'কে রিভিউ বা অভিযোগ দিয়েছে তার নাম, ফোন, ইমেইল ও অর্ডার নম্বরসহ দেখুন',
                'See who submitted each review or complaint with phone, email & order info'
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Schema Migration Banner if public.feedback table isn't created yet */}
      {schemaError && (
        <div className="bg-amber-50 border border-amber-300 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-bold text-amber-950">
              {tr(
                'রিভিউ ও অভিযোগ টেবিলটি Supabase-এ এখনও তৈরি হয়নি',
                'Feedback table is not yet created in Supabase'
              )}
            </p>
            <p className="text-xs text-amber-900">
              {tr(
                'ডানপাশের বাটন থেকে SQL কপি করে Supabase Dashboard → SQL Editor → New Query-তে একবার Run করুন।',
                'Click Copy SQL and run it once in Supabase Dashboard → SQL Editor → New Query.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopySql}
              className="min-h-[42px] px-4 rounded-xl bg-amber-800 hover:bg-amber-900 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Copy className="w-4 h-4" />
              {tr('SQL কপি করুন', 'Copy SQL')}
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[42px] px-3.5 rounded-xl bg-white border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" />
              {tr('চেক করুন', 'Retry')}
            </button>
          </div>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white rounded-3xl border border-slate-200 p-4 space-y-1">
          <p className="text-xs text-[#54656F]">{tr('গড় রেটিং', 'Avg Rating')}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#075E54] flex items-center gap-1 tabular-nums">
            <Star className="w-5 h-5 fill-amber-400 text-amber-400 shrink-0" />
            {stats.reviewsCount > 0 ? num(stats.avgRating) : '—'}
          </p>
          <p className="text-[11px] text-[#54656F] tabular-nums">
            {tr(`${num(stats.reviewsCount)}টি রিভিউ`, `${num(stats.reviewsCount)} reviews`)}
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-4 space-y-1">
          <p className="text-xs text-[#54656F]">{tr('বাকি অভিযোগ', 'Open Complaints')}</p>
          <p className="text-2xl sm:text-3xl font-bold text-rose-700 tabular-nums">
            {num(stats.openComplaints)}
          </p>
          <p className="text-[11px] text-[#54656F] tabular-nums">
            {tr(`মোট ${num(stats.complaintsCount)}টি`, `${num(stats.complaintsCount)} total`)}
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-4 space-y-1">
          <p className="text-xs text-[#54656F]">{tr('মোট সমাধান', 'Resolved')}</p>
          <p className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
            {num(stats.resolvedCount)}
          </p>
          <p className="text-[11px] text-[#54656F] tabular-nums">
            {tr(`মোট ${num(stats.total)}টি`, `${num(stats.total)} total`)}
          </p>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 flex-1">
          {[
            { key: 'all' as const, label: `${tr('সব', 'All')} (${num(stats.total)})` },
            { key: 'review' as const, label: `${tr('রিভিউ', 'Reviews')} (${num(stats.reviewsCount)})` },
            { key: 'complaint' as const, label: `${tr('অভিযোগ', 'Complaints')} (${num(stats.complaintsCount)})` },
            { key: 'open' as const, label: `${tr('নতুন/বাকি', 'Open')} (${num(stats.openTotal)})` },
            { key: 'resolved' as const, label: `${tr('সমাধান', 'Resolved')} (${num(stats.resolvedCount)})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setFilter(t.key)}
              className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                filter === t.key
                  ? 'bg-[#075E54] text-white'
                  : 'bg-white text-[#54656F] border border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tr('নাম, ফোন বা অর্ডার নম্বর...', 'Search name, phone, order...')}
          className="sm:w-64 min-h-[42px] px-4 rounded-2xl bg-white border border-slate-200 text-sm"
        />
      </div>

      {/* Feedback Cards */}
      <div className="space-y-4">
        {filtered.length === 0 && (
          <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center text-[#54656F] space-y-1">
            <p className="font-bold text-[#111B21]">
              {tr('কোনো রিভিউ বা অভিযোগ পাওয়া যায়নি', 'No reviews or complaints found')}
            </p>
            <p className="text-sm">
              {tr(
                'কাস্টমাররা রিভিউ বা অভিযোগ পাঠালে সাথে সাথে এখানে দেখা যাবে।',
                'Customer submissions will appear here live.'
              )}
            </p>
          </div>
        )}

        {filtered.map((item) => {
          const isReview = item.type === 'review';
          const busy = busyId === item.id;
          const displayEmail = formatDisplayEmail(item.customerEmail);
          const customerOrderCount = orderCountByUser.get(item.userId) || 0;
          const subjectObj = COMPLAINT_SUBJECTS.find((s) => s.bn === item.subject);
          const draftReply = replyDrafts[item.id] ?? item.adminReply;

          const statusLabel =
            item.status === 'resolved'
              ? tr('সমাধান হয়েছে', 'Resolved')
              : item.status === 'reviewed'
              ? tr('দেখা হয়েছে', 'Reviewed')
              : tr('নতুন / অপেক্ষমাণ', 'New / Open');

          const statusBadgeClass =
            item.status === 'resolved'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : item.status === 'reviewed'
              ? 'bg-blue-50 text-blue-800 border-blue-200'
              : isReview
              ? 'bg-amber-50 text-amber-800 border-amber-200'
              : 'bg-rose-50 text-rose-800 border-rose-200';

          return (
            <article
              key={item.id}
              className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4"
            >
              {/* Top Type + Rating + Status */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {isReview ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#E8F5E9] text-[#075E54] text-xs font-bold">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                      {tr('রিভিউ', 'Review')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-50 text-rose-800 text-xs font-bold">
                      <MessageSquareWarning className="w-3.5 h-3.5" />
                      {tr('অভিযোগ', 'Complaint')}
                    </span>
                  )}

                  {isReview && item.rating && (
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-4 h-4 ${
                            s <= (item.rating || 0)
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-200'
                          }`}
                        />
                      ))}
                      <span className="text-xs font-bold text-[#111B21] ml-1 tabular-nums">
                        {num(item.rating)}/৫
                      </span>
                    </span>
                  )}

                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-lg border ${statusBadgeClass}`}>
                    {statusLabel}
                  </span>
                </div>

                <span className="text-xs text-[#54656F]">{time(item.createdAt)}</span>
              </div>

              {/* Customer Identity Box (so shopkeeper clearly sees WHO submitted) */}
              <div className="p-4 rounded-2xl bg-[#F6F8F7] border border-slate-200/80 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#54656F] flex items-center gap-1">
                    <UserIcon className="w-3.5 h-3.5 text-[#075E54]" />
                    {isReview
                      ? tr('রিভিউদাতা', 'Reviewed by')
                      : tr('অভিযোগকারী', 'Submitted by')}
                  </p>
                  <p className="font-bold text-[#111B21] text-base">{item.customerName}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#54656F]">
                    {item.customerPhone && (
                      <span className="font-semibold text-[#111B21] tabular-nums">
                        {item.customerPhone}
                      </span>
                    )}
                    {displayEmail && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" />
                        {displayEmail}
                      </span>
                    )}
                    {customerOrderCount > 0 && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#075E54] tabular-nums">
                        <ShoppingBag className="w-3.5 h-3.5" />
                        {tr(
                          `মোট ${num(customerOrderCount)}টি অর্ডার`,
                          `${num(customerOrderCount)} order${customerOrderCount === 1 ? '' : 's'}`
                        )}
                      </span>
                    )}
                  </div>
                  {item.orderNumber && (
                    <button
                      type="button"
                      onClick={onOpenOrders}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#075E54] hover:underline pt-0.5 tabular-nums"
                    >
                      {tr('সংশ্লিষ্ট অর্ডার', 'Linked Order')}: {item.orderNumber}
                    </button>
                  )}
                </div>

                {item.customerPhone && (
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`tel:${item.customerPhone}`}
                      className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-[#111B21] text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#075E54]" />
                      {tr('কল', 'Call')}
                    </a>
                    <a
                      href={buildWhatsAppLink(
                        item.customerPhone,
                        tr(
                          `আসসালামু আলাইকুম ${item.customerName}, সবজিওয়ালা থেকে বলছি। আপনার ${
                            isReview ? 'রিভিউ' : 'অভিযোগ'
                          } সম্পর্কে যোগাযোগ করছি।`,
                          `Assalamu Alaikum ${item.customerName}, reaching out from Sobjiwala regarding your ${
                            isReview ? 'review' : 'complaint'
                          }.`
                        )
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3 rounded-xl bg-[#E8F5E9] text-[#075E54] text-xs font-semibold flex items-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      {tr('হোয়াটসঅ্যাপ', 'WhatsApp')}
                    </a>
                  </div>
                )}
              </div>

              {/* Complaint Subject + Message */}
              <div className="space-y-1.5">
                {!isReview && item.subject && (
                  <p className="text-sm font-bold text-rose-800">
                    {tr('বিষয়', 'Topic')}: {isEn ? subjectObj?.en || item.subject : item.subject}
                  </p>
                )}
                <p className="text-sm sm:text-base text-[#111B21] leading-relaxed whitespace-pre-line bg-slate-50 border border-slate-100 rounded-2xl p-3.5">
                  {item.message}
                </p>
              </div>

              {/* Admin Reply Box */}
              <div className="space-y-2.5 pt-1 border-t border-slate-100">
                <label className="text-xs font-bold text-[#54656F] block">
                  {tr('দোকানদারের উত্তর (কাস্টমার তার অ্যাপে দেখতে পাবেন)', 'Shopkeeper Reply (visible to customer)')}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={1000}
                    value={draftReply}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    placeholder={tr(
                      'ধন্যবাদ জানান বা অভিযোগ সমাধানের কথা লিখুন...',
                      'Thank the customer or explain how it was resolved...'
                    )}
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:border-[#128C7E]"
                  />
                  <button
                    type="button"
                    disabled={busy || !draftReply.trim()}
                    onClick={() =>
                      handleUpdateItem(
                        item,
                        isReview ? 'reviewed' : 'resolved',
                        draftReply
                      )
                    }
                    className="min-h-[44px] px-4 rounded-xl bg-[#075E54] hover:bg-[#064e46] text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    {tr('উত্তর পাঠান', 'Send Reply')}
                  </button>
                </div>

                {/* Status actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.status !== 'reviewed' && item.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleUpdateItem(item, 'reviewed')}
                        className="min-h-[38px] px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {tr('দেখা হয়েছে', 'Mark Reviewed')}
                      </button>
                    )}
                    {item.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleUpdateItem(item, 'resolved')}
                        className="min-h-[38px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {tr('সমাধান হয়েছে', 'Mark Resolved')}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="min-h-[38px] px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {tr('মুছুন', 'Delete')}
                  </button>
                </div>
              </div>
            </article>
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
              {tr('এটি মুছে ফেলবেন?', 'Delete this entry?')}
            </h3>
            <p className="text-sm text-[#54656F]">
              {deleteTarget.customerName} —{' '}
              {deleteTarget.type === 'review'
                ? tr('রিভিউ', 'Review')
                : tr('অভিযোগ', 'Complaint')}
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
