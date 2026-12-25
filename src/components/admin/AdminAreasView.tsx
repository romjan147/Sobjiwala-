import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  MapPin,
  Percent,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type { AreaZone, AreasConfig, ShopSettings } from '../../types';
import { buildAreasPayload, supabase } from '../../lib/supabase';
import { matchAreaByAddress, normalizeAddressText } from '../../utils/pricing';
import { useLanguage } from '../../context/LanguageContext';

interface AdminAreasViewProps {
  settings: ShopSettings;
  onSettingsChange: (next: ShopSettings) => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: string;
  sampleAddress: string;
}

export const AdminAreasView: React.FC<AdminAreasViewProps> = ({
  settings,
  onSettingsChange,
  onBack,
  onToast,
}) => {
  const { tr, num } = useLanguage();
  const [config, setConfig] = useState<AreasConfig>(() => ({
    areas: (settings.areasConfig?.areas || []).map((a) => ({ ...a })),
    userAreaMap: { ...(settings.areasConfig?.userAreaMap || {}) },
    allowUnassignedDiscount: Boolean(settings.areasConfig?.allowUnassignedDiscount),
  }));
  const [newAreaName, setNewAreaName] = useState('');
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filterAreaId, setFilterAreaId] = useState<'all' | 'unassigned' | string>('all');
  const [customerSearch, setCustomerSearch] = useState('');

  useEffect(() => {
    setConfig({
      areas: (settings.areasConfig?.areas || []).map((a) => ({ ...a })),
      userAreaMap: { ...(settings.areasConfig?.userAreaMap || {}) },
      allowUnassignedDiscount: Boolean(settings.areasConfig?.allowUnassignedDiscount),
    });
  }, [settings.areasConfig]);

  const loadCustomers = async () => {
    setLoadingCustomers(true);
    try {
      const [{ data: profs }, { data: addrs }] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, name, phone, email, role')
          .order('created_at', { ascending: false })
          .limit(500),
        supabase
          .from('addresses')
          .select('user_id, address_text, is_default')
          .limit(1000),
      ]);

      const addrMap = new Map<string, string>();
      (addrs || []).forEach((row) => {
        const uid = String(row.user_id ?? '');
        const txt = String(row.address_text ?? '').trim();
        if (!uid || !txt) return;
        if (!addrMap.has(uid) || row.is_default) {
          addrMap.set(uid, txt);
        }
      });

      const list: CustomerRow[] = (profs || [])
        .filter((p) => String(p.role || 'customer') === 'customer')
        .map((p) => ({
          id: String(p.id ?? ''),
          name: String(p.name ?? 'কাস্টমার'),
          phone: String(p.phone ?? ''),
          email: String(p.email ?? ''),
          role: String(p.role ?? 'customer'),
          sampleAddress: addrMap.get(String(p.id ?? '')) || '',
        }));
      setCustomers(list);
    } catch {
      onToast(
        tr('কাস্টমার তালিকা লোড করা যায়নি।', 'Could not load customer list.'),
        'error'
      );
    } finally {
      setLoadingCustomers(false);
    }
  };

  useEffect(() => {
    void loadCustomers();
  }, []);

  const persistConfig = async (nextConfig: AreasConfig, successMsg?: string) => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from('settings')
        .upsert(buildAreasPayload(nextConfig));
      if (error) throw error;
      setConfig(nextConfig);
      onSettingsChange({ ...settings, areasConfig: nextConfig });
      if (successMsg) onToast(successMsg, 'success');
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('এলাকা সেটিংস সেভ করা যায়নি।', 'Could not save area settings.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newAreaName.trim().slice(0, 60);
    if (clean.length < 2) {
      onToast(
        tr('এলাকার নাম লিখুন (যেমন: উত্তরা সেক্টর-৪)।', 'Enter an area name.'),
        'error'
      );
      return;
    }
    const exists = config.areas.some(
      (a) => normalizeAddressText(a.name) === normalizeAddressText(clean)
    );
    if (exists) {
      onToast(
        tr('এই এলাকাটি ইতিমধ্যেই তালিকায় আছে।', 'This area already exists.'),
        'info'
      );
      return;
    }
    const nextArea: AreaZone = {
      id: `area_${Date.now()}`,
      name: clean,
      discountEnabled: true,
    };
    const nextConfig: AreasConfig = {
      ...config,
      areas: [...config.areas, nextArea],
    };
    setNewAreaName('');
    await persistConfig(
      nextConfig,
      tr(`"${clean}" এলাকা যোগ করা হয়েছে!`, `Area "${clean}" added!`)
    );
  };

  const handleToggleAreaDiscount = async (areaId: string) => {
    const nextConfig: AreasConfig = {
      ...config,
      areas: config.areas.map((a) =>
        a.id === areaId ? { ...a, discountEnabled: !a.discountEnabled } : a
      ),
    };
    await persistConfig(
      nextConfig,
      tr('এলাকার ডিসকাউন্ট অবস্থা আপডেট হয়েছে।', 'Area discount updated.')
    );
  };

  const handleRenameArea = (areaId: string, name: string) => {
    setConfig((prev) => ({
      ...prev,
      areas: prev.areas.map((a) => (a.id === areaId ? { ...a, name } : a)),
    }));
  };

  const handleDeleteArea = async (area: AreaZone) => {
    const nextMap: Record<string, string> = {};
    for (const [uid, aid] of Object.entries(config.userAreaMap || {})) {
      if (aid !== area.id) nextMap[uid] = aid;
    }
    const nextConfig: AreasConfig = {
      ...config,
      areas: config.areas.filter((a) => a.id !== area.id),
      userAreaMap: nextMap,
    };
    if (filterAreaId === area.id) setFilterAreaId('all');
    await persistConfig(
      nextConfig,
      tr(`"${area.name}" মুছে ফেলা হয়েছে।`, `Deleted "${area.name}".`)
    );
  };

  const handleToggleUnassignedDiscount = async () => {
    const nextConfig: AreasConfig = {
      ...config,
      allowUnassignedDiscount: !config.allowUnassignedDiscount,
    };
    await persistConfig(
      nextConfig,
      nextConfig.allowUnassignedDiscount
        ? tr(
            'এলাকা-বিহীন কাস্টমাররাও এখন ডিসকাউন্ট পাবেন।',
            'Unassigned customers will now see discounts.'
          )
        : tr(
            'শুধু নির্বাচিত এলাকার কাস্টমাররাই ডিসকাউন্ট পাবেন।',
            'Only assigned area customers will see discounts.'
          )
    );
  };

  const handleAssignCustomer = async (userId: string, areaId: string) => {
    const nextMap = { ...(config.userAreaMap || {}) };
    if (!areaId) {
      delete nextMap[userId];
    } else {
      nextMap[userId] = areaId;
    }
    const nextConfig: AreasConfig = { ...config, userAreaMap: nextMap };
    await persistConfig(
      nextConfig,
      tr('কাস্টমারের এলাকা আপডেট হয়েছে।', 'Customer area updated.')
    );
  };

  const handleAutoGroupByAddress = async () => {
    if (config.areas.length === 0) {
      onToast(
        tr('প্রথমে কমপক্ষে একটি এলাকা যোগ করুন।', 'Add at least one area first.'),
        'error'
      );
      return;
    }
    let matchedCount = 0;
    const nextMap = { ...(config.userAreaMap || {}) };
    for (const c of customers) {
      if (!c.sampleAddress) continue;
      const found = matchAreaByAddress(c.sampleAddress, config.areas);
      if (found && nextMap[c.id] !== found.id) {
        nextMap[c.id] = found.id;
        matchedCount++;
      }
    }
    if (matchedCount === 0) {
      onToast(
        tr(
          'নতুন করে ঠিকানার সাথে কোনো এলাকা মিল পাওয়া যায়নি।',
          'No new customers matched existing area names.'
        ),
        'info'
      );
      return;
    }
    await persistConfig(
      { ...config, userAreaMap: nextMap },
      tr(
        `${num(matchedCount)} জন কাস্টমারকে ঠিকানা অনুযায়ী গ্রুপে যুক্ত করা হয়েছে!`,
        `Auto-grouped ${num(matchedCount)} customer(s) by address!`
      )
    );
  };

  const areaCustomerCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    let unassigned = 0;
    const validIds = new Set(config.areas.map((a) => a.id));
    for (const c of customers) {
      const aid = config.userAreaMap?.[c.id];
      if (aid && validIds.has(aid)) {
        counts[aid] = (counts[aid] || 0) + 1;
      } else {
        unassigned++;
      }
    }
    return { counts, unassigned };
  }, [customers, config.areas, config.userAreaMap]);

  const filteredCustomers = useMemo(() => {
    const validIds = new Set(config.areas.map((a) => a.id));
    const q = customerSearch.trim().toLowerCase();
    return customers.filter((c) => {
      const aid = config.userAreaMap?.[c.id];
      const assignedValid = aid && validIds.has(aid) ? aid : '';
      if (filterAreaId === 'unassigned' && assignedValid) return false;
      if (filterAreaId !== 'all' && filterAreaId !== 'unassigned' && assignedValid !== filterAreaId) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.sampleAddress.toLowerCase().includes(q)
      );
    });
  }, [customers, config.areas, config.userAreaMap, filterAreaId, customerSearch]);

  return (
    <div className="space-y-5 pb-16 max-w-4xl mx-auto animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label={tr('পিছনে যান', 'Go back')}
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-xl sm:text-2xl font-bold text-[#111B21] flex items-center gap-2">
              <MapPin className="w-6 h-6 text-[#075E54] shrink-0" />
              {tr('এলাকা ও টার্গেটেড ডিসকাউন্ট', 'Areas & Targeted Discounts')}
            </h2>
            <p className="text-xs text-[#54656F] leading-snug">
              {tr(
                'কোন এলাকায় ডিসকাউন্ট চালু বা বন্ধ থাকবে এবং কোন কাস্টমার কোন এলাকায় থাকবেন তা নির্ধারণ করুন।',
                'Control which residential zones see discounts and assign customers to areas.'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() =>
            persistConfig(
              {
                ...config,
                areas: config.areas
                  .map((a) => ({ ...a, name: a.name.trim() }))
                  .filter((a) => a.name.length > 0),
              },
              tr('সব এলাকার পরিবর্তন সেভ হয়েছে!', 'All area changes saved!')
            )
          }
          className="min-h-[42px] px-4 rounded-xl bg-[#075E54] hover:bg-[#064e46] text-white text-sm font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {tr('সেভ করুন', 'Save')}
        </button>
      </div>

      {/* Add new area form */}
      <form
        onSubmit={handleAddArea}
        className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3"
      >
        <label className="text-sm font-bold text-[#111B21] block">
          {tr('নতুন এলাকা / মহল্লা যোগ করুন', 'Add New Area / Zone')}
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={newAreaName}
            onChange={(e) => setNewAreaName(e.target.value)}
            maxLength={60}
            placeholder={tr('যেমন: গ্রিন মডেল টাউন, উত্তরা সেক্টর-৪', 'e.g., Green Model Town, Uttara Sector-4')}
            className="flex-1 min-h-[46px] px-4 rounded-2xl border border-slate-300 text-sm focus:border-[#128C7E]"
          />
          <button
            type="submit"
            disabled={saving}
            className="min-h-[46px] px-5 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {tr('এলাকা যোগ করুন', 'Add Area')}
          </button>
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#111B21]">
              {tr(
                'এলাকা-বিহীন (Unassigned) কাস্টমারদের ডিসকাউন্ট',
                'Discount for unassigned customers'
              )}
            </p>
            <p className="text-[11px] text-[#54656F]">
              {config.areas.length === 0
                ? tr(
                    'এখনও কোনো এলাকা তৈরি হয়নি, তাই সবাই গ্লোবাল ডিসকাউন্ট পাবেন।',
                    'No areas defined yet, so all customers see global discounts.'
                  )
                : config.allowUnassignedDiscount
                ? tr(
                    'চালু — যেসব কাস্টমার এখনও এলাকা বাছাই করেননি তারাও ছাড় পাবেন।',
                    'ON — customers without an area still receive discounts.'
                  )
                : tr(
                    'বন্ধ — শুধু ডিসকাউন্ট-চালু এলাকার কাস্টমাররাই ছাড় পাবেন।',
                    'OFF — only customers in discount-enabled areas see discounts.'
                  )}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleToggleUnassignedDiscount}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              config.allowUnassignedDiscount
                ? 'bg-[#075E54] text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {config.allowUnassignedDiscount ? tr('চালু (ON)', 'ON') : tr('বন্ধ (OFF)', 'OFF')}
          </button>
        </div>
      </form>

      {/* Areas List */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#111B21] flex items-center gap-2">
            <Percent className="w-4 h-4 text-rose-600" />
            {tr('এলাকাভিত্তিক ডিসকাউন্ট কন্ট্রোল', 'Per-Area Discount Control')} ({num(config.areas.length)})
          </h3>
        </div>

        {config.areas.length === 0 ? (
          <p className="text-sm text-[#54656F] text-center py-6 bg-[#F6F8F7] rounded-2xl">
            {tr(
              'কোনো এলাকা যোগ করা হয়নি। উপরে এলাকার নাম লিখে যোগ করুন।',
              'No areas added yet. Enter an area name above to get started.'
            )}
          </p>
        ) : (
          <div className="space-y-2.5">
            {config.areas.map((area) => {
              const count = areaCustomerCounts.counts[area.id] || 0;
              return (
                <div
                  key={area.id}
                  className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    area.discountEnabled
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <input
                      type="text"
                      value={area.name}
                      onChange={(e) => handleRenameArea(area.id, e.target.value)}
                      className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-bold text-[#111B21]"
                    />
                    <span className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-[#54656F] whitespace-nowrap shrink-0 tabular-nums">
                      {tr(`${num(count)} জন`, `${num(count)}`)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleToggleAreaDiscount(area.id)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1 whitespace-nowrap ${
                        area.discountEnabled
                          ? 'bg-rose-600 text-white'
                          : 'bg-slate-300 text-slate-800'
                      }`}
                    >
                      {area.discountEnabled && <Check className="w-3.5 h-3.5" />}
                      {area.discountEnabled
                        ? tr('ডিসকাউন্ট চালু', 'Discount ON')
                        : tr('ডিসকাউন্ট বন্ধ', 'Discount OFF')}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDeleteArea(area)}
                      aria-label={tr('এলাকা মুছুন', 'Delete area')}
                      className="min-w-[38px] min-h-[38px] rounded-xl bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Customer Grouping & Assignment */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#111B21] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#075E54]" />
              {tr('কাস্টমারদের এলাকা গ্রুপ', 'Customer Area Groups')} ({num(customers.length)})
            </h3>
            <p className="text-xs text-[#54656F]">
              {tr(
                'ঠিকানা অনুযায়ী অটো-গ্রুপ করুন অথবা যেকোনো কাস্টমারকে ম্যানুয়ালি এলাকা বদলে দিন।',
                'Auto-group by saved address or manually assign any customer to an area.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving || config.areas.length === 0}
              onClick={handleAutoGroupByAddress}
              className="min-h-[38px] px-3 rounded-xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {tr('ঠিকানা দেখে অটো-গ্রুপ', 'Auto-Group')}
            </button>
            <button
              type="button"
              onClick={() => void loadCustomers()}
              aria-label={tr('রিফ্রেশ', 'Refresh')}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] flex items-center justify-center"
            >
              <RefreshCw className={`w-4 h-4 ${loadingCustomers ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filter chips */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setFilterAreaId('all')}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 ${
              filterAreaId === 'all'
                ? 'bg-[#075E54] text-white'
                : 'bg-[#F6F8F7] text-[#54656F] border border-slate-200'
            }`}
          >
            {tr('সবাই', 'All')} ({num(customers.length)})
          </button>
          <button
            type="button"
            onClick={() => setFilterAreaId('unassigned')}
            className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 ${
              filterAreaId === 'unassigned'
                ? 'bg-amber-600 text-white'
                : 'bg-[#F6F8F7] text-[#54656F] border border-slate-200'
            }`}
          >
            {tr('এলাকা নেই', 'Unassigned')} ({num(areaCustomerCounts.unassigned)})
          </button>
          {config.areas.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setFilterAreaId(a.id)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 ${
                filterAreaId === a.id
                  ? 'bg-[#128C7E] text-white'
                  : 'bg-[#F6F8F7] text-[#54656F] border border-slate-200'
              }`}
            >
              {a.name} ({num(areaCustomerCounts.counts[a.id] || 0)})
            </button>
          ))}
        </div>

        <input
          type="text"
          value={customerSearch}
          onChange={(e) => setCustomerSearch(e.target.value)}
          placeholder={tr('নাম, মোবাইল বা ঠিকানা দিয়ে খুঁজুন...', 'Search by name, phone or address...')}
          className="w-full min-h-[42px] px-4 rounded-2xl border border-slate-300 text-sm"
        />

        {loadingCustomers ? (
          <p className="text-sm text-[#54656F] text-center py-6">
            {tr('লোড হচ্ছে...', 'Loading customers...')}
          </p>
        ) : filteredCustomers.length === 0 ? (
          <p className="text-sm text-[#54656F] text-center py-6 bg-[#F6F8F7] rounded-2xl">
            {tr('কোনো কাস্টমার পাওয়া যায়নি।', 'No customers found.')}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredCustomers.map((c) => {
              const currentAreaId = config.userAreaMap?.[c.id] || '';
              return (
                <div
                  key={c.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-[#111B21] truncate">{c.name}</p>
                    <p className="text-xs text-[#54656F] tabular-nums">{c.phone || c.email}</p>
                    {c.sampleAddress && (
                      <p className="text-[11px] text-[#54656F] line-clamp-1 mt-0.5">
                        {c.sampleAddress}
                      </p>
                    )}
                  </div>
                  <select
                    disabled={saving || config.areas.length === 0}
                    value={currentAreaId}
                    onChange={(e) => void handleAssignCustomer(c.id, e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#111B21] shrink-0 sm:w-52"
                  >
                    <option value="">{tr('— এলাকা নির্বাচন করুন —', '— Unassigned —')}</option>
                    {config.areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.discountEnabled ? tr('ছাড় চালু', 'Disc ON') : tr('বন্ধ', 'OFF')})
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
