import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Shield, Truck, Undo2, X } from 'lucide-react';
import { DEFAULT_POLICIES, type PoliciesConfig, type PolicyKey } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

interface PoliciesModalProps {
  policies?: PoliciesConfig;
  initialKey?: PolicyKey;
  onClose: () => void;
}

const TABS: Array<{
  key: PolicyKey;
  labelBn: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'terms', labelBn: 'শর্তাবলী', labelEn: 'Terms', icon: FileText },
  { key: 'privacy', labelBn: 'প্রাইভেসি', labelEn: 'Privacy', icon: Shield },
  { key: 'refund', labelBn: 'রিফান্ড', labelEn: 'Refund', icon: Undo2 },
  { key: 'delivery', labelBn: 'ডেলিভারি', labelEn: 'Delivery', icon: Truck },
];

export const PoliciesModal: React.FC<PoliciesModalProps> = ({
  policies,
  initialKey = 'terms',
  onClose,
}) => {
  const { tr, time } = useLanguage();
  const [activeKey, setActiveKey] = useState<PolicyKey>(initialKey);
  useBodyScrollLock(true);

  const doc = policies?.[activeKey] || DEFAULT_POLICIES[activeKey];

  const modal = (
    <div
      className="fixed inset-0 z-[130] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[86vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 bg-[#F6F8F7]">
          <h3 className="text-lg font-bold text-[#111B21] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#075E54] shrink-0" />
            {tr('শর্তাবলী ও নীতিমালা', 'Terms & Policies')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('বন্ধ করুন', 'Close')}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-white border border-slate-200 text-[#111B21] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 pt-3 pb-2 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {TABS.map(({ key, labelBn, labelEn, icon: Icon }) => {
            const active = activeKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveKey(key)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#075E54] text-white'
                    : 'bg-[#F6F8F7] text-[#54656F] border border-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {tr(labelBn, labelEn)}
              </button>
            );
          })}
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-3">
          <div className="space-y-1">
            <h4 className="text-base font-bold text-[#075E54]">
              {tr(doc.titleBn, doc.titleEn)}
            </h4>
            {doc.updatedAt && (
              <p className="text-[11px] font-semibold text-[#54656F]">
                {tr('সর্বশেষ আপডেট:', 'Last updated:')} {time(doc.updatedAt)}
              </p>
            )}
          </div>
          <div className="p-4 rounded-2xl bg-[#F6F8F7] border border-slate-200 text-sm text-[#111B21] leading-relaxed whitespace-pre-line">
            {tr(doc.contentBn, doc.contentEn)}
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[46px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm"
          >
            {tr('বুঝেছি, বন্ধ করুন', 'Got it, Close')}
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
