import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { LogOut, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

interface LogoutConfirmModalProps {
  roleLabel?: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export const LogoutConfirmModal: React.FC<LogoutConfirmModalProps> = ({
  roleLabel,
  onConfirm,
  onClose,
}) => {
  const { tr } = useLanguage();
  const [busy, setBusy] = useState(false);

  useBodyScrollLock(true);

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] bg-black/55 flex items-start justify-center p-4 pt-10 sm:pt-20 overflow-y-auto overscroll-contain"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="logout-confirm-title"
        className="w-full max-w-sm bg-white rounded-3xl p-6 space-y-4 shadow-2xl border border-slate-100 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <LogOut className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="logout-confirm-title" className="text-lg font-bold text-[#111B21] leading-snug">
                {tr('লগআউট করবেন?', 'Log out now?')}
              </h3>
              {roleLabel && (
                <p className="text-xs font-semibold text-[#54656F] truncate">{roleLabel}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={tr('বন্ধ করুন', 'Close')}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] flex items-center justify-center shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-[#54656F] leading-relaxed">
          {tr(
            'আপনি কি নিশ্চিত লগআউট করতে চান? লগআউট করলে পুনরায় প্রবেশের জন্য আবার লগইন করতে হবে।',
            'Are you sure you want to log out? You will need to sign in again to access your account.'
          )}
        </p>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[46px] px-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-semibold text-sm transition-colors disabled:opacity-60"
          >
            {tr('না, থাকুন', 'No, Stay')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className="min-h-[46px] px-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm transition-colors disabled:opacity-60"
          >
            {busy ? tr('লগআউট হচ্ছে...', 'Logging out...') : tr('হ্যাঁ, লগআউট', 'Yes, Log Out')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
