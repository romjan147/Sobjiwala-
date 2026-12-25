import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Phone,
  MessageCircle,
  LogOut,
  MapPin,
  Plus,
  Trash2,
  Save,
  Star,
  MessageSquareWarning,
  Store,
  ArrowLeft,
  QrCode,
  Bell,
  BellOff,
  Edit3,
  FileText,
  ChevronRight,
  Percent,
  Gift,
  User as UserIcon,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  COMPLAINT_SUBJECTS,
  type FeedbackItem,
  type FeedbackType,
  type PolicyKey,
  type SavedAddress,
  type ShopSettings,
} from '../../types';
import { buildWhatsAppLink } from '../../utils/bengali';
import { buildAreasPayload, supabase } from '../../lib/supabase';
import { DEFAULT_LAT, DEFAULT_LNG, LocationMap } from '../LocationMap';
import { LogoutConfirmModal } from '../LogoutConfirmModal';
import { CallOptionsModal, type CallTarget } from '../CallOptionsModal';
import { ProfileAvatarPicker } from '../ProfileAvatarPicker';
import { PWAInstallButton } from '../PWAInstallButton';
import { CustomerShareQRModal } from '../AppShareQRHub';
import { PoliciesModal } from './PoliciesModal';
import { restoreScrollPosition, scrollToTopInstant } from '../../utils/scroll';
import {
  MAX_SAVED_ADDRESSES,
  findDuplicateAddress,
  isCustomerNotifEnabled,
  matchAreaByAddress,
  setCustomerNotifEnabled,
} from '../../utils/pricing';

export type ProfileSection = 'menu' | 'info' | 'addresses' | 'feedback' | 'app' | 'policies';

interface CustomerProfileViewProps {
  addresses: SavedAddress[];
  settings: ShopSettings;
  feedbackList: FeedbackItem[];
  activeSection?: ProfileSection;
  onSectionChange?: (section: ProfileSection) => void;
  onAddressesChange?: React.Dispatch<React.SetStateAction<SavedAddress[]>>;
  onSettingsChange?: (next: ShopSettings) => void;
  showReferralCard?: boolean;
  onOpenRefer?: () => void;
  onOpenFeedback: (type: FeedbackType) => void;
  onBack?: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const CustomerProfileView: React.FC<CustomerProfileViewProps> = ({
  addresses,
  settings,
  feedbackList,
  activeSection: controlledSection,
  onSectionChange,
  onAddressesChange,
  onSettingsChange,
  showReferralCard,
  onOpenRefer,
  onOpenFeedback,
  onBack,
  onToast,
}) => {
  const { firebaseUser, profile, logout, updateOwnProfile } = useAuth();
  const { tr, num, isEn, time, addrLabelText } = useLanguage();
  const [internalSection, setInternalSection] = useState<ProfileSection>('menu');
  const activeSection = controlledSection ?? internalSection;
  const setSection = (next: ProfileSection) => {
    if (onSectionChange) onSectionChange(next);
    else setInternalSection(next);
  };
  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showShareQR, setShowShareQR] = useState(false);
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const [orderNotifEnabled, setOrderNotifEnabled] = useState<boolean>(() => isCustomerNotifEnabled());

  const [addingAddr, setAddingAddr] = useState(false);
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [addrLabel, setAddrLabel] = useState('বাসা');
  const [addrText, setAddrText] = useState('');
  const [lat, setLat] = useState(DEFAULT_LAT);
  const [lng, setLng] = useState(DEFAULT_LNG);
  const [savingAddr, setSavingAddr] = useState(false);
  const [savingArea, setSavingArea] = useState(false);
  const [policyModalKey, setPolicyModalKey] = useState<PolicyKey | null>(null);

  const menuScrollRef = useRef(0);
  const prevSectionRef = useRef<ProfileSection>(activeSection);

  const openSection = (next: ProfileSection) => {
    if (activeSection === 'menu') {
      menuScrollRef.current = window.scrollY;
    }
    setSection(next);
  };

