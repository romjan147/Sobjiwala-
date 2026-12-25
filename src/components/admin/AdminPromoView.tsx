import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  Camera,
  Eye,
  EyeOff,
  History,
  Megaphone,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { PromoAd, PromoHistoryEntry, PromoTheme } from '../../types';
import { compressImageToDataUrl } from '../../utils/bengali';
import { buildPromoRowPayload, supabase } from '../../lib/supabase';
import { useLanguage } from '../../context/LanguageContext';

interface AdminPromoViewProps {
  promo: PromoAd;
  onBack: () => void;
  onSaved: (next: PromoAd) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const PROMO_TEMPLATES: Array<{
  label: string;
  labelEn: string;
  badge: string;
  badgeEn: string;
  title: string;
  titleEn: string;
  message: string;
  messageEn: string;
  theme: PromoTheme;
}> = [
  {
    label: 'বিশেষ ছাড়',
    labelEn: 'Special Discount',
    badge: 'আজকের অফার',
    badgeEn: "Today's Offer",
    title: 'আজ সব সবজিতে বিশেষ ছাড়!',
    titleEn: 'Special discount on all vegetables today!',
    message: 'তাজা সবজির স্টক চলে এসেছে। আজ অর্ডার করলেই সাশ্রয়ী দামে বাসায় পৌঁছে দেওয়া হবে।',
    messageEn: 'Fresh stock just arrived. Order today for home delivery at great prices.',
    theme: 'green',
  },
  {
    label: 'ফ্রি ডেলিভারি',
    labelEn: 'Free Delivery',
    badge: 'ফ্রি ডেলিভারি',
    badgeEn: 'Free Delivery',
    title: 'আজ ফ্রি ডেলিভারি চলছে!',
    titleEn: 'Free delivery available today!',
    message: 'নির্দিষ্ট সময়ের মধ্যে অর্ডার করুন এবং কোনো ডেলিভারি চার্জ ছাড়াই তাজা সবজি বুঝে নিন।',
    messageEn: 'Place your order within today and receive fresh produce with zero delivery charge.',
    theme: 'amber',
  },
  {
    label: 'দাম কমেছে',
    labelEn: 'Price Drop',
    badge: 'দাম কমেছে',
    badgeEn: 'Price Drop',
    title: 'আলু, পেঁয়াজ ও টমেটোর দাম কমেছে',
    titleEn: 'Lower prices on potato, onion & tomato',
    message: 'আজকের বাজারের চেয়ে কম দামে সেরা মানের সবজি নিতে এখনই কার্টে যোগ করুন।',
    messageEn: 'Add top-quality veggies to your cart now at below-market prices.',
    theme: 'red',
  },
  {
    label: 'নতুন সবজি',
    labelEn: 'Fresh Arrival',
    badge: 'তাজা আগমন',
    badgeEn: 'Fresh Arrival',
    title: 'একদম টাটকা সকালের সবজি এসেছে',
    titleEn: 'Fresh morning harvest is here',
    message: 'পাতা শাক, দেশি টমেটো, ফুলকপি ও কাঁচা মরিচ এখন স্টকে আছে—আগে অর্ডার করুন।',
    messageEn: 'Leafy greens, local tomato, cauliflower & green chili are in stock—order early.',
    theme: 'green',
  },
];

const THEME_OPTIONS: Array<{
  key: PromoTheme;
  label: string;
  labelEn: string;
  cardClass: string;
  badgeClass: string;
  swatchClass: string;
}> = [
  {
    key: 'green',
    label: 'সবুজ',
    labelEn: 'Green',
    cardClass: 'bg-[#075E54] text-white border-[#075E54]',
    badgeClass: 'bg-[#DCF8C6] text-[#075E54]',
    swatchClass: 'bg-[#075E54]',
  },
  {
    key: 'amber',
    label: 'কমলা',
    labelEn: 'Amber',
    cardClass: 'bg-amber-600 text-white border-amber-700',
    badgeClass: 'bg-amber-100 text-amber-950',
    swatchClass: 'bg-amber-600',
  },
  {
    key: 'red',
    label: 'লাল',
    labelEn: 'Red',
    cardClass: 'bg-rose-700 text-white border-rose-800',
    badgeClass: 'bg-rose-100 text-rose-900',
    swatchClass: 'bg-rose-700',
  },
];

export const getPromoThemeClasses = (theme: PromoTheme) => {
  return THEME_OPTIONS.find((t) => t.key === theme) || THEME_OPTIONS[0];
};

export const AdminPromoView: React.FC<AdminPromoViewProps> = ({
  promo,
  onBack,
  onSaved,
  onToast,
}) => {
  const { tr, isEn, time } = useLanguage();
  const [isActive, setIsActive] = useState(promo.isActive);
  const [badge, setBadge] = useState(promo.badge || 'আজকের অফার');
  const [title, setTitle] = useState(promo.title);
  const [message, setMessage] = useState(promo.message);
  const [imageUrl, setImageUrl] = useState(promo.imageUrl);
  const [ctaLabel, setCtaLabel] = useState(promo.ctaLabel || 'অফার দেখুন');
  const [theme, setTheme] = useState<PromoTheme>(promo.theme || 'green');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setIsActive(promo.isActive);
    setBadge(promo.badge || 'আজকের অফার');
    setTitle(promo.title);
    setMessage(promo.message);
    setImageUrl(promo.imageUrl);
    setCtaLabel(promo.ctaLabel || 'অফার দেখুন');
    setTheme(promo.theme || 'green');
  }, [promo]);

  const activeTheme = getPromoThemeClasses(theme);

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 900, 480, 0.72);
      setImageUrl(dataUrl);
      onToast(tr('বিজ্ঞাপনের ছবি প্রস্তুত হয়েছে!', 'Banner photo is ready!'), 'success');
    } catch {
      onToast(
        tr(
          'ছবি যোগ করতে সমস্যা হয়েছে। অন্য ছবি দিয়ে চেষ্টা করুন।',
          'Could not add photo. Please try another image.'
        ),
        'error'
      );
    }
  };

  const applyTemplate = (tpl: (typeof PROMO_TEMPLATES)[number]) => {
    setBadge(isEn ? tpl.badgeEn : tpl.badge);
    setTitle(isEn ? tpl.titleEn : tpl.title);
    setMessage(isEn ? tpl.messageEn : tpl.message);
    setTheme(tpl.theme);
    setIsActive(true);
  };

  const reuseHistory = (item: PromoHistoryEntry) => {
    setBadge(item.badge);
    setTitle(item.title);
    setMessage(item.message);
    setIsActive(true);
    onToast(
      tr(
        'আগের বিজ্ঞাপনটি ফর্মে আনা হয়েছে—চাইলে এডিট করে প্রকাশ করুন।',
        'Previous offer loaded—edit if needed and publish.'
      ),
      'info'
    );
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !message.trim()) {
      onToast(
        tr('বিজ্ঞাপনের শিরোনাম অথবা বিস্তারিত বার্তা লিখুন।', 'Enter a title or message for the ad.'),
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const nextVersion = Math.max(1, (promo.version || 0) + 1);
      const nextEntry: PromoHistoryEntry = {
        version: nextVersion,
        badge: badge.trim().slice(0, 40) || 'আজকের অফার',
        title: title.trim().slice(0, 120),
        message: message.trim().slice(0, 400),
        publishedAt: nowIso,
      };
      const nextHistory = [
        nextEntry,
        ...(promo.history || []).filter(
          (h) => !(h.title === nextEntry.title && h.message === nextEntry.message)
        ),
      ].slice(0, 5);

      const nextPromo: PromoAd = {
        isActive: true,
        badge: nextEntry.badge,
        title: nextEntry.title,
        message: nextEntry.message,
        imageUrl,
        ctaLabel: ctaLabel.trim().slice(0, 40) || 'অফার দেখুন',
        theme,
        version: nextVersion,
        publishedAt: nowIso,
        updatedAt: nowIso,
        history: nextHistory,
      };

      const { error } = await supabase
        .from('settings')
        .upsert(buildPromoRowPayload(nextPromo));
      if (error) throw error;

      setIsActive(true);
      onSaved(nextPromo);
      onToast(
        tr(
          'বিজ্ঞাপন প্রকাশ হয়েছে এবং কাস্টমারদের নোটিফিকেশন পাঠানো হয়েছে!',
          'Promo published and customers have been notified!'
        ),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('বিজ্ঞাপন প্রকাশ করা যায়নি।', 'Could not publish promo.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async () => {
    const targetActive = !isActive;
    if (targetActive && !title.trim() && !message.trim()) {
      onToast(
        tr(
          'আগে বিজ্ঞাপনের শিরোনাম বা বার্তা লিখে প্রকাশ করুন।',
          'Add a title or message before turning the ad on.'
        ),
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const nextPromo: PromoAd = {
        ...promo,
        isActive: targetActive,
        badge: badge.trim().slice(0, 40) || 'আজকের অফার',
        title: title.trim().slice(0, 120),
        message: message.trim().slice(0, 400),
        imageUrl,
        ctaLabel: ctaLabel.trim().slice(0, 40) || 'অফার দেখুন',
        theme,
        version: promo.version || 0,
        publishedAt: promo.publishedAt || nowIso,
        updatedAt: nowIso,
        history: promo.history || [],
      };
      const { error } = await supabase
        .from('settings')
        .upsert(buildPromoRowPayload(nextPromo));
      if (error) throw error;

      setIsActive(targetActive);
      onSaved(nextPromo);
      onToast(
        targetActive
          ? tr('বিজ্ঞাপন হোম পেজে চালু করা হয়েছে।', 'Promo banner is now visible on Home.')
          : tr('বিজ্ঞাপন হোম পেজ থেকে লুকানো হয়েছে।', 'Promo banner hidden from Home.'),
        'info'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('অবস্থা পরিবর্তন করা যায়নি।', 'Could not update promo status.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 pb-16 max-w-3xl mx-auto animate-fade-in">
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
            <h2 className="text-xl sm:text-2xl font-bold text-[#111B21] flex items-center gap-2">
              <Megaphone className="w-6 h-6 text-[#075E54]" />
              {tr('বিজ্ঞাপন ও অফার', 'Ads & Offers')}
            </h2>
            <p className="text-xs text-[#54656F]">
              {tr(
                'এখানে প্রকাশ করলে হোম পেজে দেখাবে ও কাস্টমারদের নোটিফিকেশন যাবে',
                'Published ads appear on Home and notify customers'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleToggleActive}
          className={`min-h-[42px] px-4 rounded-xl text-sm font-bold flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
            isActive
              ? 'bg-[#E8F5E9] text-[#075E54] border border-[#128C7E]/30'
              : 'bg-slate-200 text-[#54656F]'
          }`}
        >
          {isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          {isActive ? tr('হোমে চালু আছে', 'Live on Home') : tr('হোমে বন্ধ আছে', 'Hidden')}
        </button>
      </div>

      {/* Live Preview */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-[#54656F]">
          {tr(
            'কাস্টমারের হোম পেজে যেভাবে দেখাবে (লাইভ প্রিভিউ):',
            'How customers will see it on Home (live preview):'
          )}
        </p>
        <div
          className={`rounded-3xl border overflow-hidden shadow-sm transition-colors ${activeTheme.cardClass}`}
        >
          {imageUrl && (
            <div className="relative h-36 sm:h-44 w-full bg-black/15 overflow-hidden">
              <img
                src={imageUrl}
                alt={title || tr('বিজ্ঞাপনের ছবি', 'Promo banner')}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
            </div>
          )}
          <div className="p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${activeTheme.badgeClass}`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {badge.trim() || tr('আজকের অফার', "Today's Offer")}
              </span>
              {promo.publishedAt && (
                <span className="text-[11px] text-white/80">
                  {time(promo.publishedAt)}
                </span>
              )}
            </div>
            <h3 className="text-lg sm:text-xl font-bold leading-snug">
              {title.trim() ||
                tr('এখানে আপনার আজকের অফারের শিরোনাম দেখাবে', 'Your offer headline will appear here')}
            </h3>
            <p className="text-sm text-white/90 leading-relaxed whitespace-pre-line">
              {message.trim() ||
                tr(
                  'অফারের বিস্তারিত বিবরণ এখানে দেখাবে — কাস্টমার অ্যাপে ঢুকলেই এটি দেখতে পাবে।',
                  'Offer details will appear here as soon as customers open the app.'
                )}
            </p>
            <div className="pt-2">
              <span className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-white text-[#075E54] text-xs font-bold shadow-sm">
                {ctaLabel.trim() || tr('অফার দেখুন', 'View Offer')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Form */}
      <form
        onSubmit={handlePublish}
        className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4"
      >
        {/* Quick templates */}
        <div className="space-y-2">
          <p className="text-xs font-bold text-[#54656F]">
            {tr('এক ট্যাপে তৈরি টেমপ্লেট:', 'One-tap templates:')}
          </p>
          <div className="flex flex-wrap gap-2">
            {PROMO_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#F6F8F7] hover:bg-[#E8F5E9] border border-slate-200 text-xs font-bold text-[#075E54] transition-colors"
              >
                + {isEn ? tpl.labelEn : tpl.label}
              </button>
            ))}
          </div>
        </div>

        {/* Theme color selector */}
        <div className="space-y-2">
          <label className="text-sm font-semibold text-[#111B21] block">
            {tr('ব্যানারের রঙ', 'Banner color')}
          </label>
          <div className="flex items-center gap-2.5">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setTheme(opt.key)}
                className={`min-h-[40px] px-3.5 rounded-xl border text-sm font-semibold flex items-center gap-2 transition-colors ${
                  theme === opt.key
                    ? 'border-[#075E54] bg-[#E8F5E9] text-[#075E54]'
                    : 'border-slate-200 bg-white text-[#54656F]'
                }`}
              >
                <span className={`w-4 h-4 rounded-full ${opt.swatchClass}`} />
                {isEn ? opt.labelEn : opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-[#111B21]">
              {tr('ছোট ট্যাগ / লেবেল', 'Badge / Label')}
            </label>
            <input
              type="text"
              value={badge}
              onChange={(e) => setBadge(e.target.value)}
              maxLength={40}
              placeholder={tr('যেমন: আজকের অফার', "e.g., Today's Offer")}
              className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-[#111B21]">
              {tr('ব্যানারের ছবি (ঐচ্ছিক)', 'Banner photo (optional)')}
            </label>
            <div className="flex items-center gap-2">
              <label className="flex-1 min-h-[46px] px-4 rounded-2xl bg-[#F6F8F7] hover:bg-[#E8F5E9] border border-dashed border-[#128C7E]/50 text-[#075E54] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors">
                <Camera className="w-4 h-4" />
                {imageUrl
                  ? tr('ছবি পরিবর্তন করুন', 'Change photo')
                  : tr('ছবি যোগ করুন', 'Add photo')}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePickPhoto}
                  className="hidden"
                />
              </label>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  aria-label={tr('ছবি মুছুন', 'Remove photo')}
                  className="min-w-[46px] min-h-[46px] rounded-2xl bg-red-50 text-red-600 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-semibold text-[#111B21]">
            {tr('বিজ্ঞাপনের শিরোনাম *', 'Headline *')}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder={tr(
              'যেমন: আজ ৫০০ টাকার অর্ডারে কাঁচা মরিচ ফ্রি!',
              'e.g., Free green chili on orders over ৳500!'
            )}
            className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 text-base font-medium focus:border-[#128C7E]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-semibold text-[#111B21]">
            {tr('বিস্তারিত বার্তা', 'Details')}
          </label>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={400}
            placeholder={tr(
              'কাস্টমারদের জন্য আজকের অফার বা জরুরি ঘোষণা লিখুন...',
              "Write today's offer or announcement for customers..."
            )}
            className="w-full p-3.5 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-semibold text-[#111B21]">
            {tr('অ্যাকশন বাটনের লেখা (Popup Button Label)', 'Popup Action Button Label')}
          </label>
          <input
            type="text"
            value={ctaLabel}
            onChange={(e) => setCtaLabel(e.target.value)}
            maxLength={40}
            placeholder={tr('যেমন: অফার দেখুন / ঠিক আছে', 'e.g., View Offer / OK')}
            className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-sm focus:border-[#128C7E]"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[54px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] disabled:opacity-60"
        >
          <BellRing className="w-5 h-5" />
          {saving
            ? tr('প্রকাশ হচ্ছে...', 'Publishing...')
            : tr('প্রকাশ করুন ও নোটিফিকেশন পাঠান', 'Publish & Notify Customers')}
        </button>

        <p className="text-xs text-[#54656F] text-center leading-snug">
          {tr(
            'প্রকাশ করলে সাথে সাথেই সব কাস্টমারের হোম পেজে বিজ্ঞাপনটি দেখাবে এবং নতুন অফারের নোটিফিকেশন যাবে।',
            'Publishing updates the Home banner immediately and alerts all customers.'
          )}
        </p>
      </form>

      {/* Previous Offers History */}
      {promo.history && promo.history.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-base font-bold text-[#111B21] flex items-center gap-2">
            <History className="w-4 h-4 text-[#075E54]" />
            {tr('আগের প্রকাশিত বিজ্ঞাপনসমূহ', 'Previously Published Ads')}
          </h3>
          <div className="divide-y divide-slate-100">
            {promo.history.map((item) => (
              <div
                key={`${item.version}-${item.publishedAt}`}
                className="py-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-bold text-[#075E54]">
                    {item.badge} · <span className="font-normal text-[#54656F]">{time(item.publishedAt)}</span>
                  </p>
                  <p className="text-sm font-bold text-[#111B21]">{item.title || item.message}</p>
                  {item.title && item.message && (
                    <p className="text-xs text-[#54656F] line-clamp-2">{item.message}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => reuseHistory(item)}
                  className="min-h-[36px] px-3 rounded-xl bg-[#F6F8F7] hover:bg-[#E8F5E9] text-[#075E54] text-xs font-bold flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {tr('আবার নিন', 'Reuse')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
