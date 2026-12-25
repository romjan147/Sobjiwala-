import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, MessageCircle, Phone, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { buildWhatsAppLink } from '../utils/bengali';

export interface CallTarget {
  name: string;
  phone: string;
  whatsapp?: string;
  message?: string;
  roleLabel?: string;
}

interface CallOptionsModalProps {
  target: CallTarget;
  onClose: () => void;
}

export const CallOptionsModal: React.FC<CallOptionsModalProps> = ({ target, onClose }) => {
  const { tr } = useLanguage();
  const [copied, setCopied] = useState(false);

  useBodyScrollLock(true);

  const telHref = `tel:${target.phone}`;
  const waHref = buildWhatsAppLink(
    target.whatsapp || target.phone,
    target.message || tr('আসসালামু আলাইকুম, কথা বলতে চাই।', 'Assalamu Alaikum, I would like to speak with you.')
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(target.phone);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[75] bg-black/55 flex items-start justify-center p-4 pt-12 sm:pt-20 overflow-y-auto overscroll-contain"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="call-options-title"
        className="w-full max-w-sm bg-white rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-100 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#E8F5E9] text-[#075E54] flex items-center justify-center shrink-0">
              <Phone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="call-options-title" className="text-lg font-bold text-[#111B21] leading-snug truncate">
                {tr('কীভাবে কল করতে চান?', 'How would you like to call?')}
              </h3>
              <p className="text-xs text-[#54656F] truncate">
                {target.roleLabel ? `${target.roleLabel} · ` : ''}
                {target.name}
              </p>
              <p className="text-xs font-semibold text-[#075E54] tabular-nums mt-0.5">
                {target.phone}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('বন্ধ করুন', 'Close')}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {/* Option 1: Cellular Phone Call */}
          <a
            href={telHref}
            onClick={onClose}
            className="w-full min-h-[58px] px-4 py-3 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white flex items-center gap-3.5 transition-colors shadow-sm"
          >
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Phone className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1 text-left">
              <p className="text-[15px] font-bold leading-tight">
                {tr('ফোনে কল করুন', 'Phone Call')}
              </p>
              <p className="text-xs text-white/80 leading-tight mt-0.5">
                {tr('সিম নেটওয়ার্কে সরাসরি কল', 'Direct cellular network call')}
              </p>
            </div>
          </a>

          {/* Option 2: WhatsApp Call / Chat */}
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onClose}
            className="w-full min-h-[58px] px-4 py-3 rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] border border-[#128C7E]/25 text-[#075E54] flex items-center gap-3.5 transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-[#25D366] text-white flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1 text-left">
              <p className="text-[15px] font-bold leading-tight">
                {tr('হোয়াটসঅ্যাপে কল / চ্যাট', 'WhatsApp Call / Chat')}
              </p>
              <p className="text-xs text-[#075E54]/80 leading-tight mt-0.5">
                {tr('হোয়াটসঅ্যাপ খুলে কল বা মেসেজ করুন', 'Open WhatsApp to call or message')}
              </p>
            </div>
          </a>

          {/* Option 3: Copy Number */}
          <button
            type="button"
            onClick={handleCopy}
            className="w-full min-h-[44px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#111B21] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-700" />
                <span className="text-emerald-700">{tr('নম্বর কপি হয়েছে!', 'Number copied!')}</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#54656F]" />
                <span>{tr('নম্বর কপি করুন', 'Copy Number')}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
