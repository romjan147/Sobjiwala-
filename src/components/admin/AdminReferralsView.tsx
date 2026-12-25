import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Eye,
  EyeOff,
  Gift,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import referralMigrationSql from '../../../supabase_phase3_referral_migration.sql?raw';
import {
  type AppUser,
  type ReferralRecord,
  type ReferralSettings,
  type ReferralStatus,
} from '../../types';
import { mapProfileRow, supabase } from '../../lib/supabase';
import { useLanguage } from '../../context/LanguageContext';

interface AdminReferralsViewProps {
  referralSettings: ReferralSettings;
  referrals: ReferralRecord[];
  schemaError: string;
  onRetry: () => void;
  onSettingsSaved: (next: ReferralSettings) => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

type AdminReferralTab = 'logs' | 'settings' | 'customers';

export const AdminReferralsView: React.FC<AdminReferralsViewProps> = ({
  referralSettings,
  referrals,
  schemaError,
  onRetry,
  onSettingsSaved,
  onBack,
  onToast,
}) => {
  const { tr, num, taka, time } = useLanguage();
  const [subTab, setSubTab] = useState<AdminReferralTab>('logs');

  // Settings form state
  const [draft, setDraft] = useState<ReferralSettings>({ ...referralSettings });
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setDraft({ ...referralSettings });
  }, [referralSettings]);

  // Logs filter/search/action state
  const [statusFilter, setStatusFilter] = useState<'all' | ReferralStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectModal, setRejectModal] = useState<{ record: ReferralRecord; reason: string } | null>(
    null
  );
  const [approveConfirm, setApproveConfirm] = useState<ReferralRecord | null>(null);

  // Per-customer visibility state
  const [customers, setCustomers] = useState<AppUser[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  useEffect(() => {
    if (subTab !== 'customers' || schemaError) return;
    let active = true;
    setLoadingCustomers(true);
    supabase
      .from('profiles')
      .select('*')
      .eq('role', 'customer')
      .order('created_at', { ascending: false })
      .limit(300)
      .then(({ data, error }) => {
        if (!active) return;
        if (!error && data) {
          setCustomers(data.map((r) => mapProfileRow(r as Record<string, unknown>)));
        }
        setLoadingCustomers(false);
      });
    return () => {
      active = false;
    };
  }, [subTab, schemaError]);

  const stats = useMemo(() => {
    const pending = referrals.filter((r) => r.status === 'pending').length;
    const rewarded = referrals.filter((r) => r.status === 'rewarded').length;
    const rejected = referrals.filter((r) => r.status === 'rejected').length;
    const totalPointsAwarded = referrals.reduce(
      (sum, r) => sum + (r.referrerPointsAwarded || 0) + (r.refereePointsAwarded || 0),
      0
    );
    return {
      total: referrals.length,
      pending,
      rewarded,
      rejected,
      totalPointsAwarded,
    };
  }, [referrals]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return referrals.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.referrerName.toLowerCase().includes(q) ||
        r.referrerPhone.toLowerCase().includes(q) ||
        r.refereeName.toLowerCase().includes(q) ||
        r.refereePhone.toLowerCase().includes(q) ||
        r.referralCode.toLowerCase().includes(q) ||
        r.qualifyingOrderNumber.toLowerCase().includes(q)
      );
    });
  }, [referrals, statusFilter, searchQuery]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.referralCode || '').toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const payload = {
        id: 'default',
        is_enabled: Boolean(draft.isEnabled),
        is_visible_to_customers: Boolean(draft.isVisibleToCustomers),
        referrer_points: Math.max(0, Math.min(10000, Math.floor(Number(draft.referrerPoints) || 0))),
        referee_bonus_enabled: Boolean(draft.refereeBonusEnabled),
        referee_points: Math.max(0, Math.min(10000, Math.floor(Number(draft.refereePoints) || 0))),
        min_order_amount: Math.max(0, Number(draft.minOrderAmount) || 0),
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('referral_settings').upsert(payload);
      if (error) throw error;
      onSettingsSaved({
        isEnabled: payload.is_enabled,
        isVisibleToCustomers: payload.is_visible_to_customers,
        referrerPoints: payload.referrer_points,
        refereeBonusEnabled: payload.referee_bonus_enabled,
        refereePoints: payload.referee_points,
        minOrderAmount: payload.min_order_amount,
        updatedAt: payload.updated_at,
      });
      onToast(
        tr('রেফারেল সেটিংস সেভ হয়েছে!', 'Referral settings saved!'),
        'success'
      );
    } catch (err) {
      onToast(
        (err as Error)?.message || tr('সেটিংস সেভ করা যায়নি।', 'Could not save settings.'),
        'error'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleApprove = async (record: ReferralRecord) => {
    setBusyId(record.id);
    try {
      const { data, error } = await supabase.rpc('admin_resolve_referral', {
        p_referral_id: record.id,
        p_action: 'approve',
        p_reason: '',
      });
      if (error) throw error;
      const res = data as { ok?: boolean; error?: string; already_rewarded?: boolean } | null;
      if (res && res.ok === false) {
        throw new Error(res.error || tr('অনুমোদন করা যায়নি', 'Could not approve'));
      }
      onToast(
        res?.already_rewarded
          ? tr('এই রেফারে আগেই পয়েন্ট দেওয়া হয়েছে।', 'Points were already awarded.')
          : tr('রেফার অনুমোদিত হয়েছে এবং পয়েন্ট যুক্ত করা হয়েছে!', 'Referral approved and points awarded!'),
        'success'
      );
      setApproveConfirm(null);
      onRetry();
    } catch (err) {
      onToast(
        (err as Error)?.message || tr('অনুমোদন করা যায়নি।', 'Could not approve referral.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectModal) return;
    const { record, reason } = rejectModal;
    setBusyId(record.id);
    try {
      const cleanReason =
        reason.trim() || tr('অ্যাডমিন কর্তৃক বাতিল করা হয়েছে', 'Rejected by admin');
      const { data, error } = await supabase.rpc('admin_resolve_referral', {
        p_referral_id: record.id,
        p_action: 'reject',
        p_reason: cleanReason,
      });
      if (error) throw error;
      const res = data as { ok?: boolean; error?: string } | null;
      if (res && res.ok === false) {
        throw new Error(res.error || tr('বাতিল করা যায়নি', 'Could not reject'));
      }
      onToast(
        tr('রেফারেলটি বাতিল করা হয়েছে।', 'Referral rejected.'),
        'info'
      );
      setRejectModal(null);
      onRetry();
    } catch (err) {
      onToast(
        (err as Error)?.message || tr('বাতিল করা যায়নি।', 'Could not reject referral.'),
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCustomerHidden = async (customer: AppUser) => {
    const nextHidden = !customer.referralHidden;
    setTogglingUserId(customer.id);
    try {
      const { error } = await supabase.rpc('admin_set_customer_referral_hidden', {
        p_user_id: customer.id,
        p_hidden: nextHidden,
      });
      if (error) throw error;
      setCustomers((prev) =>
        prev.map((c) => (c.id === customer.id ? { ...c, referralHidden: nextHidden } : c))
      );
      onToast(
        nextHidden
          ? tr(
              `${customer.name}-এর জন্য রেফারেল লুকানো হয়েছে।`,
              `Referral hidden for ${customer.name}.`
            )
          : tr(
              `${customer.name}-এর জন্য রেফারেল চালু করা হয়েছে।`,
              `Referral visible again for ${customer.name}.`
            ),
        'success'
      );
    } catch (err) {
      onToast(
        (err as Error)?.message || tr('পরিবর্তন করা যায়নি।', 'Could not update visibility.'),
        'error'
      );
    } finally {
      setTogglingUserId(null);
    }
  };

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(referralMigrationSql);
      onToast(
        tr(
          'SQL কপি হয়েছে — Supabase SQL Editor-এ পেস্ট করে Run করুন।',
          'SQL copied — paste and run in Supabase SQL Editor.'
        ),
        'success'
      );
    } catch {
      onToast(
        tr('কপি করা যায়নি, supabase_phase3_referral_migration.sql থেকে কপি করুন।', 'Copy from supabase_phase3_referral_migration.sql.'),
        'error'
      );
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
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] hover:bg-slate-50 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#111B21] flex items-center gap-2">
              <Gift className="w-6 h-6 text-[#075E54]" />
              {tr('রেফার ও আয় (Refer & Earn)', 'Refer & Earn')}
            </h1>
            <p className="text-xs text-[#54656F]">
              {tr(
                'রেফারেল পয়েন্ট, ন্যূনতম অর্ডার, লগ এবং কাস্টমার ভিজিবিলিটি পরিচালনা',
                'Configure referral rewards, minimum order, logs & visibility'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRetry}
          className="min-h-[42px] px-4 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-[#111B21] flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" />
          {tr('রিফ্রেশ', 'Refresh')}
        </button>
      </div>

      {/* Schema Migration Missing Banner */}
      {schemaError && (
        <div className="rounded-3xl bg-amber-50 border border-amber-300 p-5 space-y-3 text-amber-950">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-base font-bold">
                {tr(
                  'Supabase-এ রেফারেল টেবিল এখনও তৈরি করা হয়নি',
                  'Referral tables are not created in Supabase yet'
                )}
              </h2>
              <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
                {tr(
                  'নিচের বাটন থেকে SQL কপি করে Supabase Dashboard → SQL Editor → New Query-তে পেস্ট করে একবার Run করুন। এরপর "আবার চেক করুন"-এ চাপুন।',
                  'Copy the SQL below and run it once in Supabase Dashboard → SQL Editor → New Query, then tap Check Again.'
                )}
              </p>
              <p className="text-[11px] text-amber-800/80 font-mono">{schemaError}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copySql()}
              className="min-h-[44px] px-4 rounded-2xl bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs sm:text-sm flex items-center gap-2"
            >
              <Copy className="w-4 h-4" />
              {tr('SQL কোড কপি করুন', 'Copy SQL Migration')}
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] px-4 rounded-2xl bg-white border border-amber-300 text-amber-900 font-bold text-xs sm:text-sm flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              {tr('আবার চেক করুন', 'Check Again')}
            </button>
          </div>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5">
          <p className="text-[11px] text-[#54656F]">{tr('মোট রেফার', 'Total Referrals')}</p>
          <p className="text-xl font-extrabold text-[#111B21] tabular-nums">{num(stats.total)}</p>
        </div>
        <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-3.5">
          <p className="text-[11px] text-amber-800">{tr('অপেক্ষমাণ', 'Pending')}</p>
          <p className="text-xl font-extrabold text-amber-900 tabular-nums">{num(stats.pending)}</p>
        </div>
        <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-3.5">
          <p className="text-[11px] text-emerald-800">{tr('পয়েন্ট যুক্ত', 'Rewarded')}</p>
          <p className="text-xl font-extrabold text-emerald-900 tabular-nums">{num(stats.rewarded)}</p>
        </div>
        <div className="bg-rose-50/70 rounded-2xl border border-rose-200 p-3.5">
          <p className="text-[11px] text-rose-800">{tr('বাতিল', 'Rejected')}</p>
          <p className="text-xl font-extrabold text-rose-900 tabular-nums">{num(stats.rejected)}</p>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-violet-50/70 rounded-2xl border border-violet-200 p-3.5">
          <p className="text-[11px] text-violet-800">{tr('বিতরণকৃত পয়েন্ট', 'Points Given')}</p>
          <p className="text-xl font-extrabold text-violet-900 tabular-nums">
            {num(stats.totalPointsAwarded)}
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-white border border-slate-200">
        {(
          [
            { key: 'logs' as const, label: tr('রেফারেল লগ', 'Logs'), Icon: Clock },
            { key: 'settings' as const, label: tr('সেটিংস', 'Settings'), Icon: Settings },
            { key: 'customers' as const, label: tr('ভিজিবিলিটি', 'Visibility'), Icon: Users },
          ] as const
        ).map(({ key, label, Icon }) => {
          const active = subTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
                active
                  ? 'bg-[#075E54] text-white shadow-sm'
                  : 'text-[#54656F] hover:bg-[#F6F8F7] hover:text-[#111B21]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB: REFERRAL SETTINGS */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-3xl border border-slate-200 p-5 space-y-5"
        >
          {/* Toggle 1: Master ON/OFF */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-[#111B21]">
                {tr('রেফারেল প্রোগ্রাম চালু / বন্ধ', 'Enable Referral Program')}
              </h3>
              <p className="text-xs text-[#54656F]">
                {tr(
                  'বন্ধ থাকলে নতুন রেফারেল ও পয়েন্ট দেওয়া সাময়িকভাবে বন্ধ থাকবে।',
                  'When OFF, new referral attributions and automatic rewards pause.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDraft((d) => ({ ...d, isEnabled: !d.isEnabled }))}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                draft.isEnabled ? 'bg-[#075E54] text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {draft.isEnabled ? tr('চালু (ON)', 'ON') : tr('বন্ধ (OFF)', 'OFF')}
            </button>
          </div>

          {/* Toggle 2: Customer Panel Visibility */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-[#111B21] flex items-center gap-1.5">
                {draft.isVisibleToCustomers ? (
                  <Eye className="w-4 h-4 text-[#075E54]" />
                ) : (
                  <EyeOff className="w-4 h-4 text-slate-500" />
                )}
                {tr('কাস্টমার অ্যাপে রেফারেল দেখান (Visible)', 'Customer Visibility')}
              </h3>
              <p className="text-xs text-[#54656F]">
                {tr(
                  'ইনভিজিবল করলে সব কাস্টমারের অ্যাপ থেকে রেফারেল মেনু ও পেজ লুকিয়ে যাবে।',
                  'When Invisible, the Refer & Earn page and menus are hidden from customers.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setDraft((d) => ({ ...d, isVisibleToCustomers: !d.isVisibleToCustomers }))
              }
              className={`min-h-[40px] px-4 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                draft.isVisibleToCustomers
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-700 text-white'
              }`}
            >
              {draft.isVisibleToCustomers
                ? tr('ভিজিবল', 'Visible')
                : tr('ইনভিজিবল', 'Invisible')}
            </button>
          </div>

          {/* Numeric Reward Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-bold text-[#111B21]">
                {tr('রেফারকারীর পয়েন্ট (প্রতি সফল রেফার)', 'Referrer Reward Points')}
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={draft.referrerPoints}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, referrerPoints: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 text-base font-bold tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-bold text-[#111B21]">
                {tr('ন্যূনতম অর্ডার ভ্যালু (৳)', 'Minimum First Order Amount (৳)')}
              </label>
              <input
                type="number"
                min={0}
                value={draft.minOrderAmount}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, minOrderAmount: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full min-h-[48px] px-4 rounded-2xl border border-slate-300 text-base font-bold tabular-nums"
              />
            </div>
          </div>

          {/* Referee Bonus Toggle + Points */}
          <div className="rounded-2xl bg-[#F6F8F7] border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-[#111B21]">
                  {tr('নতুন কাস্টমার বোনাস পয়েন্ট', 'New Customer Welcome Bonus')}
                </p>
                <p className="text-xs text-[#54656F]">
                  {tr(
                    'চালু থাকলে যিনি রেফারেল লিংকে যুক্ত হবেন তিনিও পয়েন্ট পাবেন।',
                    'When ON, the invited friend also receives bonus points.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({ ...d, refereeBonusEnabled: !d.refereeBonusEnabled }))
                }
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 ${
                  draft.refereeBonusEnabled
                    ? 'bg-[#128C7E] text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {draft.refereeBonusEnabled ? tr('চালু', 'ON') : tr('বন্ধ', 'OFF')}
              </button>
            </div>
            {draft.refereeBonusEnabled && (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#54656F]">
                  {tr('নতুন কাস্টমারের বোনাস পয়েন্ট', 'Invited Friend Bonus Points')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={draft.refereePoints}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      refereePoints: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full sm:w-52 min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-base font-bold tabular-nums"
                />
              </div>
            )}
          </div>

          {/* Live Terms Preview */}
          <div className="rounded-2xl bg-[#E8F5E9] border border-[#128C7E]/25 p-4 space-y-1">
            <p className="text-xs font-bold text-[#075E54]">
              {tr('কাস্টমার অ্যাপে যেভাবে শর্ত দেখাবে (লাইভ প্রিভিউ)', 'Customer Terms Live Preview')}
            </p>
            <p className="text-xs sm:text-sm text-[#111B21] leading-relaxed">
              {tr(
                `নতুন কাস্টমার যদি আপনার রেফারেল লিংক বা কোড ব্যবহার করে রেজিস্ট্রেশন করেন এবং কমপক্ষে ${taka(draft.minOrderAmount)} টাকার প্রথম বাজার/অর্ডার সফলভাবে ডেলিভারি (Delivered) হয়, তবেই আপনি ${num(draft.referrerPoints)} রেফারেল পয়েন্ট পাবেন।${
                  draft.refereeBonusEnabled && draft.refereePoints > 0
                    ? ` এবং নতুন কাস্টমারও পাবেন ${num(draft.refereePoints)} বোনাস পয়েন্ট।`
                    : ''
                }`,
                `When a new customer joins with your referral link/code and completes their first delivered order worth at least ${taka(draft.minOrderAmount)}, you will receive ${num(draft.referrerPoints)} points.${
                  draft.refereeBonusEnabled && draft.refereePoints > 0
                    ? ` Your friend also gets ${num(draft.refereePoints)} bonus points.`
                    : ''
                }`
              )}
            </p>
          </div>

          <button
            type="submit"
            disabled={savingSettings || Boolean(schemaError)}
            className="w-full sm:w-auto min-h-[48px] px-7 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingSettings
              ? tr('সেভ হচ্ছে...', 'Saving...')
              : tr('সেটিংস সেভ করুন', 'Save Referral Settings')}
          </button>
        </form>
      )}

      {/* SUB-TAB: REFERRAL LOGS */}
      {subTab === 'logs' && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr(
                  'নাম, মোবাইল নম্বর, কোড বা অর্ডার নম্বর খুঁজুন...',
                  'Search name, phone, code or order #...'
                )}
                className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl bg-white border border-slate-200 text-sm"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { key: 'all' as const, label: `${tr('সব', 'All')} (${num(stats.total)})` },
                  { key: 'pending' as const, label: `${tr('অপেক্ষমাণ', 'Pending')} (${num(stats.pending)})` },
                  { key: 'rewarded' as const, label: `${tr('সফল', 'Rewarded')} (${num(stats.rewarded)})` },
                  { key: 'rejected' as const, label: `${tr('বাতিল', 'Rejected')} (${num(stats.rejected)})` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setStatusFilter(chip.key)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition-colors ${
                    statusFilter === chip.key
                      ? 'bg-[#075E54] text-white border-[#075E54]'
                      : 'bg-white text-[#54656F] border-slate-200'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center text-sm text-[#54656F]">
              {tr('কোনো রেফারেল লগ পাওয়া যায়নি।', 'No referral logs found.')}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLogs.map((r) => {
                const badge =
                  r.status === 'rewarded'
                    ? {
                        label: tr('পয়েন্ট যুক্ত', 'Rewarded'),
                        cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
                        Icon: CheckCircle2,
                      }
                    : r.status === 'rejected'
                    ? {
                        label: tr('বাতিল', 'Rejected'),
                        cls: 'bg-rose-50 text-rose-800 border-rose-200',
                        Icon: XCircle,
                      }
                    : {
                        label: tr('অপেক্ষমাণ', 'Pending'),
                        cls: 'bg-amber-50 text-amber-800 border-amber-200',
                        Icon: Clock,
                      };
                const BadgeIcon = badge.Icon;
                const sameDevice =
                  Boolean(r.deviceId && r.referrerDeviceId && r.deviceId === r.referrerDeviceId);
                return (
                  <div
                    key={r.id}
                    className="bg-white rounded-3xl border border-slate-200 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-extrabold px-2 py-0.5 rounded-lg bg-[#E8F5E9] text-[#075E54] tracking-wider">
                            {r.referralCode}
                          </span>
                          <span className="text-xs text-[#54656F]">{time(r.createdAt)}</span>
                        </div>
                        <p className="text-sm font-bold text-[#111B21]">
                          {r.referrerName || tr('রেফারকারী', 'Referrer')}{' '}
                          <span className="font-normal text-[#54656F]">→</span>{' '}
                          {r.refereeName || tr('নতুন কাস্টমার', 'New Customer')}
                        </p>
                        <p className="text-xs text-[#54656F] tabular-nums">
                          {tr('রেফারকারী:', 'Referrer:')} {r.referrerPhone || '—'} ·{' '}
                          {tr('নতুন:', 'Invited:')} {r.refereePhone || '—'}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-bold shrink-0 ${badge.cls}`}
                      >
                        <BadgeIcon className="w-3.5 h-3.5" />
                        {badge.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-[#F6F8F7] rounded-2xl p-3">
                      <div>
                        <p className="text-[#54656F]">{tr('অর্ডার নম্বর', 'Order #')}</p>
                        <p className="font-bold text-[#111B21] tabular-nums">
                          {r.qualifyingOrderNumber || tr('এখনও হয়নি', 'Not delivered yet')}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#54656F]">{tr('অর্ডার ভ্যালু', 'Order Value')}</p>
                        <p className="font-bold text-[#111B21] tabular-nums">
                          {r.orderAmount > 0 ? taka(r.orderAmount) : '—'}
                        </p>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <p className="text-[#54656F]">{tr('প্রদত্ত পয়েন্ট', 'Points Awarded')}</p>
                        <p className="font-extrabold text-[#075E54] tabular-nums flex items-center gap-1">
                          <Coins className="w-3.5 h-3.5 text-amber-500" />
                          {r.status === 'rewarded'
                            ? `${num(r.referrerPointsAwarded)}${
                                r.refereePointsAwarded > 0
                                  ? ` + ${num(r.refereePointsAwarded)}`
                                  : ''
                              }`
                            : tr('দেওয়া হয়নি', 'Pending / None')}
                        </p>
                      </div>
                    </div>

                    {sameDevice && (
                      <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        {tr(
                          'সতর্কতা: রেফারকারী ও নতুন কাস্টমারের ডিভাইস আইডি একই!',
                          'Warning: Same device fingerprint detected!'
                        )}
                      </div>
                    )}

                    {r.rejectionReason && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5">
                        {tr('কারণ:', 'Reason:')} {r.rejectionReason}
                      </p>
                    )}

                    {r.status !== 'rewarded' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => setApproveConfirm(r)}
                          className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {tr('ম্যানুয়ালি অ্যাপ্রুভ ও পয়েন্ট দিন', 'Approve & Award')}
                        </button>
                        {r.status === 'pending' && (
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => setRejectModal({ record: r, reason: '' })}
                            className="min-h-[40px] px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <XCircle className="w-4 h-4" />
                            {tr('রিজেক্ট করুন', 'Reject')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB: PER-CUSTOMER VISIBILITY */}
      {subTab === 'customers' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#111B21]">
              {tr('কাস্টমারভিত্তিক রেফারেল ভিজিবিলিটি', 'Per-Customer Referral Visibility')}
            </h3>
            <p className="text-xs text-[#54656F]">
              {tr(
                'চাইলে নির্দিষ্ট কোনো কাস্টমারের জন্য রেফারেল অপশন লুকিয়ে (Invisible) বা চালু (Visible) রাখতে পারবেন।',
                'Hide or show the Refer & Earn feature for individual customers.'
              )}
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#54656F] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder={tr('কাস্টমারের নাম, মোবাইল বা কোড...', 'Search customer name, phone or code...')}
              className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl bg-[#F6F8F7] border border-slate-200 text-sm"
            />
          </div>

          {loadingCustomers ? (
            <p className="text-sm text-[#54656F] text-center py-6">
              {tr('কাস্টমার তালিকা লোড হচ্ছে...', 'Loading customers...')}
            </p>
          ) : filteredCustomers.length === 0 ? (
            <p className="text-sm text-[#54656F] text-center py-6">
              {tr('কোনো কাস্টমার পাওয়া যায়নি।', 'No customers found.')}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredCustomers.map((c) => {
                const isHidden = Boolean(c.referralHidden);
                return (
                  <div
                    key={c.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#111B21] truncate">{c.name}</p>
                      <p className="text-xs text-[#54656F] tabular-nums">
                        {c.phone || '—'}{' '}
                        {c.referralCode ? `· ${c.referralCode}` : ''} ·{' '}
                        {num(c.loyaltyPoints ?? 0)} {tr('পয়েন্ট', 'pts')}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={togglingUserId === c.id}
                      onClick={() => void handleToggleCustomerHidden(c)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-50 ${
                        isHidden
                          ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          : 'bg-[#E8F5E9] text-[#075E54] hover:bg-[#DCF8C6]'
                      }`}
                    >
                      {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {isHidden ? tr('ইনভিজিবল', 'Invisible') : tr('ভিজিবল', 'Visible')}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Approve Confirmation Modal */}
      {approveConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setApproveConfirm(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-[#111B21]">
              {tr('রেফারেল অনুমোদন নিশ্চিত করুন', 'Confirm Manual Approval')}
            </h3>
            <p className="text-sm text-[#54656F] leading-relaxed">
              {tr(
                `${approveConfirm.referrerName || 'রেফারকারী'}-কে +${num(draft.referrerPoints)} পয়েন্ট${
                  draft.refereeBonusEnabled && draft.refereePoints > 0
                    ? ` এবং ${approveConfirm.refereeName || 'নতুন কাস্টমার'}-কে +${num(draft.refereePoints)} পয়েন্ট`
                    : ''
                } প্রদান করা হবে।`,
                `This will award +${num(draft.referrerPoints)} points to ${approveConfirm.referrerName || 'referrer'}${
                  draft.refereeBonusEnabled && draft.refereePoints > 0
                    ? ` and +${num(draft.refereePoints)} points to ${approveConfirm.refereeName || 'referee'}`
                    : ''
                }.`
              )}
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setApproveConfirm(null)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 text-[#111B21] font-bold text-sm"
              >
                {tr('না', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === approveConfirm.id}
                onClick={() => void handleApprove(approveConfirm)}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm disabled:opacity-50"
              >
                {tr('হ্যাঁ, পয়েন্ট দিন', 'Yes, Award Points')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModal && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setRejectModal(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-[#111B21]">
              {tr('রেফারেল বাতিল (Reject) করুন', 'Reject Referral')}
            </h3>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#54656F]">
                {tr('বাতিলের কারণ (কাস্টমার দেখবে)', 'Reason (shown to customer)')}
              </label>
              <textarea
                rows={3}
                value={rejectModal.reason}
                onChange={(e) =>
                  setRejectModal((m) => (m ? { ...m, reason: e.target.value } : null))
                }
                placeholder={tr(
                  'যেমন: সন্দেহজনক রেফারেল / একই পরিবারের একাধিক অ্যাকাউন্ট',
                  'e.g., Suspicious referral / duplicate account'
                )}
                className="w-full p-3 rounded-2xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 text-[#111B21] font-bold text-sm"
              >
                {tr('ফিরে যান', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === rejectModal.record.id}
                onClick={() => void handleReject()}
                className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm disabled:opacity-50"
              >
                {tr('বাতিল নিশ্চিত করুন', 'Confirm Reject')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
