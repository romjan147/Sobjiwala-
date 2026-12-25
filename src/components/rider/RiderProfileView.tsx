import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ChevronRight,
  FileText,
  LogOut,
  Phone,
  Shield,
  Truck,
  Undo2,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { PolicyKey, ShopSettings } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { formatDisplayEmail } from '../../lib/supabase';
import { ProfileAvatarPicker } from '../ProfileAvatarPicker';
import { PWAInstallButton } from '../PWAInstallButton';
import { PoliciesModal } from '../customer/PoliciesModal';

type RiderProfileSubView = 'menu' | 'info' | 'policies';

interface RiderProfileViewProps {
  settings: ShopSettings;
  onBack: () => void;
  onCallShop: () => void;
  onRequestLogout: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const RIDER_TERMS_BN = `১. নির্ধারিত সময়ে ডেলিভারি: অর্ডার গ্রহণ করার পর যত দ্রুত সম্ভব নিরাপদে কাস্টমারের ঠিকানায় পণ্য পৌঁছে দিতে হবে।
২. পণ্যের যত্ন ও মান: সবজি ও বাজারজাত পণ্য পরিষ্কার ও অক্ষত অবস্থায় হস্তান্তর করতে হবে।
৩. ক্যাশ হিসাব ও জমা: কাস্টমারের কাছ থেকে সংগৃহীত ক্যাশ (COD) সঠিকভাবে অ্যাপে হিসাব রেখে দিনের শেষে দোকানদার/অ্যাডমিনের কাছে জমা দিতে হবে।
৪. ভদ্র আচরণ ও যোগাযোগ: কাস্টমার বা দোকানের সাথে সর্বদা ভদ্র ও পেশাদার আচরণ বজায় রাখতে হবে। ডেলিভারিতে দেরি হলে আগে থেকে কল করে জানিয়ে দিতে হবে।
৫. স্ট্যাটাস আপডেট: পণ্য হাতে নেওয়ার পর “পথে আছি” এবং হস্তান্তর শেষ হলে সাথে সাথে “ডেলিভারি সম্পন্ন” হিসেবে আপডেট করতে হবে।
৬. নিরাপত্তা ও গোপনীয়তা: কাস্টমারের নাম, ফোন নম্বর ও ঠিকানা কোনোভাবেই অন্য কারো সাথে শেয়ার বা অপব্যবহার করা যাবে না।`;

const RIDER_TERMS_EN = `1. Timely Delivery: Deliver assigned orders safely and promptly to the customer's address.
2. Product Care: Keep all vegetables and groceries clean and undamaged during transit.
3. Cash Handover: Accurately track Cash on Delivery (COD) collections and hand them over to the shop admin at the end of each shift.
4. Professional Conduct: Always communicate politely with customers and inform them in advance if there is any delay.
5. Accurate Status Updates: Update orders to "On the way" upon dispatch and "Delivered" immediately after handover.
6. Customer Privacy: Never share or misuse customer names, phone numbers, or delivery addresses.`;

export const RiderProfileView: React.FC<RiderProfileViewProps> = ({
  settings,
  onBack,
  onCallShop,
  onRequestLogout,
  onToast,
}) => {
  const { firebaseUser, profile } = useAuth();
  const { tr } = useLanguage();
  const [section, setSection] = useState<RiderProfileSubView>('menu');
  const [policyModalKey, setPolicyModalKey] = useState<PolicyKey | null>(null);
  const [showRiderTerms, setShowRiderTerms] = useState(false);

  useBodyScrollLock(showRiderTerms);

  const handleBack = () => {
    if (section !== 'menu') {
      setSection('menu');
      return;
    }
    onBack();
  };

  const titleText =
    section === 'info'
      ? tr('আমার তথ্য', 'My Details')
      : section === 'policies'
        ? tr('শর্তাবলী ও নীতিমালা', 'Terms & Policies')
        : tr('রাইডার প্রোফাইল', 'Rider Profile');

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Section Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleBack}
          aria-label={tr('পিছনে যান', 'Back')}
          className="min-w-[42px] min-h-[42px] rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#111B21] flex items-center justify-center shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-[#111B21] truncate">{titleText}</h1>
          <p className="text-xs text-[#54656F] truncate">
            {profile?.name || tr('ডেলিভারি রাইডার', 'Delivery Rider')}
          </p>
        </div>
      </div>

