import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Copy, Download, Share2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLanguage } from '../context/LanguageContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { getPortalUrl, isRunningInIframe, type AppPortal } from '../utils/appRoute';

interface PWAInstallButtonProps {
  portal?: AppPortal;
  variant?: 'card' | 'pill' | 'button';
  label?: string;
  className?: string;
  onToast?: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  portal = 'customer',
  variant = 'button',
  label,
  className = '',
  onToast,
}) => {
  const { isInstallable, isInstalled, inWrongStandalone, isIOS, install } = usePWAInstall(portal);
  const { tr } = useLanguage();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  useBodyScrollLock(showGuide);

  const portalLabel =
    portal === 'admin'
      ? tr('অ্যাডমিন অ্যাপ', 'Admin App')
      : portal === 'rider'
      ? tr('রাইডার অ্যাপ', 'Rider App')
      : tr('সবজিওয়ালা অ্যাপ', 'Sobjiwala App');

  const buttonText =
    label ||
    (portal === 'admin'
      ? tr('অ্যাডমিন অ্যাপ ইনস্টল', 'Install Admin App')
      : portal === 'rider'
      ? tr('রাইডার অ্যাপ ইনস্টল', 'Install Rider App')
      : tr('অ্যাপ ইনস্টল করুন', 'Install App'));

  const handleOpenInChrome = () => {
    const targetUrl = getPortalUrl(portal);
    const isAndroid = /android/i.test(window.navigator.userAgent);
    if (isAndroid) {
      const noScheme = targetUrl.replace(/^https?:\/\//i, '');
      const intentUrl = `intent://${noScheme}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(
        targetUrl
      )};end`;
      window.location.href = intentUrl;
      return;
    }
    setShowGuide(true);
  };

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div
          className={`rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center gap-2.5 text-sm font-bold text-emerald-800 ${className}`}
        >
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
          <span>{tr(`${portalLabel} ফোনে ইনস্টল করা আছে`, `${portalLabel} is installed`)}</span>
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (inWrongStandalone) {
      setShowGuide(true);
      return;
    }
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        onToast?.(tr(`${portalLabel} ইনস্টল হয়েছে!`, `${portalLabel} installed!`), 'success');
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    const url = getPortalUrl(portal);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onToast?.(tr('লিংক কপি হয়েছে! Chrome বা Safari-তে খুলুন।', 'Link copied! Open in Chrome or Safari.'), 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast?.(tr('লিংক কপি করা যায়নি।', 'Could not copy link.'), 'error');
    }
  };

  const inIframe = isRunningInIframe();

  const iconSrc =
    portal === 'admin'
      ? '/admin-192x192.png'
      : portal === 'rider'
      ? '/rider-192x192.png'
      : '/pwa-192x192.png';

  return (
    <>
      {inWrongStandalone && variant === 'card' ? (
        <div
          className={`rounded-3xl bg-amber-50 border border-amber-300 text-amber-950 p-4 space-y-3 ${className}`}
        >
          <div className="flex items-start gap-3">
            <img
              src={iconSrc}
              alt={portalLabel}
              className="w-11 h-11 rounded-2xl border border-amber-300 shrink-0"
            />
            <div className="min-w-0 space-y-0.5">
              <p className="font-bold text-sm leading-tight">
                {tr(`${portalLabel} এখনও আলাদাভাবে ইনস্টল হয়নি`, `${portalLabel} is not installed separately yet`)}
              </p>
              <p className="text-xs text-amber-900 leading-relaxed">
                {tr(
                  'এটি অন্য একটি অ্যাপের ভেতরে খুলে গেছে। আলাদা আইকনে ইনস্টল করতে নিচের বাটনে চাপ দিয়ে Chrome-এ খুলুন।',
                  'This opened inside another app window. Open it directly in Chrome to install as its own icon.'
                )}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleOpenInChrome}
              className="min-h-[42px] px-3 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              {tr('Chrome-এ খুলুন', 'Open in Chrome')}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[42px] px-3 rounded-2xl bg-white border border-amber-300 hover:bg-amber-100 text-amber-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              {copied ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" /> : <Copy className="w-4 h-4 shrink-0" />}
              {copied ? tr('কপি হয়েছে', 'Copied') : tr('লিংক কপি', 'Copy Link')}
            </button>
          </div>
        </div>
      ) : variant === 'card' ? (
        <div
          className={`rounded-3xl bg-gradient-to-r from-[#075E54] to-[#128C7E] text-white p-4 flex items-center justify-between gap-3 shadow-sm ${className}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={iconSrc}
              alt={portalLabel}
              className="w-12 h-12 rounded-2xl border border-white/30 shadow-sm shrink-0 bg-[#075E54]"
            />
            <div className="min-w-0">
              <p className="font-bold text-sm sm:text-base leading-tight truncate">{portalLabel}</p>
              <p className="text-xs text-white/85 mt-0.5 leading-snug">
                {tr('হোম স্ক্রিনে রাখুন, এক ক্লিকে খুলুন', 'Add to home screen for 1-tap access')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="min-h-[42px] px-4 rounded-2xl bg-[#DCF8C6] hover:bg-white text-[#075E54] font-bold text-xs sm:text-sm flex items-center gap-1.5 shrink-0 transition-colors active:scale-95"
          >
            <Download className="w-4 h-4 shrink-0" />
            {tr('ইনস্টল', 'Install')}
          </button>
        </div>
      ) : variant === 'pill' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`min-h-[36px] px-3.5 rounded-full bg-[#E8F5E9] hover:bg-[#DCF8C6] border border-[#128C7E]/30 text-[#075E54] font-bold text-xs flex items-center gap-1.5 transition-colors active:scale-95 ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{buttonText}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`min-h-[46px] px-4 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors active:scale-[0.99] ${className}`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{buttonText}</span>
        </button>
      )}

      {showGuide &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden animate-slide-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-[#075E54] text-white px-5 py-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={iconSrc}
                    alt={portalLabel}
                    className="w-10 h-10 rounded-xl border border-white/25 shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="font-bold text-base truncate">{buttonText}</h3>
                    <p className="text-xs text-white/80 truncate">{portalLabel}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label={tr('বন্ধ করুন', 'Close')}
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-sm text-[#111B21]">
                {inIframe && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs leading-relaxed">
                    {tr(
                      'এখন আপনি প্রিভিউ উইন্ডোর ভেতরে আছেন। এক ক্লিকে ইনস্টল করতে নিচের লিংক কপি করে ফোনের Chrome বা Safari ব্রাউজারে খুলুন।',
                      'You are viewing inside a preview frame. Copy the link below and open it directly in Chrome or Safari to install in one tap.'
                    )}
                  </div>
                )}

                {isIOS ? (
                  <div className="space-y-3">
                    <p className="font-bold text-[#075E54] flex items-center gap-2">
                      <Smartphone className="w-4 h-4" />
                      {tr('iPhone / iPad-এ ইনস্টল করার নিয়ম', 'How to install on iPhone / iPad')}
                    </p>
                    <ol className="space-y-2.5 text-[#111B21] list-decimal list-inside leading-relaxed">
                      <li>
                        {tr(
                          'Safari ব্রাউজারে নিচের ',
                          'Open this link in Safari and tap the '
                        )}
                        <strong className="inline-flex items-center gap-1">
                          <Share2 className="w-3.5 h-3.5 inline text-[#075E54]" />
                          {tr('Share', 'Share')}
                        </strong>
                        {tr(' বাটনে চাপ দিন।', ' button.')}
                      </li>
                      <li>
                        {tr('নিচে স্ক্রল করে ', 'Scroll down and tap ')}
                        <strong>{tr('“Add to Home Screen”', '“Add to Home Screen”')}</strong>
                        {tr(' সিলেক্ট করুন।', '.')}
                      </li>
                      <li>
                        {tr('উপরে ডানে ', 'Tap ')}
                        <strong>{tr('Add', 'Add')}</strong>
                        {tr(' চাপলেই হোম স্ক্রিনে অ্যাপ আইকন চলে আসবে।', ' to place the icon on your home screen.')}
                      </li>
                    </ol>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="font-bold text-[#075E54] flex items-center gap-2">
                      <Smartphone className="w-4 h-4" />
                      {tr('Android / Chrome-এ ইনস্টল করার নিয়ম', 'How to install on Android / Chrome')}
                    </p>
                    <ol className="space-y-2.5 text-[#111B21] list-decimal list-inside leading-relaxed">
                      {inIframe ? (
                        <li>
                          {tr('নিচের বাটন দিয়ে লিংক কপি করে সরাসরি ', 'Copy the link below and open it directly in ')}
                          <strong>Chrome</strong>
                          {tr(' ব্রাউজারে খুলুন।', '.')}
                        </li>
                      ) : (
                        <li>
                          {tr('আপনি এখন সরাসরি ', 'You are already in ')}
                          <strong>Chrome</strong>
                          {tr('-এ আছেন—কপি করার দরকার নেই।', '—no need to copy the link.')}
                        </li>
                      )}
                      <li>
                        {tr('এখন উপরে ডানদিকের ', 'Tap the top-right ')}
                        <strong>⋮</strong>
                        {tr(' মেনুতে চাপ দিন।', ' menu.')}
                      </li>
                      <li>
                        {tr('সেখান থেকে ', 'Choose ')}
                        <strong>{tr('“Install app”', '“Install app”')}</strong>
                        {tr(' অথবা ', ' or ')}
                        <strong>{tr('“Add to Home screen”', '“Add to Home screen”')}</strong>
                        {tr(' → ', ' → ')}
                        <strong>{tr('“Install” / “Add”', '“Install” / “Add”')}</strong>
                        {tr(' চাপলেই এই অ্যাপটি আলাদা আইকনসহ হোম স্ক্রিনে বসে যাবে।', ' to add this app to your home screen with its own icon.')}
                      </li>
                    </ol>
                    {!inIframe && (
                      <div className="rounded-xl bg-[#F6F8F7] border border-slate-200 px-3 py-2 text-xs text-[#54656F] leading-relaxed">
                        {tr(
                          'টিপস: “Install app” না দেখালে Chrome-এর পেজটি একবার রিলোড (↻) করুন অথবা “Add to Home screen” → “Create shortcut” চাপুন—তখনও আলাদা অ্যাপ আইকনে খুলবে।',
                          'Tip: If “Install app” does not appear, reload the page once (↻) or tap “Add to Home screen” → “Create shortcut”.'
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  {inIframe && (
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="flex-1 min-h-[46px] rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      {copied ? tr('কপি হয়েছে!', 'Copied!') : tr('অ্যাপ লিংক কপি করুন', 'Copy App Link')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowGuide(false)}
                    className={`${inIframe ? 'px-5' : 'w-full'} min-h-[46px] rounded-2xl ${
                      inIframe
                        ? 'bg-slate-100 hover:bg-slate-200 text-[#111B21]'
                        : 'bg-[#075E54] hover:bg-[#064e46] text-white'
                    } font-bold text-sm`}
                  >
                    {tr('বুঝেছি, বন্ধ করুন', 'Got it, Close')}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
