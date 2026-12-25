import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  MessageSquareWarning,
  Send,
  Star,
  X,
} from 'lucide-react';
import {
  COMPLAINT_SUBJECTS,
  type FeedbackItem,
  type FeedbackType,
  type Order,
} from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { isPermissionDeniedError, isSchemaMissingError, supabase } from '../../lib/supabase';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

interface FeedbackModalProps {
  initialType: FeedbackType;
  initialOrder?: Order | null;
  orders: Order[];
  onClose: () => void;
  onSubmitted: (item: FeedbackItem) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  initialType,
  initialOrder,
  orders,
  onClose,
  onSubmitted,
  onToast,
}) => {
  const { firebaseUser, profile } = useAuth();
  const { tr, num, isEn, taka } = useLanguage();
  useBodyScrollLock(true);

  const [type, setType] = useState<FeedbackType>(initialType);
  const [rating, setRating] = useState<number>(5);
  const [subjectKey, setSubjectKey] = useState<string>(COMPLAINT_SUBJECTS[0].key);
  const [selectedOrderId, setSelectedOrderId] = useState<string>(initialOrder?.id || '');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    setType(initialType);
    setSelectedOrderId(initialOrder?.id || '');
    setErrorText('');
  }, [initialType, initialOrder]);

  const ratingLabel = (val: number) => {
    if (val === 5) return tr('চমৎকার সেবা!', 'Excellent!');
    if (val === 4) return tr('খুব ভালো', 'Very Good');
    if (val === 3) return tr('মোটামুটি ভালো', 'Good');
    if (val === 2) return tr('আরও ভালো হতে পারতো', 'Needs improvement');
    return tr('খারাপ অভিজ্ঞতা', 'Poor experience');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');

    if (!firebaseUser) {
      setErrorText(tr('দয়া করে আগে লগইন করুন।', 'Please sign in first.'));
      return;
    }

    const cleanMsg = message.trim();
    if (cleanMsg.length < 3) {
      setErrorText(
        type === 'review'
          ? tr('আপনার মতামত অন্তত ৩ অক্ষরের লিখুন।', 'Please write at least 3 characters for your review.')
          : tr('অভিযোগের বিস্তারিত অন্তত ৩ অক্ষরের লিখুন।', 'Please describe your complaint (at least 3 characters).')
      );
      return;
    }

    const chosenOrder = orders.find((o) => o.id === selectedOrderId) || null;
    const chosenSubjectObj = COMPLAINT_SUBJECTS.find((s) => s.key === subjectKey);
    const dbSubject =
      type === 'complaint'
        ? chosenSubjectObj?.bn || 'অন্যান্য অভিযোগ'
        : '';

    const customerName = (profile?.name || chosenOrder?.customerName || 'কাস্টমার').trim().slice(0, 100);
    const customerPhone = (profile?.phone || chosenOrder?.customerPhone || '').trim().slice(0, 30);
    const customerEmail = (profile?.email || firebaseUser.email || '').trim().slice(0, 120);

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const newId = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const payload = {
        id: newId,
        type,
        user_id: firebaseUser.id,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_email: customerEmail,
        order_id: chosenOrder?.id || '',
        order_number: chosenOrder?.orderNumber || '',
        rating: type === 'review' ? rating : null,
        subject: dbSubject,
        message: cleanMsg.slice(0, 1000),
        status: 'open',
        admin_reply: '',
        created_at: nowIso,
        updated_at: nowIso,
      };

      const { error } = await supabase.from('feedback').insert(payload);
      if (error) throw error;

      const created: FeedbackItem = {
        id: newId,
        type,
        userId: firebaseUser.id,
        customerName,
        customerPhone,
        customerEmail,
        orderId: payload.order_id,
        orderNumber: payload.order_number,
        rating: payload.rating,
        subject: payload.subject,
        message: payload.message,
        status: 'open',
        adminReply: '',
        repliedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      onSubmitted(created);
      onToast(
        type === 'review'
          ? tr('আপনার রিভিউয়ের জন্য ধন্যবাদ! দোকানদার এটি দেখতে পাবেন।', 'Thank you for your review! The shopkeeper can now see it.')
          : tr('আপনার অভিযোগ জমা হয়েছে। দোকানদার দ্রুত যোগাযোগ করবেন।', 'Your complaint has been submitted. The shopkeeper will respond soon.'),
        'success'
      );
      onClose();
    } catch (err) {
      if (isSchemaMissingError(err) || isPermissionDeniedError(err)) {
        setErrorText(
          tr(
            'রিভিউ ও অভিযোগ সিস্টেমটি এখনও ডাটাবেসে চালু হয়নি — অনুগ্রহ করে অ্যাডমিনকে supabase_feedback_migration.sql রান করতে বলুন।',
            'Reviews & complaints table is not set up in Supabase yet. Please ask the admin to run supabase_feedback_migration.sql.'
          )
        );
      } else {
        setErrorText(
          (err as Error)?.message ||
            tr('জমা দিতে সমস্যা হয়েছে, আবার চেষ্টা করুন।', 'Could not submit. Please try again.')
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in overscroll-contain"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto overscroll-contain bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        {/* Header */}
        <div
          className={`px-5 py-4 flex items-center justify-between text-white ${
            type === 'review' ? 'bg-[#075E54]' : 'bg-rose-700'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {type === 'review' ? (
              <Star className="w-5 h-5 fill-amber-300 text-amber-300 shrink-0" />
            ) : (
              <MessageSquareWarning className="w-5 h-5 shrink-0" />
            )}
            <h3 className="text-lg font-bold truncate">
              {type === 'review'
                ? tr('রিভিউ দিন', 'Write a Review')
                : tr('অভিযোগ জানান', 'Submit a Complaint')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('বন্ধ করুন', 'Close')}
            className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Switcher between Review and Complaint */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setType('review');
                setErrorText('');
              }}
              className={`min-h-[42px] rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
                type === 'review'
                  ? 'bg-white text-[#075E54] shadow-sm'
                  : 'text-[#54656F]'
              }`}
            >
              <Star className={`w-4 h-4 ${type === 'review' ? 'fill-amber-400 text-amber-400' : ''}`} />
              {tr('রিভিউ দিন', 'Review')}
            </button>
            <button
              type="button"
              onClick={() => {
                setType('complaint');
                setErrorText('');
              }}
              className={`min-h-[42px] rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
                type === 'complaint'
                  ? 'bg-white text-rose-700 shadow-sm'
                  : 'text-[#54656F]'
              }`}
            >
              <MessageSquareWarning className="w-4 h-4" />
              {tr('অভিযোগ', 'Complaint')}
            </button>
          </div>

          {/* Sender identity summary */}
          <div className="px-3.5 py-2.5 rounded-2xl bg-[#F6F8F7] border border-slate-200 text-xs text-[#54656F] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#075E54] shrink-0" />
            <span className="truncate">
              {tr('পাঠাচ্ছেন', 'Sending as')}:{' '}
              <strong className="text-[#111B21]">{profile?.name || tr('কাস্টমার', 'Customer')}</strong>
              {profile?.phone ? ` · ${profile.phone}` : ''}
            </span>
          </div>

          {/* Optional Order selector */}
          {orders.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-[#111B21] block">
                {tr('কোন অর্ডার নিয়ে? (ঐচ্ছিক)', 'Which order? (optional)')}
              </label>
              <select
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm text-[#111B21]"
              >
                <option value="">
                  {tr('সাধারণ মতামত / অর্ডার ছাড়াই', 'General feedback / No specific order')}
                </option>
                {orders.slice(0, 20).map((ord) => (
                  <option key={ord.id} value={ord.id}>
                    {ord.orderNumber} — {taka(ord.total)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Review Star Rating OR Complaint Subject Chips */}
          {type === 'review' ? (
            <div className="space-y-2">
              <label className="text-sm font-semibold text-[#111B21] block">
                {tr('আপনার রেটিং দিন', 'Your Rating')}
              </label>
              <div className="flex items-center justify-between gap-2 bg-[#F6F8F7] border border-slate-200 rounded-2xl p-3">
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => setRating(starVal)}
                      aria-label={tr(`${num(starVal)} স্টার`, `${starVal} stars`)}
                      className="p-1 rounded-lg active:scale-90 transition-transform"
                    >
                      <Star
                        className={`w-8 h-8 transition-colors ${
                          starVal <= rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <span className="text-xs font-bold text-[#075E54] text-right">
                  {num(rating)}/৫ · {ratingLabel(rating)}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-sm font-semibold text-[#111B21] block">
                {tr('অভিযোগের ধরন বেছে নিন', 'Select complaint topic')}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {COMPLAINT_SUBJECTS.map((sub) => (
                  <button
                    key={sub.key}
                    type="button"
                    onClick={() => setSubjectKey(sub.key)}
                    className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-left text-xs font-semibold transition-colors ${
                      subjectKey === sub.key
                        ? 'bg-rose-50 border-rose-400 text-rose-800'
                        : 'bg-white border-slate-200 text-[#111B21]'
                    }`}
                  >
                    {isEn ? sub.en : sub.bn}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Message input */}
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-[#111B21] block">
              {type === 'review'
                ? tr('আপনার মতামত লিখুন *', 'Your review *')
                : tr('অভিযোগের বিস্তারিত লিখুন *', 'Describe the issue *')}
            </label>
            <textarea
              rows={4}
              maxLength={1000}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                type === 'review'
                  ? tr(
                      'পণ্য ও ডেলিভারি কেমন লেগেছে লিখুন...',
                      'Tell us about the product quality and delivery...'
                    )
                  : tr(
                      'কী সমস্যা হয়েছে বিস্তারিত লিখুন, আমরা দ্রুত সমাধানের চেষ্টা করবো...',
                      'Explain what went wrong so we can resolve it quickly...'
                    )
              }
              className="w-full p-3.5 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
            />
          </div>

          {errorText && (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorText}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`w-full min-h-[52px] rounded-2xl text-white font-bold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
              type === 'review'
                ? 'bg-[#075E54] hover:bg-[#064e46]'
                : 'bg-rose-700 hover:bg-rose-800'
            }`}
          >
            <Send className="w-4 h-4" />
            {submitting
              ? tr('জমা হচ্ছে...', 'Submitting...')
              : type === 'review'
              ? tr('রিভিউ জমা দিন', 'Submit Review')
              : tr('অভিযোগ জমা দিন', 'Submit Complaint')}
          </button>
        </div>
      </form>
    </div>
  );
};