  useLayoutEffect(() => {
    if (controlledSection !== undefined) return;
    const prev = prevSectionRef.current;
    prevSectionRef.current = activeSection;
    if (prev === activeSection) return;
    if (activeSection === 'menu') {
      return restoreScrollPosition(menuScrollRef.current);
    }
    scrollToTopInstant();
    const raf = window.requestAnimationFrame(scrollToTopInstant);
    return () => window.cancelAnimationFrame(raf);
  }, [activeSection, controlledSection]);

  const handleToggleOrderNotif = async () => {
    const next = !orderNotifEnabled;
    setOrderNotifEnabled(next);
    setCustomerNotifEnabled(next);
    if (next && typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'default') {
          await Notification.requestPermission();
        }
      } catch {
        // ignore permission prompt error
      }
      onToast(
        tr('অর্ডার নোটিফিকেশন চালু হয়েছে।', 'Order notifications turned ON.'),
        'success'
      );
    } else {
      onToast(
        next
          ? tr('অর্ডার নোটিফিকেশন চালু হয়েছে।', 'Order notifications turned ON.')
          : tr('অর্ডার নোটিফিকেশন বন্ধ করা হয়েছে।', 'Order notifications turned OFF.'),
        'info'
      );
    }
  };

  const areasList = settings.areasConfig?.areas || [];
  const currentAreaId = (firebaseUser?.id && settings.areasConfig?.userAreaMap?.[firebaseUser.id]) || '';
  const currentArea = areasList.find((a) => a.id === currentAreaId) || null;

  const saveCustomerArea = async (areaId: string, silent = false) => {
    if (!firebaseUser || areasList.length === 0) return;
    setSavingArea(true);
    try {
      const nextMap = { ...(settings.areasConfig?.userAreaMap || {}) };
      if (areaId) nextMap[firebaseUser.id] = areaId;
      else delete nextMap[firebaseUser.id];
      const nextConfig = {
        areas: areasList,
        userAreaMap: nextMap,
        allowUnassignedDiscount: Boolean(settings.areasConfig?.allowUnassignedDiscount),
      };
      const { error } = await supabase
        .from('settings')
        .upsert(buildAreasPayload(nextConfig));
      if (error) throw error;
      onSettingsChange?.({ ...settings, areasConfig: nextConfig });
      if (!silent) {
        onToast(tr('আপনার এলাকা আপডেট হয়েছে।', 'Your area has been updated.'), 'success');
      }
    } catch (err) {
      if (!silent) {
        onToast((err as Error)?.message || tr('এলাকা আপডেট করা যায়নি।', 'Could not update area.'), 'error');
      }
    } finally {
      setSavingArea(false);
    }
  };

  const resetAddrForm = () => {
    setEditingAddrId(null);
    setAddrLabel('বাসা');
    setAddrText('');
    setLat(DEFAULT_LAT);
    setLng(DEFAULT_LNG);
    setAddingAddr(false);
  };

  const openEditAddress = (addr: SavedAddress) => {
    setEditingAddrId(addr.id);
    setAddrLabel(addr.label || 'বাসা');
    setAddrText(addr.addressText || '');
    setLat(addr.lat || DEFAULT_LAT);
    setLng(addr.lng || DEFAULT_LNG);
    setAddingAddr(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateOwnProfile(name, phone);
      onToast(tr('প্রোফাইল আপডেট হয়েছে।', 'Profile updated.'), 'success');
    } catch (err) {
      onToast((err as Error)?.message || tr('আপডেট করা যায়নি', 'Could not update'), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveAddress = async () => {
    if (!firebaseUser || savingAddr) return;
    const cleanText = addrText.trim().replace(/\s+/g, ' ').slice(0, 400);
    if (cleanText.length < 5) {
      onToast(tr('সম্পূর্ণ ঠিকানা লিখুন।', 'Please enter your full address.'), 'error');
      return;
    }

    const dup = findDuplicateAddress(addresses, cleanText, editingAddrId || undefined);
    if (dup) {
      onToast('এই ঠিকানাটি ইতিমধ্যেই সেভ করা আছে', 'info');
      resetAddrForm();
      return;
    }

    if (!editingAddrId && addresses.length >= MAX_SAVED_ADDRESSES) {
      onToast(
        tr(
          `সর্বোচ্চ ${num(MAX_SAVED_ADDRESSES)}টি ঠিকানা সেভ করা যায়। নতুনটি যোগ করতে পুরোনো একটি এডিট বা মুছে দিন।`,
          `You can save up to ${num(MAX_SAVED_ADDRESSES)} addresses. Edit or delete an old one first.`
        ),
        'error'
      );
      return;
    }

    setSavingAddr(true);
    try {
      const cleanLabel = addrLabel.trim().slice(0, 40) || 'বাসা';
      if (editingAddrId) {
        const nowIso = new Date().toISOString();
        const { error } = await supabase
          .from('addresses')
          .update({
            label: cleanLabel,
            address_text: cleanText,
            lat,
            lng,
            updated_at: nowIso,
          })
          .eq('id', editingAddrId)
          .eq('user_id', firebaseUser.id);
        if (error) throw error;
        onAddressesChange?.((prev) =>
          prev.map((a) =>
            a.id === editingAddrId
              ? { ...a, label: cleanLabel, addressText: cleanText, lat, lng, updatedAt: nowIso }
              : a
          )
        );
        onToast(tr('ঠিকানা আপডেট হয়েছে।', 'Address updated.'), 'success');
      } else {
        const newId = `addr_${Date.now()}`;
        const isDefault = addresses.length === 0;
        const { error } = await supabase.from('addresses').insert({
          id: newId,
          user_id: firebaseUser.id,
          label: cleanLabel,
          address_text: cleanText,
          lat,
          lng,
          is_default: isDefault,
        });
        if (error) throw error;
        const newAddr: SavedAddress = {
          id: newId,
          userId: firebaseUser.id,
          label: cleanLabel,
          addressText: cleanText,
          lat,
          lng,
          isDefault,
        };
        onAddressesChange?.((prev) => [newAddr, ...prev.filter((a) => a.id !== newId)]);
        onToast(tr('নতুন ঠিকানা সেভ হয়েছে।', 'New address saved.'), 'success');
      }

      // Auto-group customer by area name if address matches
      if (areasList.length > 0) {
        const matched = matchAreaByAddress(cleanText, areasList);
        if (matched && matched.id !== currentAreaId) {
          void saveCustomerArea(matched.id, true);
        }
      }
      resetAddrForm();
    } catch (error) {
      const msg = String((error as Error)?.message || '');
      if (msg.toLowerCase().includes('duplicate') || msg.toLowerCase().includes('unique')) {
        onToast('এই ঠিকানাটি ইতিমধ্যেই সেভ করা আছে', 'info');
      } else {
        onToast(msg || tr('ঠিকানা সেভ করা যায়নি।', 'Could not save address.'), 'error');
      }
    } finally {
      setSavingAddr(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    const removedItem = addresses.find((a) => a.id === id);
    const removedIndex = addresses.findIndex((a) => a.id === id);
    onAddressesChange?.((prev) => prev.filter((a) => a.id !== id));
    if (editingAddrId === id) resetAddrForm();
    try {
      const query = supabase.from('addresses').delete().eq('id', id);
      const { error } = firebaseUser?.id ? await query.eq('user_id', firebaseUser.id) : await query;
      if (error) throw error;
      onToast(tr('ঠিকানা মুছে ফেলা হয়েছে।', 'Address removed.'), 'info');
    } catch (error) {
      if (removedItem) {
        onAddressesChange?.((prev) => {
          if (prev.some((a) => a.id === removedItem.id)) return prev;
          const next = [...prev];
          next.splice(Math.max(0, Math.min(removedIndex, next.length)), 0, removedItem);
          return next;
        });
      }
      onToast((error as Error)?.message || tr('ঠিকানা মুছে ফেলা যায়নি।', 'Could not delete address.'), 'error');
    }
  };

  const sectionTitleMap: Record<ProfileSection, string> = {
    menu: tr('প্রোফাইল', 'Profile'),
    info: tr('আমার তথ্য', 'My Info'),
    addresses: tr('সেভ করা ঠিকানা', 'Saved Addresses'),
    feedback: tr('রিভিউ ও অভিযোগ', 'Reviews & Complaints'),
    app: tr('অ্যাপ ইনস্টল ও শেয়ার', 'Install & Share App'),
    policies: tr('শর্তাবলী ও নীতিমালা', 'Terms & Policies'),
  };

  const handleHeaderBack = () => {
    if (activeSection !== 'menu') {
      if (activeSection === 'addresses') resetAddrForm();
      if (onBack) onBack();
      else setSection('menu');
    } else if (onBack) {
      onBack();
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-28 lg:pb-10 animate-fade-in">
      {/* Compact Header */}
      <div className="flex items-center gap-3">
        {(onBack || activeSection !== 'menu') && (
          <button
            type="button"
            onClick={handleHeaderBack}
            aria-label={tr('পিছনে যান', 'Go back')}
            className="min-w-[42px] min-h-[42px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] hover:bg-slate-50 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <h2 className="text-xl font-bold text-[#111B21] truncate">
          {sectionTitleMap[activeSection]}
        </h2>
      </div>

      {/* ===== MAIN CLEAN MENU ===== */}
      {activeSection === 'menu' && (
        <div className="space-y-4">
          {/* Compact User Summary Card (tappable to open My Info) */}
          <button
            type="button"
            onClick={() => openSection('info')}
            className="w-full text-left bg-white rounded-3xl border border-slate-200 hover:border-[#128C7E]/50 p-4 flex items-center justify-between gap-3 shadow-xs transition-all active:scale-[0.99]"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 rounded-2xl overflow-hidden bg-[#E8F5E9] text-[#075E54] border border-[#075E54]/15 flex items-center justify-center shrink-0">
                {profile?.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.name || tr('প্রোফাইল', 'Profile')}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <UserIcon className="w-7 h-7" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-base font-bold text-[#111B21] truncate">
                  {profile?.name || tr('কাস্টমার', 'Customer')}
                </p>
                <p className="text-xs text-[#54656F] tabular-nums truncate mt-0.5">
                  {profile?.phone || tr('মোবাইল নম্বর যোগ করুন', 'Add mobile number')}
                </p>
                {currentArea && (
                  <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-lg bg-[#E8F5E9] text-[#075E54] text-[10px] font-bold">
                    <MapPin className="w-3 h-3" />
                    {currentArea.name}
                    {currentArea.discountEnabled ? ` · ${tr('ছাড় চালু', 'Offers ON')}` : ''}
                  </span>
                )}
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[#54656F] shrink-0" />
          </button>

          {/* Grouped Clickable Menu List */}
          <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden divide-y divide-slate-100 shadow-xs">
            {/* My Info */}
            <button
              type="button"
              onClick={() => openSection('info')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-emerald-50 text-[#075E54] flex items-center justify-center shrink-0">
                  <UserIcon className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#111B21]">{tr('আমার তথ্য', 'My Info')}</p>
                  <p className="text-[11px] text-[#54656F] truncate">
                    {tr('নাম, ছবি, মোবাইল ও এলাকা', 'Name, photo, phone & area')}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Saved Addresses */}
            <button
              type="button"
              onClick={() => openSection('addresses')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#111B21]">
                    {tr('সেভ করা ঠিকানা', 'Saved Addresses')}
                  </p>
                  <p className="text-[11px] text-[#54656F] truncate">
                    {addresses.length > 0
                      ? addrLabelText(addresses[0].label) + ' — ' + addresses[0].addressText
                      : tr('ডেলিভারি ঠিকানা যোগ বা পরিবর্তন করুন', 'Add or manage delivery addresses')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#E8F5E9] text-[#075E54] tabular-nums">
                  {num(addresses.length)}/{num(MAX_SAVED_ADDRESSES)}
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </button>

            {/* Refer & Earn */}
            {showReferralCard && onOpenRefer && (
              <button
                type="button"
                onClick={onOpenRefer}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-amber-50/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#075E54] to-[#128C7E] text-[#DCF8C6] flex items-center justify-center shrink-0">
                    <Gift className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111B21]">
                      {tr('রেফার ও আয়', 'Refer & Earn')}
                    </p>
                    <p className="text-[11px] text-[#54656F] truncate">
                      {tr('বন্ধুদের আমন্ত্রণ জানিয়ে পয়েন্ট জিতুন', 'Invite friends and earn bonus points')}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#075E54] shrink-0" />
              </button>
            )}

            {/* Reviews & Complaints */}
            <button
              type="button"
              onClick={() => openSection('feedback')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <Star className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#111B21]">
                    {tr('রিভিউ ও অভিযোগ', 'Reviews & Complaints')}
                  </p>
                  <p className="text-[11px] text-[#54656F] truncate">
                    {tr('মতামত জানান ও পূর্বের তালিকা দেখুন', 'Send feedback & view your history')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {feedbackList.length > 0 && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-[#54656F] tabular-nums">
                    {num(feedbackList.length)}
                  </span>
                )}
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </button>

            {/* Order Notifications (Inline toggle) */}
            <div className="w-full px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  orderNotifEnabled ? 'bg-[#E8F5E9] text-[#075E54]' : 'bg-slate-100 text-slate-500'
                }`}>
                  {orderNotifEnabled ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#111B21]">
                    {tr('অর্ডার নোটিফিকেশন', 'Order Notifications')}
                  </p>
                  <p className="text-[11px] text-[#54656F] truncate">
                    {orderNotifEnabled
                      ? tr('চালু আছে — আপডেট পাবেন', 'ON — instant order alerts')
                      : tr('বন্ধ আছে', 'OFF — alerts paused')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleOrderNotif}
                className={`min-h-[34px] px-3 rounded-xl text-[11px] font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                  orderNotifEnabled
                    ? 'bg-[#075E54] text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {orderNotifEnabled ? tr('চালু', 'ON') : tr('বন্ধ', 'OFF')}
              </button>
            </div>

            {/* App Install & Share */}
            <button
              type="button"
              onClick={() => openSection('app')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#111B21]">
                    {tr('অ্যাপ ইনস্টল ও শেয়ার', 'Install & Share App')}
                  </p>
                  <p className="text-[11px] text-[#54656F] truncate">
                    {tr('ফোনে ইনস্টল ও QR কোড শেয়ার', 'Install on phone & share QR code')}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Terms & Policies */}
            <button
              type="button"
              onClick={() => openSection('policies')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#111B21]">
                    {tr('শর্তাবলী ও নীতিমালা', 'Terms & Policies')}
                  </p>
                  <p className="text-[11px] text-[#54656F] truncate">
                    {tr('শর্তাবলী, প্রাইভেসি, রিফান্ড ও ডেলিভারি', 'Terms, privacy, refund & delivery')}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          </div>

          {/* Compact Support Buttons */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() =>
                setCallTarget({
                  name: settings.shopName,
                  roleLabel: tr('দোকান', 'Shop'),
                  phone: settings.phone,
                  whatsapp: settings.whatsapp,
                  message: tr('আসসালামু আলাইকুম, সবজি সম্পর্কে জানতে চাই।', 'Hello, I would like to ask about your products.'),
                })
              }
              className="min-h-[48px] px-3 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-[#111B21] text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Phone className="w-4 h-4 text-[#075E54] shrink-0" />
              {tr('দোকানে কল', 'Call Shop')}
            </button>
            <a
              href={buildWhatsAppLink(
                settings.whatsapp,
                tr('আসসালামু আলাইকুম, সবজি সম্পর্কে জানতে চাই।', 'Hello, I would like to ask about your products.')
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-3 rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] text-sm font-semibold flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              {tr('হোয়াটসঅ্যাপ', 'WhatsApp')}
            </a>
          </div>

          {/* Logout */}
          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            className="w-full min-h-[48px] rounded-2xl bg-red-50 hover:bg-red-100 text-red-700 text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            {tr('লগআউট করুন', 'Sign Out')}
          </button>
        </div>
      )}

      {/* ===== MY INFO SUB-PAGE ===== */}
      {activeSection === 'info' && (
        <div className="space-y-4">
          <form onSubmit={handleSaveProfile} className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <ProfileAvatarPicker fallbackIcon="user" size="lg" onToast={onToast} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#111B21]">{tr('আপনার নাম', 'Your Name')}</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#111B21]">{tr('মোবাইল নম্বর', 'Mobile Number')}</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017xxxxxxxx"
                  className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full sm:w-auto min-h-[48px] px-6 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {savingProfile ? tr('সেভ হচ্ছে...', 'Saving...') : tr('তথ্য সেভ করুন', 'Save Profile')}
            </button>
          </form>

          {areasList.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#111B21] flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-[#075E54]" />
                  {tr('আপনার এলাকা / মহল্লা', 'Your Area / Zone')}
                </h3>
                {currentArea && (
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-xl flex items-center gap-1 ${
                      currentArea.discountEnabled
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Percent className="w-3 h-3" />
                    {currentArea.discountEnabled
                      ? tr('ছাড় চালু', 'Offers ON')
                      : tr('সাধারণ দাম', 'Regular')}
                  </span>
                )}
              </div>
              <select
                disabled={savingArea}
                value={currentAreaId}
                onChange={(e) => void saveCustomerArea(e.target.value)}
                className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 bg-[#F6F8F7] text-sm font-semibold text-[#111B21]"
              >
                <option value="">{tr('— আপনার এলাকা নির্বাচন করুন —', '— Select your area —')}</option>
                {areasList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* ===== SAVED ADDRESSES SUB-PAGE ===== */}
      {activeSection === 'addresses' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#111B21] flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[#075E54]" />
                {tr('ঠিকানা তালিকা', 'Saved Addresses')} ({num(addresses.length)}/{num(MAX_SAVED_ADDRESSES)})
              </h3>
              <p className="text-[11px] text-[#54656F] mt-0.5">
                {tr(
                  `সর্বোচ্চ ${num(MAX_SAVED_ADDRESSES)}টি ঠিকানা সেভ করা যায়। একই ঠিকানা দুইবার সেভ হবে না।`,
                  `Up to ${num(MAX_SAVED_ADDRESSES)} addresses. Duplicates are automatically blocked.`
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (addingAddr) {
                  resetAddrForm();
                } else if (addresses.length >= MAX_SAVED_ADDRESSES) {
                  onToast(
                    tr(
                      `সর্বোচ্চ ${num(MAX_SAVED_ADDRESSES)}টি ঠিকানা সেভ করা যায়। নতুনটি যোগ করতে পুরোনো একটি এডিট বা মুছে দিন।`,
                      `Maximum ${num(MAX_SAVED_ADDRESSES)} addresses allowed. Edit or delete one first.`
                    ),
                    'error'
                  );
                } else {
                  setEditingAddrId(null);
                  setAddrLabel('বাসা');
                  setAddrText('');
                  setAddingAddr(true);
                }
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#E8F5E9] text-[#075E54] text-sm font-semibold flex items-center gap-1 shrink-0"
            >
              <Plus className="w-4 h-4" />
              {addingAddr ? tr('বাতিল', 'Cancel') : tr('নতুন যোগ করুন', 'Add New')}
            </button>
          </div>

          {addingAddr && (
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <LocationMap
                lat={lat}
                lng={lng}
                heightClass="h-52"
                onLocationChange={(newLat, newLng, suggested) => {
                  setLat(newLat);
                  setLng(newLng);
                  if (suggested && !addrText.trim() && !editingAddrId) setAddrText(suggested);
                }}
              />
              <div className="flex items-center gap-2">
                {['বাসা', 'অফিস', 'অন্যান্য'].map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setAddrLabel(lbl)}
                    className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold border ${
                      addrLabel === lbl
                        ? 'bg-[#075E54] text-white border-[#075E54]'
                        : 'bg-white text-[#54656F] border-slate-200'
                    }`}
                  >
                    {addrLabelText(lbl)}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={addrText}
                onChange={(e) => setAddrText(e.target.value)}
                placeholder={tr('এলাকা, বাসা/ফ্ল্যাট নম্বর, ল্যান্ডমার্ক...', 'Area, house/flat number, landmark...')}
                className="w-full p-3.5 rounded-2xl border border-slate-300 text-base"
              />
              <button
                type="button"
                disabled={savingAddr}
                onClick={handleSaveAddress}
                className="w-full min-h-[48px] rounded-2xl bg-[#128C7E] text-white font-bold disabled:opacity-60"
              >
                {savingAddr
                  ? tr('সেভ হচ্ছে...', 'Saving...')
                  : editingAddrId
                  ? tr('পরিবর্তন সেভ করুন', 'Update Address')
                  : tr('ঠিকানা সেভ করুন', 'Save Address')}
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className="p-4 rounded-2xl bg-[#F6F8F7] border border-slate-200 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[#111B21]">{addrLabelText(addr.label)}</p>
                  <p className="text-sm text-[#54656F] mt-0.5 leading-snug">{addr.addressText}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditAddress(addr)}
                    aria-label={tr('এডিট করুন', 'Edit')}
                    className="p-2 text-[#075E54] hover:bg-[#E8F5E9] rounded-xl"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(addr.id)}
                    aria-label={tr('মুছে ফেলুন', 'Delete')}
                    className="p-2 text-slate-400 hover:text-red-600 rounded-xl"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
            {addresses.length === 0 && !addingAddr && (
              <p className="text-sm text-[#54656F] text-center py-6">
                {tr('এখনও কোনো ঠিকানা সেভ করা হয়নি।', 'No saved addresses yet.')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* ===== REVIEWS & COMPLAINTS SUB-PAGE ===== */}
      {activeSection === 'feedback' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
          <p className="text-xs text-[#54656F]">
            {tr(
              'আপনার মতামত বা কোনো সমস্যা সরাসরি দোকানদারের কাছে পাঠান।',
              'Send your feedback or report an issue directly to the shopkeeper.'
            )}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onOpenFeedback('review')}
              className="min-h-[48px] px-4 rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
              {tr('রিভিউ দিন', 'Write Review')}
            </button>
            <button
              type="button"
              onClick={() => onOpenFeedback('complaint')}
              className="min-h-[48px] px-4 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <MessageSquareWarning className="w-4 h-4" />
              {tr('অভিযোগ জানান', 'Complaint')}
            </button>
          </div>

          {feedbackList.length > 0 ? (
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <p className="text-xs font-bold text-[#54656F]">
                {tr('আপনার পাঠানো তালিকা', 'Your submissions')} ({num(feedbackList.length)})
              </p>
              {feedbackList.slice(0, 12).map((item) => {
                const subjectObj = COMPLAINT_SUBJECTS.find((s) => s.bn === item.subject);
                const statusText =
                  item.status === 'resolved'
                    ? tr('সমাধান হয়েছে', 'Resolved')
                    : item.status === 'reviewed'
                    ? tr('দেখা হয়েছে', 'Reviewed')
                    : tr('অপেক্ষমাণ', 'Pending');
                const statusBadge =
                  item.status === 'resolved'
                    ? 'bg-emerald-50 text-emerald-800'
                    : item.status === 'reviewed'
                    ? 'bg-blue-50 text-blue-800'
                    : 'bg-amber-50 text-amber-800';
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-[#F6F8F7] border border-slate-200 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold">
                        {item.type === 'review' ? (
                          <span className="inline-flex items-center gap-1 text-[#075E54]">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            {tr('রিভিউ', 'Review')} · {num(item.rating || 0)}/৫
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-700">
                            <MessageSquareWarning className="w-3.5 h-3.5" />
                            {tr('অভিযোগ', 'Complaint')}
                          </span>
                        )}
                        {item.orderNumber && (
                          <span className="text-[#54656F] font-medium tabular-nums">
                            · {item.orderNumber}
                          </span>
                        )}
                      </div>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-lg ${statusBadge}`}>
                        {statusText}
                      </span>
                    </div>

                    {item.type === 'complaint' && item.subject && (
                      <p className="text-xs font-bold text-[#111B21]">
                        {isEn ? subjectObj?.en || item.subject : item.subject}
                      </p>
                    )}

                    <p className="text-sm text-[#111B21] leading-snug whitespace-pre-line">
                      {item.message}
                    </p>

                    <p className="text-[11px] text-[#54656F]">{time(item.createdAt)}</p>

                    {item.adminReply && (
                      <div className="p-3 rounded-xl bg-white border border-[#128C7E]/25 space-y-1">
                        <p className="text-[11px] font-bold text-[#075E54] flex items-center gap-1">
                          <Store className="w-3.5 h-3.5" />
                          {tr('দোকানদারের উত্তর', 'Shopkeeper Reply')}
                        </p>
                        <p className="text-xs text-[#111B21] leading-snug whitespace-pre-line">
                          {item.adminReply}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-[#54656F] text-center py-6">
              {tr('এখনও কোনো রিভিউ বা অভিযোগ পাঠানো হয়নি।', 'No reviews or complaints submitted yet.')}
            </p>
          )}
        </div>
      )}

      {/* ===== APP INSTALL & SHARE SUB-PAGE ===== */}
      {activeSection === 'app' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
          <p className="text-xs text-[#54656F]">
            {tr(
              'ফোনে ইনস্টল করে এক ক্লিকে বাজার করুন এবং QR কোড দিয়ে বন্ধুদের সাথে শেয়ার করুন।',
              'Install on your phone for one-tap shopping and share the QR code with friends.'
            )}
          </p>
          <PWAInstallButton portal="customer" variant="card" onToast={onToast} />
          <button
            type="button"
            onClick={() => setShowShareQR(true)}
            className="w-full min-h-[48px] rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <QrCode className="w-5 h-5" />
            {tr('QR কোড দেখান ও শেয়ার করুন', 'Show QR Code & Share')}
          </button>
        </div>
      )}

      {/* ===== TERMS & POLICIES SUB-PAGE ===== */}
      {activeSection === 'policies' && (
        <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
          {(
            [
              { key: 'terms' as PolicyKey, bn: 'শর্তাবলী (Terms & Conditions)', en: 'Terms & Conditions' },
              { key: 'privacy' as PolicyKey, bn: 'প্রাইভেসি পলিসি (Privacy Policy)', en: 'Privacy Policy' },
              { key: 'refund' as PolicyKey, bn: 'রিটার্ন ও রিফান্ড পলিসি', en: 'Return & Refund Policy' },
              { key: 'delivery' as PolicyKey, bn: 'ডেলিভারি পলিসি', en: 'Delivery Policy' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setPolicyModalKey(item.key)}
              className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#F6F8F7] transition-colors text-sm font-semibold text-[#111B21]"
            >
              <span>{tr(item.bn, item.en)}</span>
              <ChevronRight className="w-4 h-4 text-[#54656F]" />
            </button>
          ))}
        </div>
      )}

      {showLogoutConfirm && (
        <LogoutConfirmModal
          roleLabel={tr('কাস্টমার অ্যাকাউন্ট', 'Customer Account')}
          onConfirm={logout}
          onClose={() => setShowLogoutConfirm(false)}
        />
      )}
      {callTarget && <CallOptionsModal target={callTarget} onClose={() => setCallTarget(null)} />}
      {showShareQR && (
        <CustomerShareQRModal
          settings={settings}
          onClose={() => setShowShareQR(false)}
          onToast={onToast}
        />
      )}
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