      {/* ===== MAIN PROFILE MENU ===== */}
      {section === 'menu' && (
        <div className="space-y-4">
          {/* Avatar Upload & Identity Card */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5">
            <ProfileAvatarPicker fallbackIcon="rider" size="lg" onToast={onToast} />
          </div>

          {/* Clickable Menu Rows */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => setSection('info')}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#E8F5E9] text-[#075E54] flex items-center justify-center shrink-0">
                  <UserIcon className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-[#111B21]">
                    {tr('আমার তথ্য', 'My Details')}
                  </span>
                  <span className="block text-xs text-[#54656F] truncate">
                    {tr('নাম, ফোন ও অ্যাকাউন্ট তথ্য', 'Name, phone & account info')}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#54656F] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => setSection('policies')}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-[#111B21]">
                    {tr('শর্তাবলী ও নীতিমালা', 'Terms & Policies')}
                  </span>
                  <span className="block text-xs text-[#54656F] truncate">
                    {tr('রাইডার শর্তাবলী ও অ্যাপের পলিসি', 'Rider terms & app policies')}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#54656F] shrink-0" />
            </button>

            <button
              type="button"
              onClick={onCallShop}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-[#111B21]">
                    {tr('দোকানে যোগাযোগ করুন', 'Contact Shop')}
                  </span>
                  <span className="block text-xs text-[#54656F] truncate tabular-nums">
                    {settings.phone || tr('কল বা হোয়াটসঅ্যাপ', 'Call or WhatsApp')}
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#54656F] shrink-0" />
            </button>
          </div>

          {/* Install card — automatically returns null when installed */}
          <PWAInstallButton portal="rider" variant="card" onToast={onToast} />

          {/* Logout */}
          <button
            type="button"
            onClick={onRequestLogout}
            className="w-full min-h-[48px] rounded-2xl bg-white hover:bg-red-50 border border-red-200 text-red-700 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            {tr('লগআউট করুন', 'Log Out')}
          </button>
        </div>
      )}

      {/* ===== RIDER INFO SUB-PAGE ===== */}
      {section === 'info' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
          <div className="pb-4 border-b border-slate-100">
            <ProfileAvatarPicker fallbackIcon="rider" size="md" onToast={onToast} />
          </div>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <span className="text-[#54656F]">{tr('নাম', 'Name')}</span>
              <span className="font-bold text-[#111B21] text-right">
                {profile?.name || tr('ডেলিভারি রাইডার', 'Delivery Rider')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <span className="text-[#54656F]">{tr('ফোন নম্বর', 'Phone')}</span>
              <span className="font-bold text-[#111B21] tabular-nums text-right">
                {profile?.phone || tr('উল্লেখ নেই', 'Not provided')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <span className="text-[#54656F]">{tr('ইমেইল', 'Email')}</span>
              <span className="font-semibold text-[#111B21] text-right break-all">
                {formatDisplayEmail(profile?.email || firebaseUser?.email || '') || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#54656F]">{tr('পদবি', 'Role')}</span>
              <span className="font-bold text-[#075E54]">
                {tr('ডেলিভারি রাইডার', 'Delivery Rider')}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ===== TERMS & POLICIES SUB-PAGE ===== */}
      {section === 'policies' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
          <button
            type="button"
            onClick={() => setShowRiderTerms(true)}
            className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Truck className="w-4 h-4 text-[#075E54] shrink-0" />
              <span className="text-sm font-bold text-[#111B21]">
                {tr('রাইডার শর্তাবলী ও নিয়মাবলী', 'Rider Terms & Guidelines')}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-[#54656F] shrink-0" />
          </button>

          {(
            [
              {
                key: 'terms' as PolicyKey,
                bn: 'অ্যাপের শর্তাবলী (Terms & Conditions)',
                en: 'App Terms & Conditions',
                icon: FileText,
              },
              {
                key: 'privacy' as PolicyKey,
                bn: 'প্রাইভেসি পলিসি (Privacy Policy)',
                en: 'Privacy Policy',
                icon: Shield,
              },
              {
                key: 'refund' as PolicyKey,
                bn: 'রিটার্ন ও রিফান্ড পলিসি',
                en: 'Return & Refund Policy',
                icon: Undo2,
              },
              {
                key: 'delivery' as PolicyKey,
                bn: 'ডেলিভারি পলিসি',
                en: 'Delivery Policy',
                icon: Truck,
              },
            ] as const
          ).map(({ key, bn, en, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setPolicyModalKey(key)}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 text-[#54656F] shrink-0" />
                <span className="text-sm font-semibold text-[#111B21]">{tr(bn, en)}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#54656F] shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* Rider Terms & Guidelines Modal */}
      {showRiderTerms &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain animate-fade-in"
            onClick={() => setShowRiderTerms(false)}
          >
            <div
              className="w-full sm:max-w-lg max-h-[86vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 bg-[#F6F8F7]">
                <h3 className="text-lg font-bold text-[#111B21] flex items-center gap-2">
                  <Truck className="w-5 h-5 text-[#075E54] shrink-0" />
                  {tr('রাইডার শর্তাবলী ও নিয়মাবলী', 'Rider Terms & Guidelines')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowRiderTerms(false)}
                  aria-label={tr('বন্ধ করুন', 'Close')}
                  className="min-w-[38px] min-h-[38px] rounded-xl bg-white border border-slate-200 text-[#111B21] flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto flex-1">
                <div className="p-4 rounded-2xl bg-[#F6F8F7] border border-slate-200 text-sm text-[#111B21] leading-relaxed whitespace-pre-line">
                  {tr(RIDER_TERMS_BN, RIDER_TERMS_EN)}
                </div>
              </div>
              <div className="p-4 border-t border-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowRiderTerms(false)}
                  className="w-full min-h-[46px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm"
                >
                  {tr('বুঝেছি, বন্ধ করুন', 'Got it, Close')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* App Policies Modal (Live from Admin settings) */}
      {policyModalKey && (
        <PoliciesModal
          policies={settings.policies}
          initialKey={policyModalKey}
          onClose={() => setPolicyModalKey(null)}
        />
      )}
    </div>
  );
};
