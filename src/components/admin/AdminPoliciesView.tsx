import React, { useEffect, useState } from 'react';
import { ArrowLeft, FileText, Save, Shield, Truck, Undo2 } from 'lucide-react';
import {
  DEFAULT_POLICIES,
  type PoliciesConfig,
  type PolicyKey,
  type ShopSettings,
} from '../../types';
import { buildPoliciesPayload, supabase } from '../../lib/supabase';
import { useLanguage } from '../../context/LanguageContext';

interface AdminPoliciesViewProps {
  settings: ShopSettings;
  onSettingsChange: (next: ShopSettings) => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const POLICY_TABS: Array<{
  key: PolicyKey;
  labelBn: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'terms', labelBn: 'শর্তাবলী', labelEn: 'Terms', icon: FileText },
  { key: 'privacy', labelBn: 'প্রাইভেসি', labelEn: 'Privacy', icon: Shield },
  { key: 'refund', labelBn: 'রিটার্ন / রিফান্ড', labelEn: 'Refund', icon: Undo2 },
  { key: 'delivery', labelBn: 'ডেলিভারি পলিসি', labelEn: 'Delivery', icon: Truck },
];

export const AdminPoliciesView: React.FC<AdminPoliciesViewProps> = ({
  settings,
  onSettingsChange,
  onBack,
  onToast,
}) => {
  const { tr, time } = useLanguage();
  const [activeKey, setActiveKey] = useState<PolicyKey>('terms');
  const [draft, setDraft] = useState<PoliciesConfig>(() => ({
    terms: { ...(settings.policies?.terms || DEFAULT_POLICIES.terms) },
    privacy: { ...(settings.policies?.privacy || DEFAULT_POLICIES.privacy) },
    refund: { ...(settings.policies?.refund || DEFAULT_POLICIES.refund) },
    delivery: { ...(settings.policies?.delivery || DEFAULT_POLICIES.delivery) },
  }));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft({
      terms: { ...(settings.policies?.terms || DEFAULT_POLICIES.terms) },
      privacy: { ...(settings.policies?.privacy || DEFAULT_POLICIES.privacy) },
      refund: { ...(settings.policies?.refund || DEFAULT_POLICIES.refund) },
      delivery: { ...(settings.policies?.delivery || DEFAULT_POLICIES.delivery) },
    });
  }, [settings.policies]);

  const current = draft[activeKey];

  const updateCurrent = (patch: Partial<PoliciesConfig[PolicyKey]>) => {
    setDraft((prev) => ({
      ...prev,
      [activeKey]: {
        ...prev[activeKey],
        ...patch,
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const nextPolicies: PoliciesConfig = {
        ...draft,
        [activeKey]: {
          titleBn: current.titleBn.trim() || DEFAULT_POLICIES[activeKey].titleBn,
          titleEn: current.titleEn.trim() || DEFAULT_POLICIES[activeKey].titleEn,
          contentBn: current.contentBn.trim(),
          contentEn: current.contentEn.trim(),
          updatedAt: nowIso,
        },
      };
      const { error } = await supabase
        .from('settings')
        .upsert(buildPoliciesPayload(nextPolicies));
      if (error) throw error;
      setDraft(nextPolicies);
      onSettingsChange({ ...settings, policies: nextPolicies });
      onToast(
        tr('পলিসি সফলভাবে আপডেট করা হয়েছে!', 'Policy updated successfully!'),
        'success'
      );
    } catch (error) {
      onToast(
        (error as Error)?.message ||
          tr('পলিসি সেভ করা যায়নি।', 'Could not save policy.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 pb-16 max-w-3xl mx-auto animate-fade-in">
      <div className="flex items-center gap-3">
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
            <FileText className="w-6 h-6 text-[#075E54] shrink-0" />
            {tr('শর্তাবলী ও নীতিমালা', 'Terms & Policies')}
          </h2>
          <p className="text-xs text-[#54656F]">
            {tr(
              'এখান থেকে আপডেট করলে কাস্টমার অ্যাপে সাথে সাথেই নতুন নীতিমালা ও তারিখ দেখাবে।',
              'Edits appear immediately in the Customer App with the updated date.'
            )}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {POLICY_TABS.map(({ key, labelBn, labelEn, icon: Icon }) => {
          const active = activeKey === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveKey(key)}
              className={`min-h-[46px] px-3 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors ${
                active
                  ? 'bg-[#075E54] text-white border-[#075E54]'
                  : 'bg-white text-[#54656F] border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tr(labelBn, labelEn)}</span>
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <h3 className="text-base font-bold text-[#075E54]">
            {tr(current.titleBn, current.titleEn)}
          </h3>
          {current.updatedAt && (
            <span className="text-[11px] font-semibold text-[#54656F]">
              {tr('সর্বশেষ আপডেট:', 'Last updated:')} {time(current.updatedAt)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#111B21]">
              {tr('শিরোনাম (বাংলা)', 'Title (Bangla)')}
            </label>
            <input
              type="text"
              value={current.titleBn}
              onChange={(e) => updateCurrent({ titleBn: e.target.value })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-[#111B21]">
              {tr('শিরোনাম (ইংরেজি)', 'Title (English)')}
            </label>
            <input
              type="text"
              value={current.titleEn}
              onChange={(e) => updateCurrent({ titleEn: e.target.value })}
              className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-[#111B21]">
            {tr('বিস্তারিত লেখা (বাংলা)', 'Content (Bangla)')}
          </label>
          <textarea
            rows={6}
            value={current.contentBn}
            onChange={(e) => updateCurrent({ contentBn: e.target.value })}
            className="w-full p-3.5 rounded-2xl border border-slate-300 text-sm leading-relaxed"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-[#111B21]">
            {tr('বিস্তারিত লেখা (ইংরেজি)', 'Content (English)')}
          </label>
          <textarea
            rows={5}
            value={current.contentEn}
            onChange={(e) => updateCurrent({ contentEn: e.target.value })}
            className="w-full p-3.5 rounded-2xl border border-slate-300 text-sm leading-relaxed"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[50px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? tr('সেভ হচ্ছে...', 'Saving...') : tr('এই পলিসি সেভ করুন', 'Save This Policy')}
        </button>
      </form>
    </div>
  );
};
