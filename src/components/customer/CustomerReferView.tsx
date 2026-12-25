import React, { useMemo } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  FileText,
  Gift,
  MessageCircle,
  Send,
  Share2,
  ShieldCheck,
  Users,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import type { AppUser, ReferralRecord, ReferralSettings, ShopSettings } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import {
  buildMessengerShareLink,
  buildReferralShareMessage,
  buildReferralShareUrl,
  buildReferralWhatsAppLink,
  deriveFallbackReferralCode,
} from '../../utils/referral';

interface CustomerReferViewProps {
  profile: AppUser | null;
  settings: ShopSettings;
  referralSettings: ReferralSettings;
  referrals: ReferralRecord[];
  onBack?: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const CustomerReferView: React.FC<CustomerReferViewProps> = ({
  profile,
  settings,
  referralSettings,
  referrals,
  onBack,
  onToast,
}) => {
  const { tr, num, taka, time, isEn, shopNameText } = useLanguage();

  const code = (profile?.referralCode || deriveFallbackReferralCode(profile?.id)).toUpperCase();
  const shareUrl = useMemo(() => buildReferralShareUrl(code), [code]);
  const shareMsg = useMemo(
    () =>
      buildReferralShareMessage({
        code,
        shopName: shopNameText(settings.shopName),
        referrerPoints: referralSettings.referrerPoints,
        refereeBonusEnabled: referralSettings.refereeBonusEnabled,
        refereePoints: referralSettings.refereePoints,
        minOrderAmount: referralSettings.minOrderAmount,
        isEn,
      }),
    [
      code,
      settings.shopName,
      shopNameText,
      referralSettings.referrerPoints,
      referralSettings.refereeBonusEnabled,
      referralSettings.refereePoints,
      referralSettings.minOrderAmount,
      isEn,
    ]
  );

  const stats = useMemo(() => {
    const myReferrals = referrals.filter((r) => r.referrerId === profile?.id);
    const totalPoints = myReferrals.reduce((sum, r) => sum + (r.referrerPointsAwarded || 0), 0);
    const bonusAsReferee = referrals
      .filter((r) => r.refereeId === profile?.id && r.status === 'rewarded')
      .reduce((sum, r) => sum + (r.refereePointsAwarded || 0), 0);
    return {
      totalCount: myReferrals.length,
      pendingCount: myReferrals.filter((r) => r.status === 'pending').length,
      rewardedCount: myReferrals.filter((r) => r.status === 'rewarded').length,
      rejectedCount: myReferrals.filter((r) => r.status === 'rejected').length,
      totalPoints: totalPoints + bonusAsReferee,
      myReferrals,
    };
  }, [referrals, profile?.id]);

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onToast(
        tr(`${label} কপি হয়েছে!`, `${label} copied!`),
        'success'
      );
    } catch {
      onToast(
        tr('কপি করা যায়নি, অনুগ্রহ করে হাতে কপি করুন।', 'Could not copy automatically. Please copy manually.'),
        'error'
      );
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: tr('সবজিওয়ালা — রেফার ও আয়', 'Sobjiwala — Refer & Earn'),
          text: shareMsg,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported — fall back to copy
      }
    }
    await copyText(shareMsg, tr('রেফারেল মেসেজ ও লিংক', 'Referral message & link'));
  };

  const handleMessengerShare = async () => {
    try {
      await navigator.clipboard.writeText(shareMsg);
    } catch {
      // Ignore clipboard failure
    }
    onToast(
      tr(
        'মেসেজ কপি হয়েছে — Messenger-এ পেস্ট করে বন্ধুদের পাঠান!',
        'Message copied — paste it into Messenger to invite friends!'
      ),
      'info'
    );
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-28 lg:pb-10 animate-fade-in">
      {/* Page Title */}
      <div className="flex items-center gap-3">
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
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#111B21] flex items-center gap-2">
            <Gift className="w-6 h-6 text-[#075E54]" />
            {tr('রেফার করুন ও পয়েন্ট আয় করুন', 'Refer & Earn Points')}
          </h2>
          <p className="text-xs text-[#54656F]">
            {tr(
              'বন্ধুদের আমন্ত্রণ জানান এবং আপনার লয়্যালটি পয়েন্ট বাড়ান',
              'Invite friends and grow your loyalty points balance'
            )}
          </p>
        </div>
      </div>

      {/* Paused banner (if admin turned off awarding while keeping page visible) */}
      {!referralSettings.isEnabled && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-amber-900">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
          <p className="text-xs sm:text-sm font-medium leading-relaxed">
            {tr(
              'রেফারেল বোনাস প্রোগ্রামটি এখন সাময়িকভাবে বন্ধ আছে। তবে আপনি নিচে আপনার আগের রেফারেল ইতিহাস দেখতে পারবেন।',
              'The referral bonus program is temporarily paused. You can still view your previous referral history below.'
            )}
          </p>
        </div>
      )}

      {/* Hero Reward Summary Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#075E54] via-[#0d7367] to-[#128C7E] text-white p-5 sm:p-6 shadow-md space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#DCF8C6] uppercase tracking-wide">
              {tr('প্রতি সফল রেফারে পুরস্কার', 'Reward per successful referral')}
            </p>
            <p className="text-3xl sm:text-4xl font-extrabold tabular-nums">
              +{num(referralSettings.referrerPoints)}{' '}
              <span className="text-base font-bold text-[#DCF8C6]">{tr('পয়েন্ট', 'pts')}</span>
            </p>
            {referralSettings.refereeBonusEnabled && referralSettings.refereePoints > 0 && (
              <p className="text-xs sm:text-sm text-white/90">
                {tr(
                  `নতুন বন্ধুও পাবেন +${num(referralSettings.refereePoints)} বোনাস পয়েন্ট!`,
                  `Your friend also receives +${num(referralSettings.refereePoints)} bonus points!`
                )}
              </p>
            )}
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Coins className="w-6 h-6 text-yellow-300" />
          </div>
        </div>

        {/* Mini KPI strip */}
        <div className="grid grid-cols-3 gap-2.5 pt-2">
          <div className="rounded-2xl bg-white/12 border border-white/15 px-3 py-2.5 text-center">
            <p className="text-[11px] text-white/80">{tr('মোট অর্জিত', 'Points Earned')}</p>
            <p className="text-lg font-extrabold tabular-nums text-yellow-200">
              {num(stats.totalPoints)}
            </p>
          </div>
          <div className="rounded-2xl bg-white/12 border border-white/15 px-3 py-2.5 text-center">
            <p className="text-[11px] text-white/80">{tr('সফল রেফার', 'Rewarded')}</p>
            <p className="text-lg font-extrabold tabular-nums">{num(stats.rewardedCount)}</p>
          </div>
          <div className="rounded-2xl bg-white/12 border border-white/15 px-3 py-2.5 text-center">
            <p className="text-[11px] text-white/80">{tr('অপেক্ষমাণ', 'Pending')}</p>
            <p className="text-lg font-extrabold tabular-nums">{num(stats.pendingCount)}</p>
          </div>
        </div>
      </div>

      {/* Unique Referral Code & Share Actions */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#54656F]">
            {tr('আপনার ইউনিক রেফারেল কোড', 'Your Unique Referral Code')}
          </label>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-h-[50px] px-4 rounded-2xl bg-[#E8F5E9] border border-[#128C7E]/30 flex items-center justify-center sm:justify-start">
              <span className="text-xl font-extrabold tracking-widest text-[#075E54] tabular-nums select-all">
                {code || '—'}
              </span>
            </div>
            <button
              type="button"
              disabled={!code}
              onClick={() => void copyText(code, tr('রেফারেল কোড', 'Referral code'))}
              className="min-h-[50px] px-4 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <Copy className="w-4 h-4" />
              {tr('কপি', 'Copy')}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-[#54656F]">
            {tr('আপনার রেফারেল লিংক', 'Your Referral Link')}
          </label>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-h-[46px] px-3.5 rounded-2xl bg-[#F6F8F7] border border-slate-200 flex items-center overflow-hidden">
              <span className="text-xs sm:text-sm text-[#111B21] truncate select-all">
                {shareUrl}
              </span>
            </div>
            <button
              type="button"
              disabled={!code}
              onClick={() => void copyText(shareUrl, tr('রেফারেল লিংক', 'Referral link'))}
              className="min-h-[46px] px-4 rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-bold text-xs sm:text-sm flex items-center gap-1.5 shrink-0"
            >
              <Copy className="w-4 h-4" />
              {tr('লিংক কপি', 'Copy Link')}
            </button>
          </div>
        </div>

        {/* Share Buttons: WhatsApp, Messenger, Native Share */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <a
            href={buildReferralWhatsAppLink(shareMsg)}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[48px] px-4 rounded-2xl bg-[#25D366] hover:bg-[#1ebe5a] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            WhatsApp
          </a>
          <a
            href={buildMessengerShareLink(shareUrl)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void handleMessengerShare()}
            className="min-h-[48px] px-4 rounded-2xl bg-[#0084FF] hover:bg-[#0073e6] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Send className="w-4 h-4 shrink-0" />
            Messenger
          </a>
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="min-h-[48px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            {tr('আরও শেয়ার', 'More Share')}
          </button>
        </div>
      </div>

      {/* Dynamic Terms & Conditions */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
        <h3 className="text-base font-bold text-[#111B21] flex items-center gap-2">
          <FileText className="w-5 h-5 text-[#075E54]" />
          {tr('রেফারেল শর্তাবলী (Terms & Conditions)', 'Referral Terms & Conditions')}
        </h3>
        <div className="p-4 rounded-2xl bg-[#F6F8F7] border border-slate-200 space-y-2.5 text-xs sm:text-sm text-[#111B21] leading-relaxed">
          <p className="font-semibold text-[#075E54]">
            {tr(
              `নতুন কাস্টমার যদি আপনার রেফারেল লিংক বা কোড ব্যবহার করে রেজিস্ট্রেশন করেন এবং কমপক্ষে ${taka(referralSettings.minOrderAmount)} টাকার প্রথম বাজার/অর্ডার সফলভাবে ডেলিভারি (Delivered) হয়, তবেই আপনি ${num(referralSettings.referrerPoints)} রেফারেল পয়েন্ট পাবেন।`,
              `When a new customer registers using your referral link or code and completes their first delivered order worth at least ${taka(referralSettings.minOrderAmount)}, you will receive ${num(referralSettings.referrerPoints)} loyalty points.`
            )}
          </p>
          <ul className="space-y-1.5 text-xs text-[#54656F]">
            <li className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#128C7E] shrink-0 mt-0.5" />
              <span>
                {tr(
                  'শুধু লিংকে ক্লিক বা সাইনআপ করলেই কোনো পয়েন্ট যুক্ত হবে না; প্রথম অর্ডার Delivered স্ট্যাটাসে গেলে পয়েন্ট স্বয়ংক্রিয়ভাবে যুক্ত হবে।',
                  'Clicking a link or signing up alone does not grant points. Points are credited only after the first order is Delivered.'
                )}
              </span>
            </li>
            {referralSettings.refereeBonusEnabled && referralSettings.refereePoints > 0 && (
              <li className="flex items-start gap-2">
                <Gift className="w-4 h-4 text-[#128C7E] shrink-0 mt-0.5" />
                <span>
                  {tr(
                    `শর্ত পূরণ হলে নতুন কাস্টমারও পাবেন ${num(referralSettings.refereePoints)} স্বাগতম বোনাস পয়েন্ট।`,
                    `Once eligible, the invited friend also earns ${num(referralSettings.refereePoints)} welcome bonus points.`
                  )}
                </span>
              </li>
            )}
            <li className="flex items-start gap-2">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                {tr(
                  'অর্ডার বাতিল (Cancelled) বা প্রত্যাখ্যাত (Rejected) হলে কোনো রেফারেল পয়েন্ট পাওয়া যাবে না।',
                  'Cancelled or rejected orders do not qualify for referral points.'
                )}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {tr(
                  'একই ফোন নম্বর, একই ডিভাইস বা নিজেকে নিজে রেফার (Self-referral) করলে রেফারেল স্বয়ংক্রিয়ভাবে বাতিল হবে।',
                  'Same phone number, same device, or self-referrals are automatically rejected.'
                )}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Coins className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
              <span>
                {tr(
                  'অর্জিত রেফারেল পয়েন্ট সরাসরি আপনার লয়্যালটি পয়েন্ট ব্যালেন্সে যোগ হবে এবং চেকআউটে ছাড় হিসেবে ব্যবহার করা যাবে।',
                  'Earned referral points are added directly to your Loyalty Points balance and can be redeemed at checkout.'
                )}
              </span>
            </li>
          </ul>
        </div>
      </div>

      {/* Referral History */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#111B21] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#075E54]" />
            {tr('আপনার রেফারেল হিস্ট্রি', 'Your Referral History')} ({num(stats.myReferrals.length)})
          </h3>
        </div>

        {stats.myReferrals.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E8F5E9] text-[#075E54] flex items-center justify-center">
              <Gift className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-[#111B21]">
              {tr('এখনও কোনো রেফারেল নেই', 'No referrals yet')}
            </p>
            <p className="text-xs text-[#54656F] max-w-xs mx-auto">
              {tr(
                'উপরের হোয়াটসঅ্যাপ বা মেসেঞ্জার বাটনে ট্যাপ করে বন্ধুদের সাথে আপনার লিংক শেয়ার করুন!',
                'Tap WhatsApp or Messenger above to invite your friends and start earning points!'
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {stats.myReferrals.map((item) => {
              const badge =
                item.status === 'rewarded'
                  ? {
                      text: tr('পয়েন্ট যুক্ত (Rewarded)', 'Rewarded'),
                      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
                      Icon: CheckCircle2,
                    }
                  : item.status === 'rejected'
                  ? {
                      text: tr('বাতিল (Rejected)', 'Rejected'),
                      cls: 'bg-rose-50 text-rose-800 border-rose-200',
                      Icon: XCircle,
                    }
                  : {
                      text: tr('অপেক্ষমাণ (Pending)', 'Pending'),
                      cls: 'bg-amber-50 text-amber-800 border-amber-200',
                      Icon: Clock,
                    };
              const BadgeIcon = badge.Icon;
              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-2xl bg-[#F6F8F7] border border-slate-200 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111B21] truncate">
                        {item.refereeName || tr('নতুন কাস্টমার', 'New Customer')}
                      </p>
                      <p className="text-[11px] text-[#54656F]">{time(item.createdAt)}</p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[11px] font-bold shrink-0 ${badge.cls}`}
                    >
                      <BadgeIcon className="w-3.5 h-3.5" />
                      {badge.text}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#54656F]">
                      {item.qualifyingOrderNumber
                        ? tr(
                            `অর্ডার ${item.qualifyingOrderNumber} · ${taka(item.orderAmount)}`,
                            `Order ${item.qualifyingOrderNumber} · ${taka(item.orderAmount)}`
                          )
                        : tr('প্রথম ডেলিভারি অর্ডারের অপেক্ষায়', 'Waiting for first delivered order')}
                    </span>
                    {item.status === 'rewarded' && item.referrerPointsAwarded > 0 && (
                      <span className="font-extrabold text-emerald-700 tabular-nums">
                        +{num(item.referrerPointsAwarded)} {tr('পয়েন্ট', 'pts')}
                      </span>
                    )}
                  </div>

                  {item.status === 'rejected' && item.rejectionReason && (
                    <p className="text-[11px] text-rose-700 bg-rose-50/80 border border-rose-200 rounded-xl px-2.5 py-1.5 leading-snug">
                      {item.rejectionReason}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
