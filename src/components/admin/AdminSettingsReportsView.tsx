import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Save,
  UserPlus,
  Trash2,
  BarChart3,
  Store,
  Truck,
  Coins,
  ChevronDown,
  ShieldCheck,
  LogOut,
  Users,
  User as UserIcon,
  QrCode,
  Clock,
  BellRing,
  Plus,
} from 'lucide-react';
import {
  DEFAULT_DELIVERY_MODES,
  DEFAULT_SHOP_CLOSED_NOTICE,
  type AdminMember,
  type DeliveryMode,
  type Order,
  type Rider,
  type ShopSettings,
} from '../../types';
import {
  cleanPhoneDigits,
  isSameDay,
  parseDateValue,
} from '../../utils/bengali';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  buildDeliveryModesPayload,
  buildLoyaltyMetaPayload,
  buildStoreConfigPayload,
  isMissingColumnError,
  mapAdminEmailRow,
  mapRiderRow,
  supabase,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { AppShareQRHub } from '../AppShareQRHub';

type SettingsSectionKey = 'shop' | 'delivery' | 'points' | 'riders' | 'staff' | 'apps';

interface AdminSettingsReportsViewProps {
  mode: 'reports' | 'settings';
  settings: ShopSettings;
  orders: Order[];
  onSettingsChange?: (next: ShopSettings) => void;
  onBack: () => void;
  onRequestLogout?: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AdminSettingsReportsView: React.FC<AdminSettingsReportsViewProps> = ({
  mode,
  settings,
  orders,
  onSettingsChange,
  onBack,
  onRequestLogout,
  onToast,
}) => {
  const { firebaseUser, profile } = useAuth();
  const { tr, num, taka, qty, productName } = useLanguage();
  const [openSection, setOpenSection] = useState<SettingsSectionKey | null>(null);

  const toggleSection = (key: SettingsSectionKey) => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  // Settings form
  const [isOpen, setIsOpen] = useState(settings.isOpen);
  const [shopName, setShopName] = useState(settings.shopName);
  const [phone, setPhone] = useState(settings.phone);
  const [whatsapp, setWhatsapp] = useState(settings.whatsapp);
  const [paidDeliveryCharge, setPaidDeliveryCharge] = useState(settings.paidDeliveryCharge);
  const [freeDeliveryMinOrder, setFreeDeliveryMinOrder] = useState(settings.freeDeliveryMinOrder);
  const [priceStep, setPriceStep] = useState(settings.priceStep);
  const [reminderMinutes, setReminderMinutes] = useState(settings.reminderMinutes);
  const [slotsText, setSlotsText] = useState(settings.deliverySlots.join('\n'));
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(settings.loyaltyEnabled ?? true);
  const [loyaltyPointsUnit, setLoyaltyPointsUnit] = useState(settings.loyaltyPointsUnit ?? 10);
  const [loyaltyMoneyValue, setLoyaltyMoneyValue] = useState(settings.loyaltyMoneyValue ?? 10);
  const [loyaltyEarnSpendUnit, setLoyaltyEarnSpendUnit] = useState(settings.loyaltyEarnSpendUnit ?? 100);
  const [loyaltyEarnPoints, setLoyaltyEarnPoints] = useState(settings.loyaltyEarnPoints ?? 5);
  const [discountEnabled, setDiscountEnabled] = useState(settings.discountEnabled ?? true);
  const toLocalInput = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [discountStartInput, setDiscountStartInput] = useState(() => toLocalInput(settings.discountStartAt));
  const [discountEndInput, setDiscountEndInput] = useState(() => toLocalInput(settings.discountEndAt));
  const [sendingReminder, setSendingReminder] = useState(false);
  const [deliveryModes, setDeliveryModes] = useState<DeliveryMode[]>(() =>
    settings.deliveryModes && settings.deliveryModes.length > 0
      ? settings.deliveryModes.map((m) => ({ ...m }))
      : DEFAULT_DELIVERY_MODES.map((m) => ({ ...m }))
  );
  const [savingModes, setSavingModes] = useState(false);
  const [shopClosedNotice, setShopClosedNotice] = useState(
    settings.shopClosedNotice || DEFAULT_SHOP_CLOSED_NOTICE
  );
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setDiscountStartInput(toLocalInput(settings.discountStartAt));
    setDiscountEndInput(toLocalInput(settings.discountEndAt));
  }, [settings.discountStartAt, settings.discountEndAt]);

  useEffect(() => {
    if (settings.deliveryModes && settings.deliveryModes.length > 0) {
      setDeliveryModes(settings.deliveryModes.map((m) => ({ ...m })));
    }
  }, [settings.deliveryModes]);

  // Staff Admins management
  const [staffEmails, setStaffEmails] = useState<AdminMember[]>([]);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [addingStaff, setAddingStaff] = useState(false);

  // Riders management
  const [riders, setRiders] = useState<Rider[]>([]);
  const [newRiderName, setNewRiderName] = useState('');
  const [newRiderPhone, setNewRiderPhone] = useState('');
  const [newRiderPassword, setNewRiderPassword] = useState('');
  const [addingRider, setAddingRider] = useState(false);

  const loadStaff = async () => {
    const { data, error } = await supabase
      .from('admin_emails')
      .select('*')
      .order('created_at', { ascending: true });
    if (!error && data) {
      setStaffEmails(data.map((r) => mapAdminEmailRow(r as Record<string, unknown>)));
    }
  };

  const loadRiders = async () => {
    const { data, error } = await supabase
      .from('riders')
      .select('*')
      .order('created_at', { ascending: true });
    if (!error && data) {
      setRiders(data.map((r) => mapRiderRow(r as Record<string, unknown>)));
    }
  };

  useEffect(() => {
    loadStaff();
    loadRiders();
  }, []);

  const saveShopSettings = async () => {
    const slots = slotsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    const cleanPointsUnit = Math.max(1, Math.floor(Number(loyaltyPointsUnit) || 10));
    const cleanMoneyValue = Math.max(1, Math.floor(Number(loyaltyMoneyValue) || 10));
    const cleanEarnSpendUnit = Math.max(1, Math.floor(Number(loyaltyEarnSpendUnit) || 100));
    const cleanEarnPoints = Math.max(0, Math.floor(Number(loyaltyEarnPoints) || 0));

    setSavingSettings(true);
    try {
      const basePayload = {
        id: 'shop',
        is_open: isOpen,
        shop_name: shopName.trim() || 'সবজিওয়ালা',
        phone: phone.trim(),
        whatsapp: whatsapp.trim(),
        paid_delivery_charge: Math.max(0, Number(paidDeliveryCharge) || 0),
        free_delivery_min_order: Math.max(0, Number(freeDeliveryMinOrder) || 0),
        delivery_slots: slots.length > 0 ? slots : ['সকাল ৮:০০ – ১০:০০'],
        price_step: Math.max(1, Math.min(100, Number(priceStep) || 5)),
        reminder_minutes: Math.max(1, Math.min(120, Number(reminderMinutes) || 10)),
        updated_at: new Date().toISOString(),
      };

      const { error: shopErr } = await supabase.from('settings').upsert({
        ...basePayload,
        loyalty_enabled: loyaltyEnabled,
        loyalty_points_unit: cleanPointsUnit,
        loyalty_money_value: cleanMoneyValue,
        loyalty_earn_spend_unit: cleanEarnSpendUnit,
        loyalty_earn_points: cleanEarnPoints,
      });

      if (shopErr) {
        if (isMissingColumnError(shopErr)) {
          // Graceful fallback before running supabase_phase1_loyalty_migration.sql
          const { error: fallbackShopErr } = await supabase.from('settings').upsert(basePayload);
          if (fallbackShopErr) throw fallbackShopErr;
          const { error: loyaltyMetaErr } = await supabase.from('settings').upsert(
            buildLoyaltyMetaPayload({
              loyaltyEnabled,
              loyaltyPointsUnit: cleanPointsUnit,
              loyaltyMoneyValue: cleanMoneyValue,
              loyaltyEarnSpendUnit: cleanEarnSpendUnit,
              loyaltyEarnPoints: cleanEarnPoints,
            })
          );
          if (loyaltyMetaErr) throw loyaltyMetaErr;
        } else {
          throw shopErr;
        }
      }

      const cleanNotice = shopClosedNotice.trim() || DEFAULT_SHOP_CLOSED_NOTICE;
      const startIso = discountStartInput ? new Date(discountStartInput).toISOString() : null;
      const endIso = discountEndInput ? new Date(discountEndInput).toISOString() : null;
      const { error: storeCfgErr } = await supabase.from('settings').upsert(
        buildStoreConfigPayload({
          discountEnabled,
          discountStartAt: startIso,
          discountEndAt: endIso,
          discountReminderVersion: settings.discountReminderVersion ?? 0,
          shopClosedNotice: cleanNotice,
          productDiscounts: settings.productDiscounts || {},
        })
      );
      if (storeCfgErr) throw storeCfgErr;

      onSettingsChange?.({
        ...settings,
        isOpen,
        shopName: shopName.trim() || 'সবজিওয়ালা',
        phone: phone.trim(),
        whatsapp: whatsapp.trim(),
        paidDeliveryCharge: Math.max(0, Number(paidDeliveryCharge) || 0),
        freeDeliveryMinOrder: Math.max(0, Number(freeDeliveryMinOrder) || 0),
        deliverySlots: slots.length > 0 ? slots : ['সকাল ৮:০০ – ১০:০০'],
        priceStep: Math.max(1, Math.min(100, Number(priceStep) || 5)),
        reminderMinutes: Math.max(1, Math.min(120, Number(reminderMinutes) || 10)),
        loyaltyEnabled,
        loyaltyPointsUnit: cleanPointsUnit,
        loyaltyMoneyValue: cleanMoneyValue,
        loyaltyEarnSpendUnit: cleanEarnSpendUnit,
        loyaltyEarnPoints: cleanEarnPoints,
        discountEnabled,
        discountStartAt: startIso,
        discountEndAt: endIso,
        shopClosedNotice: cleanNotice,
      });

      onToast(tr('দোকানের, ডিসকাউন্ট ও লয়্যালটি সেটিংস সেভ হয়েছে!', 'Shop, discount & loyalty settings saved!'), 'success');
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('সেটিংস সেভ করা যায়নি।', 'Could not save settings.'),
        'error'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendDiscountReminder = async () => {
    setSendingReminder(true);
    try {
      const nextVersion = Math.max(1, (settings.discountReminderVersion ?? 0) + 1);
      const startIso = discountStartInput ? new Date(discountStartInput).toISOString() : settings.discountStartAt ?? null;
      const endIso = discountEndInput ? new Date(discountEndInput).toISOString() : settings.discountEndAt ?? null;
      const cleanNotice = shopClosedNotice.trim() || DEFAULT_SHOP_CLOSED_NOTICE;
      const { error } = await supabase.from('settings').upsert(
        buildStoreConfigPayload({
          discountEnabled,
          discountStartAt: startIso,
          discountEndAt: endIso,
          discountReminderVersion: nextVersion,
          shopClosedNotice: cleanNotice,
          productDiscounts: settings.productDiscounts || {},
        })
      );
      if (error) throw error;
      onSettingsChange?.({
        ...settings,
        discountEnabled,
        discountStartAt: startIso,
        discountEndAt: endIso,
        discountReminderVersion: nextVersion,
        shopClosedNotice: cleanNotice,
      });
      onToast(
        tr('সব কাস্টমারদের ডিসকাউন্ট রিমাইন্ডার পাঠানো হয়েছে!', 'Discount reminder sent to customers!'),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message || tr('রিমাইন্ডার পাঠানো যায়নি।', 'Could not send reminder.'),
        'error'
      );
    } finally {
      setSendingReminder(false);
    }
  };

  const handleSaveDeliveryModes = async () => {
    const cleaned = deliveryModes
      .map((m, idx) => ({
        ...m,
        id: m.id || `mode_${idx}`,
        labelBn: m.labelBn.trim() || 'ডেলিভারি',
        labelEn: m.labelEn.trim() || m.labelBn.trim() || 'Delivery',
        charge: Math.max(0, Number(m.charge) || 0),
      }));
    if (!cleaned.some((m) => m.isActive)) {
      onToast(
        tr('কমপক্ষে একটি ডেলিভারি মোড চালু রাখুন।', 'Keep at least one delivery mode active.'),
        'error'
      );
      return;
    }
    setSavingModes(true);
    try {
      const { error } = await supabase
        .from('settings')
        .upsert(buildDeliveryModesPayload(cleaned));
      if (error) throw error;
      setDeliveryModes(cleaned);
      onSettingsChange?.({ ...settings, deliveryModes: cleaned });
      onToast(
        tr('ডেলিভারি মোড ও চার্জ সফলভাবে সেভ হয়েছে!', 'Delivery modes & charges saved!'),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message || tr('ডেলিভারি মোড সেভ করা যায়নি।', 'Could not save delivery modes.'),
        'error'
      );
    } finally {
      setSavingModes(false);
    }
  };

  const handleAddDeliveryMode = () => {
    setDeliveryModes((prev) => [
      ...prev,
      {
        id: `mode_${Date.now()}`,
        labelBn: 'নতুন ডেলিভারি মোড',
        labelEn: 'Custom Mode',
        descriptionBn: '',
        descriptionEn: '',
        charge: 30,
        freeAboveMinOrder: false,
        isCustom: false,
        isActive: true,
      },
    ]);
  };

  const handleAddStaff = async () => {
    const emailClean = newStaffEmail.trim().toLowerCase();
    const nameClean = newStaffName.trim();
    if (!emailClean.includes('@') || !nameClean) {
      onToast(
        tr('কর্মচারীর নাম ও সঠিক গুগল ইমেইল দিন।', 'Enter staff name and valid Google email.'),
        'error'
      );
      return;
    }
    setAddingStaff(true);
    try {
      const { error } = await supabase.from('admin_emails').upsert({
        email: emailClean,
        name: nameClean.slice(0, 100),
        added_by: firebaseUser?.id || 'admin',
      });
      if (error) throw error;
      setNewStaffName('');
      setNewStaffEmail('');
      await loadStaff();
      onToast(
        tr(
          `${nameClean} অ্যাডমিন হিসেবে যোগ হয়েছেন!`,
          `${nameClean} added as admin!`
        ),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('কর্মচারী যোগ করা যায়নি।', 'Could not add staff admin.'),
        'error'
      );
    } finally {
      setAddingStaff(false);
    }
  };

  const handleRemoveStaff = async (member: AdminMember) => {
    if (member.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      onToast(
        tr('মূল অ্যাডমিন অ্যাকাউন্ট বাদ দেওয়া যাবে না।', 'Primary admin account cannot be removed.'),
        'error'
      );
      return;
    }
    const previousStaff = staffEmails;
    setStaffEmails((prev) => prev.filter((m) => m.email !== member.email));
    try {
      const { error } = await supabase.from('admin_emails').delete().eq('email', member.email);
      if (error) throw error;
      void loadStaff();
      onToast(
        tr(
          `${member.name} অ্যাডমিন তালিকা থেকে বাদ দেওয়া হয়েছে।`,
          `${member.name} removed from admins.`
        ),
        'info'
      );
    } catch (error) {
      setStaffEmails(previousStaff);
      onToast(
        (error as Error)?.message || tr('বাদ দেওয়া যায়নি।', 'Could not remove admin.'),
        'error'
      );
    }
  };

  const handleAddRider = async () => {
    const nameClean = newRiderName.trim();
    const digits = cleanPhoneDigits(newRiderPhone);
    const pass = newRiderPassword;

    if (nameClean.length < 2 || digits.length < 10) {
      onToast(
        tr('রাইডারের নাম ও সঠিক মোবাইল নম্বর দিন।', 'Enter rider name and valid phone number.'),
        'error'
      );
      return;
    }
    if (pass && pass.length < 6) {
      onToast(
        tr(
          'পাসওয়ার্ড দিলে কমপক্ষে ৬ অক্ষরের হতে হবে।',
          'Password must be at least 6 characters.'
        ),
        'error'
      );
      return;
    }

    setAddingRider(true);
    try {
      const { data: riderRow, error: insertErr } = await supabase
        .from('riders')
        .upsert(
          {
            name: nameClean.slice(0, 100),
            phone: digits,
            is_active: true,
            added_by: firebaseUser?.id || 'admin',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'phone' }
        )
        .select('*')
        .single();
      if (insertErr) throw insertErr;

      // Optionally create the rider's Supabase Phone Auth account immediately
      let accountNote = '';
      if (pass.length >= 6) {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/rapid-endpoint`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            name: nameClean,
            phone: digits,
            password: pass,
          }),
        });
        if (res.ok) {
          accountNote = tr(' এবং লগইন অ্যাকাউন্ট তৈরি হয়েছে!', ' and login account created!');
        } else {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          if (String(payload.error || '').toLowerCase().includes('already')) {
            accountNote = tr(
              ' (আগের অ্যাকাউন্টটি রাইডার হিসেবে সংযুক্ত করা হয়েছে।)',
              ' (existing account linked as rider.)'
            );
          }
        }
      }

      if (riderRow?.id) {
        await supabase.rpc('sync_rider_role', { target_rider_id: String(riderRow.id) });
      }

      setNewRiderName('');
      setNewRiderPhone('');
      setNewRiderPassword('');
      await loadRiders();
      onToast(
        tr(
          `${nameClean} রাইডার তালিকায় যোগ হয়েছেন${accountNote}`,
          `${nameClean} added to riders${accountNote}`
        ),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('রাইডার যোগ করা যায়নি।', 'Could not add rider.'),
        'error'
      );
    } finally {
      setAddingRider(false);
    }
  };

  const handleToggleRiderActive = async (rider: Rider) => {
    try {
      const { error } = await supabase
        .from('riders')
        .update({ is_active: !rider.isActive, updated_at: new Date().toISOString() })
        .eq('id', rider.id);
      if (error) throw error;
      await supabase.rpc('sync_rider_role', { target_rider_id: rider.id });
      await loadRiders();
      onToast(
        !rider.isActive
          ? tr(`${rider.name} এখন সক্রিয়।`, `${rider.name} is now active.`)
          : tr(`${rider.name}-কে সাময়িক বন্ধ করা হয়েছে।`, `${rider.name} is now paused.`),
        'info'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message || tr('আপডেট করা যায়নি।', 'Could not update rider.'),
        'error'
      );
    }
  };

  const handleRemoveRider = async (rider: Rider) => {
    const previousRiders = riders;
    setRiders((prev) => prev.filter((r) => r.id !== rider.id));
    try {
      const { error } = await supabase.from('riders').delete().eq('id', rider.id);
      if (error) throw error;
      void loadRiders();
      onToast(
        tr(
          `${rider.name} রাইডার তালিকা থেকে বাদ দেওয়া হয়েছে।`,
          `${rider.name} removed from riders.`
        ),
        'info'
      );
    } catch (error) {
      setRiders(previousRiders);
      onToast(
        (error as Error)?.message ||
          tr('রাইডার বাদ দেওয়া যায়নি।', 'Could not remove rider.'),
        'error'
      );
    }
  };

  // Sales & Best-Seller Metrics
  const metrics = useMemo(() => {
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 6);
    weekAgo.setHours(0, 0, 0, 0);

    const validSale = (o: Order) => o.status !== 'cancelled' && o.status !== 'rejected';

    const todayOrders = orders.filter((o) => isSameDay(o.createdAt, now));
    const yesterdayOrders = orders.filter((o) => isSameDay(o.createdAt, yesterday));
    const weekOrders = orders.filter((o) => {
      const d = parseDateValue(o.createdAt);
      return d ? d >= weekAgo : false;
    });

    const sumTotal = (list: Order[]) => list.filter(validSale).reduce((s, o) => s + o.total, 0);

    const topMap = new Map<
      string,
      { productId: string; name: string; unit: Order['items'][0]['unit']; qty: number; rev: number }
    >();
    orders.filter(validSale).forEach((o) => {
      o.items.forEach((item) => {
        const key = `${item.productId}_${item.unit}`;
        const prev = topMap.get(key);
        if (prev) {
          prev.qty = Number((prev.qty + item.qty).toFixed(2));
          prev.rev += item.lineTotal;
        } else {
          topMap.set(key, {
            productId: item.productId,
            name: item.name,
            unit: item.unit,
            qty: item.qty,
            rev: item.lineTotal,
          });
        }
      });
    });

    const top5 = Array.from(topMap.values())
      .sort((a, b) => b.rev - a.rev)
      .slice(0, 5);

    return {
      todayCount: todayOrders.length,
      todaySales: sumTotal(todayOrders),
      yesterdayCount: yesterdayOrders.length,
      yesterdaySales: sumTotal(yesterdayOrders),
      weekCount: weekOrders.length,
      weekSales: sumTotal(weekOrders),
      deliveredCount: orders.filter((o) => o.status === 'delivered').length,
      cancelledCount: orders.filter((o) => o.status === 'cancelled' || o.status === 'rejected').length,
      top5,
    };
  }, [orders]);

  return (
    <div className="space-y-4 pb-16 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={tr('পিছনে যান', 'Go back')}
          className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21]"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-[#111B21] flex items-center gap-2">
            {mode === 'reports' ? (
              <>
                <BarChart3 className="w-5 h-5 text-[#075E54] shrink-0" />
                {tr('হিসাব ও রিপোর্ট', 'Reports & Accounts')}
              </>
            ) : (
              tr('অ্যাডমিন প্রোফাইল ও সেটিংস', 'Admin Profile & Settings')
            )}
          </h2>
          {mode === 'settings' && (
            <p className="text-xs text-[#54656F]">
              {tr(
                'যেকোনো মেনুতে ক্লিক করে ভেতরের সেটিংস পরিবর্তন করুন',
                'Tap any menu item below to expand and edit settings'
              )}
            </p>
          )}
        </div>
      </div>

      {mode === 'reports' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-1">
              <p className="text-sm text-[#54656F]">{tr('আজকের বিক্রি', "Today's Sales")}</p>
              <p className="text-3xl font-bold text-[#075E54] tabular-nums">
                {taka(metrics.todaySales)}
              </p>
              <p className="text-xs text-[#54656F] tabular-nums">
                {tr(
                  `মোট অর্ডার: ${num(metrics.todayCount)}টি`,
                  `Total orders: ${num(metrics.todayCount)}`
                )}
              </p>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-1">
              <p className="text-sm text-[#54656F]">{tr('গতকালের বিক্রি', "Yesterday's Sales")}</p>
              <p className="text-3xl font-bold text-[#111B21] tabular-nums">
                {taka(metrics.yesterdaySales)}
              </p>
              <p className="text-xs text-[#54656F] tabular-nums">
                {tr(
                  `মোট অর্ডার: ${num(metrics.yesterdayCount)}টি`,
                  `Total orders: ${num(metrics.yesterdayCount)}`
                )}
              </p>
            </div>
            <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-1">
              <p className="text-sm text-[#54656F]">{tr('এই সপ্তাহের বিক্রি', 'This Week')}</p>
              <p className="text-3xl font-bold text-[#128C7E] tabular-nums">
                {taka(metrics.weekSales)}
              </p>
              <p className="text-xs text-[#54656F] tabular-nums">
                {tr(
                  `মোট অর্ডার: ${num(metrics.weekCount)}টি`,
                  `Total orders: ${num(metrics.weekCount)}`
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div className="bg-[#E8F5E9] rounded-3xl p-5 space-y-1">
              <p className="text-sm text-[#075E54] font-semibold">
                {tr('ডেলিভারি হয়েছে', 'Delivered')}
              </p>
              <p className="text-3xl font-bold text-[#075E54] tabular-nums">
                {tr(`${num(metrics.deliveredCount)}টি`, num(metrics.deliveredCount))}
              </p>
            </div>
            <div className="bg-red-50 rounded-3xl p-5 space-y-1">
              <p className="text-sm text-red-800 font-semibold">
                {tr('বাতিল / প্রত্যাখ্যাত', 'Cancelled / Rejected')}
              </p>
              <p className="text-3xl font-bold text-red-700 tabular-nums">
                {tr(`${num(metrics.cancelledCount)}টি`, num(metrics.cancelledCount))}
              </p>
            </div>
          </div>

          {/* Top 5 Best Selling Items */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-lg font-bold text-[#111B21]">
              {tr('সবচেয়ে বেশি বিক্রি হওয়া ৫টি পণ্য', 'Top 5 Best-Selling Items')}
            </h3>
            {metrics.top5.length === 0 ? (
              <p className="text-sm text-[#54656F] py-3">
                {tr('এখনও বিক্রির তথ্য জমা হয়নি।', 'No sales data yet.')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {metrics.top5.map((item, idx) => (
                  <div key={`${item.productId}-${idx}`} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-xl bg-[#F6F8F7] text-[#075E54] font-bold flex items-center justify-center tabular-nums text-sm">
                        {num(idx + 1)}
                      </span>
                      <div>
                        <p className="font-bold text-[#111B21]">
                          {productName(item.productId, item.name)}
                        </p>
                        <p className="text-xs text-[#54656F] tabular-nums">
                          {tr(
                            `মোট বিক্রি: ${qty(item.qty, item.unit)}`,
                            `Sold: ${qty(item.qty, item.unit)}`
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold text-[#075E54] tabular-nums">
                      {taka(item.rev)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4 max-w-2xl">
          {/* Admin Profile Identity Card */}
          <div className="bg-gradient-to-br from-[#075E54] to-[#128C7E] text-white rounded-3xl p-5 flex items-center gap-4 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-white/15 ring-2 ring-white/30 overflow-hidden flex items-center justify-center shrink-0">
              {profile?.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.name || tr('অ্যাডমিন', 'Admin')}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserIcon className="w-8 h-8 text-[#DCF8C6]" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold truncate">
                  {profile?.name || tr('দোকান অ্যাডমিন', 'Shop Admin')}
                </h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-[#DCF8C6] text-[#075E54]">
                  {tr('অ্যাডমিন', 'Admin')}
                </span>
              </div>
              <p className="text-xs text-white/85 truncate">
                {profile?.email || firebaseUser?.email || BOOTSTRAPPED_ADMIN_EMAIL}
              </p>
              <p className="text-xs text-white/80">
                {isOpen
                  ? tr('দোকান এখন খোলা আছে', 'Shop is currently open')
                  : tr('দোকান এখন বন্ধ আছে', 'Shop is currently closed')}
              </p>
            </div>
          </div>

          {/* Collapsible Icon Accordion Settings Menu */}
          <div className="bg-white rounded-3xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-sm">
            {/* 1. Shop Info & Status */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('shop')}
                aria-expanded={openSection === 'shop'}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#E8F5E9] text-[#075E54] flex items-center justify-center shrink-0">
                    <Store className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-[#111B21] text-base">
                      {tr('দোকানের তথ্য ও অবস্থা', 'Shop Info & Status')}
                    </p>
                    <p className="text-xs text-[#54656F] truncate">
                      {shopName || 'সবজিওয়ালা'} · {isOpen ? tr('খোলা', 'Open') : tr('বন্ধ', 'Closed')}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-[#54656F] shrink-0 transition-transform duration-200 ${
                    openSection === 'shop' ? 'rotate-180 text-[#075E54]' : ''
                  }`}
                />
              </button>

              {openSection === 'shop' && (
                <div className="px-5 pb-5 pt-2 bg-[#FAFBFB] border-t border-slate-100 space-y-4">
                  <div className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-bold text-[#111B21] text-sm">{tr('দোকানের অবস্থা', 'Shop Status')}</p>
                      <p className="text-xs text-[#54656F]">
                        {isOpen
                          ? tr('খোলা — তাৎক্ষণিক অর্ডার ও ডেলিভারি চালু', 'Open — normal orders & delivery active')
                          : tr('বন্ধ — কাস্টমার অগ্রিম অর্ডার করতে পারবেন', 'Closed — customers can place pre-orders')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsOpen((v) => !v)}
                      className={`min-h-[40px] px-4 rounded-xl font-bold text-sm transition-colors ${
                        isOpen ? 'bg-[#075E54] text-white' : 'bg-red-600 text-white'
                      }`}
                    >
                      {isOpen ? tr('খোলা', 'Open') : tr('বন্ধ', 'Closed')}
                    </button>
                  </div>

                  {/* Global Discount Toggle */}
                  <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200/80 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-bold text-[#111B21] text-sm">
                        {tr('গ্লোবাল ডিসকাউন্ট সিস্টেম', 'Global Discount System')}
                      </p>
                      <p className="text-xs text-[#54656F]">
                        {discountEnabled
                          ? tr('চালু — কাস্টমার অ্যাপে সব ডিসকাউন্ট দেখাবে', 'ON — discounts visible to customers')
                          : tr('বন্ধ — কাস্টমার অ্যাপে সব ডিসকাউন্ট লুকানো থাকবে', 'OFF — discounts hidden from customers')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDiscountEnabled((v) => !v)}
                      className={`min-h-[40px] px-4 rounded-xl font-bold text-sm whitespace-nowrap transition-colors ${
                        discountEnabled ? 'bg-rose-600 text-white' : 'bg-slate-600 text-white'
                      }`}
                    >
                      {discountEnabled ? tr('চালু', 'ON') : tr('বন্ধ', 'OFF')}
                    </button>
                  </div>

                  {/* Discount Schedule Timer & Auto-Notification Reminder */}
                  <div className="p-4 rounded-2xl bg-white border border-rose-200/80 space-y-3">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-rose-600 shrink-0" />
                      <div>
                        <p className="font-bold text-[#111B21] text-sm">
                          {tr('ডিসকাউন্ট শিডিউল টাইমার', 'Discount Schedule Timer')}
                        </p>
                        <p className="text-[11px] text-[#54656F]">
                          {tr(
                            'শুরু ও শেষের সময় সেট করলে কাস্টমার অ্যাপের সব পেজে কাউন্টডাউন টাইমার দেখাবে।',
                            'Set start and end times to show a live countdown on every Customer App page.'
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-[#111B21]">
                            {tr('শুরুর সময় (Start)', 'Start Time')}
                          </label>
                          {discountStartInput && (
                            <button
                              type="button"
                              onClick={() => setDiscountStartInput('')}
                              className="text-[11px] font-bold text-red-600 hover:underline"
                            >
                              {tr('মুছুন', 'Clear')}
                            </button>
                          )}
                        </div>
                        <input
                          type="datetime-local"
                          value={discountStartInput}
                          onChange={(e) => setDiscountStartInput(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-[#F6F8F7] text-xs font-semibold"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-semibold text-[#111B21]">
                            {tr('শেষের সময় (End)', 'End Time')}
                          </label>
                          {discountEndInput && (
                            <button
                              type="button"
                              onClick={() => setDiscountEndInput('')}
                              className="text-[11px] font-bold text-red-600 hover:underline"
                            >
                              {tr('মুছুন', 'Clear')}
                            </button>
                          )}
                        </div>
                        <input
                          type="datetime-local"
                          value={discountEndInput}
                          onChange={(e) => setDiscountEndInput(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 bg-[#F6F8F7] text-xs font-semibold"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={sendingReminder}
                      onClick={() => void handleSendDiscountReminder()}
                      className="w-full min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <BellRing className="w-4 h-4" />
                      {sendingReminder
                        ? tr('পাঠানো হচ্ছে...', 'Sending...')
                        : tr('রিমাইন্ডার পাঠান (চলমান অফার)', 'Send Discount Reminder')}
                    </button>
                  </div>

                  {/* Custom Closed-Shop Warning / Pre-order Notice */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#111B21]">
                      {tr('দোকান বন্ধ থাকলে সতর্কবার্তা ও ডেলিভারি সময়', 'Closed-Shop Warning & Pre-order Notice')}
                    </label>
                    <textarea
                      rows={3}
                      value={shopClosedNotice}
                      onChange={(e) => setShopClosedNotice(e.target.value)}
                      placeholder={DEFAULT_SHOP_CLOSED_NOTICE}
                      className="w-full p-3.5 rounded-2xl border border-slate-300 bg-white text-sm leading-relaxed"
                    />
                    <p className="text-[11px] text-[#54656F]">
                      {tr(
                        'দোকান বন্ধ থাকলে কাস্টমার অ্যাপের সার্চ বারের ঠিক নিচে এই লাল সতর্কবার্তা দেখাবে।',
                        'Shown in the red warning banner right below the search bar when the shop is closed.'
                      )}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('দোকানের নাম', 'Shop Name')}
                      </label>
                      <input
                        type="text"
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('ফোন নম্বর', 'Phone Number')}
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('হোয়াটসঅ্যাপ নম্বর', 'WhatsApp Number')}
                      </label>
                      <input
                        type="tel"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        placeholder="88017xxxxxxxx"
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('দামের + / − ধাপ (টাকা)', 'Price + / − Step (৳)')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={priceStep}
                        onChange={(e) => setPriceStep(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#111B21]">
                      {tr('রিমাইন্ডার সময় (মিনিট)', 'Reminder Delay (minutes)')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={reminderMinutes}
                      onChange={(e) => setReminderMinutes(Number(e.target.value))}
                      className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={saveShopSettings}
                    className="w-full min-h-[46px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    {savingSettings ? tr('সেভ হচ্ছে...', 'Saving...') : tr('সেভ করুন', 'Save Changes')}
                  </button>
                </div>
              )}
            </div>

            {/* 2. Delivery Charge & Slots */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('delivery')}
                aria-expanded={openSection === 'delivery'}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-[#111B21] text-base">
                      {tr('ডেলিভারি চার্জ ও সময়', 'Delivery Charge & Slots')}
                    </p>
                    <p className="text-xs text-[#54656F] truncate tabular-nums">
                      {tr(
                        `চার্জ ${taka(paidDeliveryCharge)} · ফ্রি ${taka(freeDeliveryMinOrder)}+`,
                        `Fee ${taka(paidDeliveryCharge)} · Free ${taka(freeDeliveryMinOrder)}+`
                      )}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-[#54656F] shrink-0 transition-transform duration-200 ${
                    openSection === 'delivery' ? 'rotate-180 text-[#075E54]' : ''
                  }`}
                />
              </button>

              {openSection === 'delivery' && (
                <div className="px-5 pb-5 pt-2 bg-[#FAFBFB] border-t border-slate-100 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('পেইড ডেলিভারি চার্জ (টাকা)', 'Delivery Charge (৳)')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={paidDeliveryCharge}
                        onChange={(e) => setPaidDeliveryCharge(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('ফ্রি ডেলিভারির ন্যূনতম অর্ডার', 'Free Delivery Minimum (৳)')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={freeDeliveryMinOrder}
                        onChange={(e) => setFreeDeliveryMinOrder(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#111B21]">
                      {tr('ডেলিভারি সময় স্লট (প্রতি লাইনে একটি)', 'Delivery Time Slots (one per line)')}
                    </label>
                    <textarea
                      rows={4}
                      value={slotsText}
                      onChange={(e) => setSlotsText(e.target.value)}
                      className="w-full p-3.5 rounded-2xl border border-slate-300 bg-white text-sm"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={saveShopSettings}
                    className="w-full min-h-[46px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    {savingSettings ? tr('সেভ হচ্ছে...', 'Saving...') : tr('সেভ করুন', 'Save Changes')}
                  </button>

                  {/* Dynamic Delivery Modes & Time-Based Charges */}
                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-[#111B21]">
                          {tr('ডেলিভারি মোড ও সময়ভিত্তিক চার্জ', 'Delivery Modes & Dynamic Fees')}
                        </p>
                        <p className="text-[11px] text-[#54656F]">
                          {tr(
                            '১ ঘণ্টা, ২ ঘণ্টা, ফ্লেক্সিবল ও কাস্টম সময়ের জন্য আলাদা চার্জ সেট করুন।',
                            'Set separate charges for 1 hr, 2 hr, Flexible, and Custom modes.'
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddDeliveryMode}
                        className="min-h-[36px] px-3 rounded-xl bg-[#E8F5E9] text-[#075E54] text-xs font-bold flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {tr('নতুন মোড', 'Add Mode')}
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {deliveryModes.map((modeItem, idx) => (
                        <div
                          key={modeItem.id}
                          className={`p-3.5 rounded-2xl border space-y-2.5 ${
                            modeItem.isActive
                              ? 'bg-white border-slate-200'
                              : 'bg-slate-100/80 border-slate-200 opacity-75'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={modeItem.labelBn}
                              onChange={(e) =>
                                setDeliveryModes((prev) =>
                                  prev.map((m, i) =>
                                    i === idx ? { ...m, labelBn: e.target.value } : m
                                  )
                                )
                              }
                              placeholder={tr('মোডের নাম (বাংলা)', 'Label (BN)')}
                              className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl border border-slate-300 text-xs font-bold"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDeliveryModes((prev) =>
                                  prev.map((m, i) =>
                                    i === idx ? { ...m, isActive: !m.isActive } : m
                                  )
                                )
                              }
                              className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold shrink-0 ${
                                modeItem.isActive
                                  ? 'bg-[#075E54] text-white'
                                  : 'bg-slate-300 text-slate-700'
                              }`}
                            >
                              {modeItem.isActive ? tr('চালু', 'ON') : tr('বন্ধ', 'OFF')}
                            </button>
                            {!modeItem.isCustom && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeliveryModes((prev) => prev.filter((_, i) => i !== idx))
                                }
                                aria-label={tr('মুছুন', 'Delete')}
                                className="p-2 rounded-xl text-red-600 hover:bg-red-50 shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-0.5">
                              <label className="text-[11px] font-semibold text-[#54656F]">
                                {tr('চার্জ (টাকা)', 'Charge (৳)')}
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={modeItem.charge}
                                onChange={(e) =>
                                  setDeliveryModes((prev) =>
                                    prev.map((m, i) =>
                                      i === idx ? { ...m, charge: Number(e.target.value) } : m
                                    )
                                  )
                                }
                                className="w-full min-h-[38px] px-3 rounded-xl border border-slate-300 text-xs font-bold tabular-nums"
                              />
                            </div>
                            <label className="flex items-center gap-2 pt-4 text-[11px] font-semibold text-[#111B21] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(modeItem.freeAboveMinOrder)}
                                onChange={(e) =>
                                  setDeliveryModes((prev) =>
                                    prev.map((m, i) =>
                                      i === idx ? { ...m, freeAboveMinOrder: e.target.checked } : m
                                    )
                                  )
                                }
                                className="w-4 h-4 accent-[#075E54]"
                              />
                              {tr('ন্যূনতম অর্ডারে ফ্রি', 'Free above min')}
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={savingModes}
                      onClick={() => void handleSaveDeliveryModes()}
                      className="w-full min-h-[46px] rounded-2xl bg-[#128C7E] hover:bg-[#0e7468] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      {savingModes
                        ? tr('সেভ হচ্ছে...', 'Saving...')
                        : tr('ডেলিভারি মোড ও চার্জ সেভ করুন', 'Save Delivery Modes & Fees')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Loyalty Points / Coins Settings */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('points')}
                aria-expanded={openSection === 'points'}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200/70 flex items-center justify-center shrink-0">
                    <Coins className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-[#111B21] text-base">
                      {tr('পয়েন্ট / কয়েন সেটিংস', 'Points / Coins Settings')}
                    </p>
                    <p className="text-xs text-[#54656F] truncate tabular-nums">
                      {loyaltyEnabled
                        ? tr(
                            `${num(Math.max(1, loyaltyPointsUnit))} পয়েন্ট = ${taka(Math.max(1, loyaltyMoneyValue))} ছাড় · চালু`,
                            `${num(Math.max(1, loyaltyPointsUnit))} pts = ${taka(Math.max(1, loyaltyMoneyValue))} off · Active`
                          )
                        : tr('পয়েন্ট ব্যবহার এখন বন্ধ আছে', 'Points redemption disabled')}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-[#54656F] shrink-0 transition-transform duration-200 ${
                    openSection === 'points' ? 'rotate-180 text-[#075E54]' : ''
                  }`}
                />
              </button>

              {openSection === 'points' && (
                <div className="px-5 pb-5 pt-2 bg-amber-50/40 border-t border-slate-100 space-y-4">
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white border border-amber-200/70">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#111B21]">
                        {tr('পয়েন্ট ভাঙ্গানোর সুবিধা', 'Points Redemption')}
                      </p>
                      <p className="text-xs text-[#54656F]">
                        {tr(
                          'বন্ধ রাখলে কাস্টমার চেকআউটে পয়েন্ট ভাঙ্গাতে পারবে না।',
                          'When off, customers cannot redeem points at checkout.'
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLoyaltyEnabled((v) => !v)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                        loyaltyEnabled
                          ? 'bg-[#075E54] text-white'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {loyaltyEnabled ? tr('চালু', 'Enabled') : tr('বন্ধ', 'Disabled')}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('কত পয়েন্ট (X)', 'Points Required (X)')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={loyaltyPointsUnit}
                        onChange={(e) => setLoyaltyPointsUnit(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('কত টাকা ছাড় (Y টাকা)', 'Discount Value (Y BDT)')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={loyaltyMoneyValue}
                        onChange={(e) => setLoyaltyMoneyValue(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('প্রতি কত টাকা অর্ডারে', 'Spend Amount (BDT)')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={loyaltyEarnSpendUnit}
                        onChange={(e) => setLoyaltyEarnSpendUnit(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#111B21]">
                        {tr('কত পয়েন্ট পাবে', 'Points Earned')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={loyaltyEarnPoints}
                        onChange={(e) => setLoyaltyEarnPoints(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="text-xs text-[#075E54] bg-white rounded-xl p-3 border border-amber-200/80 space-y-1">
                    <p className="font-semibold">
                      {tr(
                        `ছাড়ের হিসাব: ${num(Math.max(1, loyaltyPointsUnit))} পয়েন্ট = ${taka(Math.max(1, loyaltyMoneyValue))} ছাড়`,
                        `Redemption: ${num(Math.max(1, loyaltyPointsUnit))} pts = ${taka(Math.max(1, loyaltyMoneyValue))} off`
                      )}
                    </p>
                    <p className="text-[#54656F]">
                      {tr(
                        `অর্জনের হিসাব: প্রতি ${taka(Math.max(1, loyaltyEarnSpendUnit))} অর্ডারে ${num(Math.max(0, loyaltyEarnPoints))} পয়েন্ট যোগ হবে।`,
                        `Earning: +${num(Math.max(0, loyaltyEarnPoints))} pts per ${taka(Math.max(1, loyaltyEarnSpendUnit))} spent.`
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={saveShopSettings}
                    className="w-full min-h-[46px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    {savingSettings ? tr('সেভ হচ্ছে...', 'Saving...') : tr('পয়েন্ট সেটিংস সেভ করুন', 'Save Points Settings')}
                  </button>
                </div>
              )}
            </div>

            {/* 4. Delivery Rider Management */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('riders')}
                aria-expanded={openSection === 'riders'}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-[#111B21] text-base">
                      {tr('ডেলিভারি রাইডার পরিচালনা', 'Delivery Riders')}
                    </p>
                    <p className="text-xs text-[#54656F] truncate tabular-nums">
                      {tr(
                        `মোট ${num(riders.length)} জন রাইডার`,
                        `${num(riders.length)} rider(s)`
                      )}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-[#54656F] shrink-0 transition-transform duration-200 ${
                    openSection === 'riders' ? 'rotate-180 text-[#075E54]' : ''
                  }`}
                />
              </button>

              {openSection === 'riders' && (
                <div className="px-5 pb-5 pt-2 bg-[#FAFBFB] border-t border-slate-100 space-y-4">
                  <p className="text-xs text-[#54656F] leading-relaxed">
                    {tr(
                      'রাইডারের নাম, মোবাইল নম্বর ও পাসওয়ার্ড (৬+ অক্ষর) দিয়ে যোগ করলে তিনি লগইন স্ক্রিনের ',
                      'Add a rider with name, phone, and password (6+ chars) so they can sign in via the '
                    )}
                    <strong>{tr('রাইডার', 'Rider')}</strong>
                    {tr(' ট্যাব থেকে প্রবেশ করতে পারবেন।', ' tab on the login screen.')}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={newRiderName}
                      onChange={(e) => setNewRiderName(e.target.value)}
                      placeholder={tr('রাইডারের নাম', 'Rider name')}
                      className="min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm"
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={newRiderPhone}
                      onChange={(e) => setNewRiderPhone(e.target.value)}
                      placeholder="017xxxxxxxx"
                      className="min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm tabular-nums"
                    />
                    <input
                      type="text"
                      value={newRiderPassword}
                      onChange={(e) => setNewRiderPassword(e.target.value)}
                      placeholder={tr('পাসওয়ার্ড (৬+ অক্ষর)', 'Password (6+ chars)')}
                      className="min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={addingRider}
                    onClick={handleAddRider}
                    className="min-h-[44px] px-5 rounded-2xl bg-[#075E54] text-white font-bold text-sm"
                  >
                    {addingRider ? tr('যোগ হচ্ছে...', 'Adding...') : tr('+ রাইডার যোগ করুন', '+ Add Rider')}
                  </button>

                  <div className="divide-y divide-slate-200/70 pt-1">
                    {riders.length === 0 ? (
                      <p className="text-xs text-[#54656F] py-2">
                        {tr('এখনও কোনো রাইডার যোগ করা হয়নি।', 'No riders added yet.')}
                      </p>
                    ) : (
                      riders.map((r) => (
                        <div key={r.id} className="py-2.5 flex items-center justify-between text-sm gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-[#111B21] flex items-center gap-2">
                              <span>{r.name}</span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg ${
                                  r.userId
                                    ? 'bg-[#E8F5E9] text-[#075E54]'
                                    : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {r.userId ? tr('সংযুক্ত', 'Linked') : tr('লগইন বাকি', 'Pending login')}
                              </span>
                            </p>
                            <p className="text-xs text-[#54656F] tabular-nums">{r.phone}</p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleRiderActive(r)}
                              className={`min-h-[34px] px-3 rounded-xl text-xs font-bold ${
                                r.isActive
                                  ? 'bg-[#E8F5E9] text-[#075E54]'
                                  : 'bg-slate-100 text-[#54656F]'
                              }`}
                            >
                              {r.isActive ? tr('সক্রিয়', 'Active') : tr('বন্ধ', 'Paused')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveRider(r)}
                              aria-label={tr('রাইডার বাদ দিন', 'Remove rider')}
                              className="p-2 rounded-xl text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 5. Admin / Staff Management */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('staff')}
                aria-expanded={openSection === 'staff'}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-[#111B21] text-base">
                      {tr('অ্যাডমিন / কর্মচারী পরিচালনা', 'Admin / Staff Team')}
                    </p>
                    <p className="text-xs text-[#54656F] truncate tabular-nums">
                      {tr(
                        `${num(staffEmails.length + 1)} জন অ্যাডমিন`,
                        `${num(staffEmails.length + 1)} admin(s)`
                      )}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-[#54656F] shrink-0 transition-transform duration-200 ${
                    openSection === 'staff' ? 'rotate-180 text-[#075E54]' : ''
                  }`}
                />
              </button>

              {openSection === 'staff' && (
                <div className="px-5 pb-5 pt-2 bg-[#FAFBFB] border-t border-slate-100 space-y-4">
                  <p className="text-xs text-[#54656F]">
                    {tr(
                      'এখানে যাচাইকৃত গুগল ইমেইল যোগ করলে সেই কর্মচারী গুগল দিয়ে লগইন করলেই অ্যাডমিন প্যানেল খুলবে।',
                      'Add a verified Google email here so staff can sign in to the Admin panel.'
                    )}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      placeholder={tr('কর্মচারীর নাম', 'Staff name')}
                      className="min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm"
                    />
                    <input
                      type="email"
                      value={newStaffEmail}
                      onChange={(e) => setNewStaffEmail(e.target.value)}
                      placeholder="employee@gmail.com"
                      className="min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={addingStaff}
                    onClick={handleAddStaff}
                    className="min-h-[44px] px-5 rounded-2xl bg-[#128C7E] text-white font-bold text-sm flex items-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4" />
                    {addingStaff ? tr('যোগ হচ্ছে...', 'Adding...') : tr('কর্মচারী যোগ করুন', 'Add Staff')}
                  </button>

                  <div className="divide-y divide-slate-200/70 pt-1">
                    <div className="py-2.5 flex items-center justify-between text-sm">
                      <div>
                        <p className="font-bold text-[#111B21]">{tr('মূল অ্যাডমিন', 'Primary Admin')}</p>
                        <p className="text-xs text-[#54656F]">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
                      </div>
                      <span className="text-xs font-semibold text-[#075E54]">{tr('সুরক্ষিত', 'Protected')}</span>
                    </div>
                    {staffEmails.map((m) => (
                      <div key={m.id} className="py-2.5 flex items-center justify-between text-sm gap-2">
                        <div>
                          <p className="font-bold text-[#111B21]">{m.name}</p>
                          <p className="text-xs text-[#54656F]">{m.email}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveStaff(m)}
                          aria-label={tr('বাদ দিন', 'Remove')}
                          className="p-2 rounded-xl text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 6. Install, Share & 3-App QR Codes */}
            <div>
              <button
                type="button"
                onClick={() => toggleSection('apps')}
                aria-expanded={openSection === 'apps'}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F6F8F7] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#E8F5E9] text-[#075E54] flex items-center justify-center shrink-0">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-[#111B21] text-base">
                      {tr('অ্যাপ ইনস্টল, শেয়ার ও QR কোড', 'Install, Share & QR Codes')}
                    </p>
                    <p className="text-xs text-[#54656F] truncate">
                      {tr(
                        'কাস্টমার, রাইডার ও অ্যাডমিন — ৩টি আলাদা অ্যাপ',
                        'Customer, Rider & Admin — 3 separate apps'
                      )}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-5 h-5 text-[#54656F] shrink-0 transition-transform duration-200 ${
                    openSection === 'apps' ? 'rotate-180 text-[#075E54]' : ''
                  }`}
                />
              </button>

              {openSection === 'apps' && (
                <div className="px-4 sm:px-5 pb-5 pt-3 bg-[#FAFBFB] border-t border-slate-100">
                  <AppShareQRHub settings={settings} onToast={onToast} />
                </div>
              )}
            </div>
          </div>

          {/* Logout Action at Bottom */}
          {onRequestLogout && (
            <button
              type="button"
              onClick={onRequestLogout}
              className="w-full min-h-[54px] px-5 rounded-3xl bg-white hover:bg-red-50 border border-red-200 text-red-700 font-bold text-base flex items-center justify-between gap-3 transition-colors shadow-sm"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                  <LogOut className="w-5 h-5" />
                </div>
                <span>{tr('লগআউট', 'Log Out')}</span>
              </div>
              <span className="text-xs font-semibold text-red-500">
                {tr('সাইন আউট করুন', 'Sign out')}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
