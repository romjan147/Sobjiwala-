import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Link2,
  MessageCircle,
  Printer,
  QrCode,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBasket,
  Truck,
  X,
} from 'lucide-react';
import type { ShopSettings } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { PWAInstallButton } from './PWAInstallButton';
import {
  getDefaultPublicBaseUrl,
  getPortalUrl,
  isDevPreviewOrigin,
  normalizeBaseUrl,
  savePublicBaseUrl,
  type AppPortal,
} from '../utils/appRoute';

interface AppShareQRHubProps {
  settings: ShopSettings;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  compact?: boolean;
}

interface PortalMeta {
  key: AppPortal;
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  badgeBn: string;
  badgeEn: string;
  color: string;
  lightBg: string;
  iconSrc: string;
  Icon: React.FC<{ className?: string }>;
}

const PORTAL_ITEMS: PortalMeta[] = [
  {
    key: 'customer',
    titleBn: 'কাস্টমার অ্যাপ',
    titleEn: 'Customer App',
    subtitleBn: 'পাবলিকের সাথে শেয়ার করুন — স্ক্যান করেই বাজার অর্ডার করবে',
    subtitleEn: 'Share publicly — customers scan and order groceries instantly',
    badgeBn: 'পাবলিক লিংক',
    badgeEn: 'Public Link',
    color: '#075E54',
    lightBg: 'bg-[#E8F5E9]',
    iconSrc: '/pwa-192x192.png',
    Icon: ShoppingBasket,
  },
  {
    key: 'rider',
    titleBn: 'রাইডার অ্যাপ',
    titleEn: 'Rider App',
    subtitleBn: 'শুধু ডেলিভারি রাইডারদের পাঠান — আলাদা রাইডার আইকনে ইনস্টল হবে',
    subtitleEn: 'Send only to delivery riders — installs with its own Rider icon',
    badgeBn: 'শুধু রাইডার',
    badgeEn: 'Riders Only',
    color: '#128C7E',
    lightBg: 'bg-teal-50',
    iconSrc: '/rider-192x192.png',
    Icon: Truck,
  },
  {
    key: 'admin',
    titleBn: 'অ্যাডমিন অ্যাপ',
    titleEn: 'Admin App',
    subtitleBn: 'দোকানদার ও কর্মচারীদের জন্য — মেমো প্রিন্ট ও অর্ডার পরিচালনা',
    subtitleEn: 'For shop owner & staff — manage orders & print thermal memos',
    badgeBn: 'গোপন রাখুন',
    badgeEn: 'Keep Private',
    color: '#0B3D38',
    lightBg: 'bg-slate-100',
    iconSrc: '/admin-192x192.png',
    Icon: ShieldCheck,
  },
];

async function buildBrandedPosterDataUrl(params: {
  qrDataUrl: string;
  shopName: string;
  title: string;
  subtitle: string;
  phone: string;
  url: string;
  headerColor: string;
}): Promise<string> {
  const { qrDataUrl, shopName, title, subtitle, phone, url, headerColor } = params;
  const width = 900;
  const height = 1180;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return qrDataUrl;

  // White card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle emerald border
  ctx.strokeStyle = headerColor;
  ctx.lineWidth = 14;
  ctx.strokeRect(20, 20, width - 40, height - 40);

  // Top Header Band
  ctx.fillStyle = headerColor;
  ctx.fillRect(20, 20, width - 40, 250);

  ctx.fillStyle = '#DCF8C6';
  ctx.font = 'bold 34px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, width / 2, 108);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 62px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText(shopName, width / 2, 196);

  ctx.fillStyle = '#E8F5E9';
  ctx.font = '500 28px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText(subtitle, width / 2, 246);

  // Load QR image
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('QR image load failed'));
    img.src = qrDataUrl;
  });

  // QR Box Frame
  const qrSize = 540;
  const qrX = (width - qrSize) / 2;
  const qrY = 325;
  ctx.fillStyle = '#F6F8F7';
  ctx.strokeStyle = '#D1E7DD';
  ctx.lineWidth = 4;
  ctx.fillRect(qrX - 30, qrY - 30, qrSize + 60, qrSize + 60);
  ctx.strokeRect(qrX - 30, qrY - 30, qrSize + 60, qrSize + 60);
  ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

  // Instructions
  ctx.fillStyle = '#111B21';
  ctx.font = 'bold 36px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText('ফোনের ক্যামেরা দিয়ে QR কোড স্ক্যান করুন', width / 2, 965);

  ctx.fillStyle = '#54656F';
  ctx.font = '500 25px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  ctx.fillText('অ্যাপ ওপেন করে এক ক্লিকে ইনস্টল ও অর্ডার করুন', width / 2, 1015);

  if (phone) {
    ctx.fillStyle = headerColor;
    ctx.font = 'bold 32px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
    ctx.fillText(`কল / হোয়াটসঅ্যাপ: ${phone}`, width / 2, 1075);
  }

  ctx.fillStyle = '#64748B';
  ctx.font = '500 20px sans-serif';
  const shortUrl = url.length > 62 ? `${url.slice(0, 59)}...` : url;
  ctx.fillText(shortUrl, width / 2, 1124);

  return canvas.toDataURL('image/png');
}

function triggerDownload(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export const AppShareQRHub: React.FC<AppShareQRHubProps> = ({ settings, onToast }) => {
  const { tr, shopNameText } = useLanguage();
  const [baseUrlInput, setBaseUrlInput] = useState(() => getDefaultPublicBaseUrl());
  const [savedNotice, setSavedNotice] = useState(false);
  const [qrMap, setQrMap] = useState<Record<AppPortal, string>>({
    customer: '',
    rider: '',
    admin: '',
  });
  const [copiedKey, setCopiedKey] = useState<AppPortal | null>(null);
  const [activePoster, setActivePoster] = useState<PortalMeta | null>(null);
  const [posterBusy, setPosterBusy] = useState<AppPortal | null>(null);

  const normalizedBase = useMemo(() => normalizeBaseUrl(baseUrlInput), [baseUrlInput]);
  const isDevLink = useMemo(() => isDevPreviewOrigin(normalizedBase), [normalizedBase]);

  const urls = useMemo<Record<AppPortal, string>>(
    () => ({
      customer: getPortalUrl('customer', normalizedBase),
      rider: getPortalUrl('rider', normalizedBase),
      admin: getPortalUrl('admin', normalizedBase),
    }),
    [normalizedBase]
  );

  useEffect(() => {
    if (!activePoster) return;
    const handleAfterPrint = () => setActivePoster(null);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, [activePoster]);

  useEffect(() => {
    let active = true;
    const generateAll = async () => {
      const next: Record<AppPortal, string> = { customer: '', rider: '', admin: '' };
      for (const item of PORTAL_ITEMS) {
        try {
          next[item.key] = await QRCode.toDataURL(urls[item.key], {
            width: 520,
            margin: 2,
            errorCorrectionLevel: 'H',
            color: {
              dark: item.color,
              light: '#FFFFFF',
            },
          });
        } catch {
          next[item.key] = '';
        }
      }
      if (active) setQrMap(next);
    };
    generateAll();
    return () => {
      active = false;
    };
  }, [urls]);

  const handleSaveBaseUrl = () => {
    const clean = normalizeBaseUrl(baseUrlInput);
    setBaseUrlInput(clean);
    savePublicBaseUrl(clean);
    setSavedNotice(true);
    onToast(tr('পাবলিক লিংক সেভ ও QR আপডেট হয়েছে!', 'Public link saved and QR codes updated!'), 'success');
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleResetBaseUrl = () => {
    const origin = window.location.origin.replace(/\/+$/, '');
    savePublicBaseUrl('');
    setBaseUrlInput(origin);
    onToast(tr('ডিফল্ট লিংকে ফেরত আনা হয়েছে।', 'Reset to default link.'), 'info');
  };

  const handleCopy = async (portal: AppPortal) => {
    try {
      await navigator.clipboard.writeText(urls[portal]);
      setCopiedKey(portal);
      onToast(tr('লিংক কপি হয়েছে!', 'Link copied!'), 'success');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast(tr('লিংক কপি করা যায়নি।', 'Could not copy link.'), 'error');
    }
  };

  const handleShare = async (item: PortalMeta) => {
    const shop = shopNameText(settings.shopName);
    const shareText =
      item.key === 'customer'
        ? tr(
            `🥬 ${shop}-এ এখন ঘরে বসেই তাজা সবজি ও বাজার অর্ডার করুন!\nলিংক খুলে এক ক্লিকে অ্যাপটি ফোনে ইনস্টল করে নিন:\n${urls.customer}`,
            `🥬 Order fresh groceries from ${shop}!\nOpen the link and install the app in one tap:\n${urls.customer}`
          )
        : item.key === 'rider'
        ? tr(
            `🛵 ${shop} রাইডার অ্যাপ লিংক:\n${urls.rider}\nখুলে ফোনে ইনস্টল করে নিন।`,
            `🛵 ${shop} Rider App link:\n${urls.rider}\nOpen and install on your phone.`
          )
        : `${shop} Admin App:\n${urls.admin}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${shop} — ${tr(item.titleBn, item.titleEn)}`,
          text: shareText,
          url: urls[item.key],
        });
        return;
      } catch {
        // User cancelled or share unsupported — fallback to WhatsApp
      }
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPoster = async (item: PortalMeta) => {
    const qrDataUrl = qrMap[item.key];
    if (!qrDataUrl) return;
    setPosterBusy(item.key);
    try {
      const shop = shopNameText(settings.shopName);
      const posterUrl = await buildBrandedPosterDataUrl({
        qrDataUrl,
        shopName: shop,
        title: tr(item.titleBn, item.titleEn),
        subtitle:
          item.key === 'customer'
            ? tr('তাজা সবজি, মাছ ও মাংস অর্ডার করুন ঘরে বসেই', 'Fresh groceries delivered to your door')
            : item.key === 'rider'
            ? tr('ডেলিভারি রাইডার লগইন ও রুট অ্যাপ', 'Delivery Rider App')
            : tr('দোকানদার ও কর্মচারী অ্যাডমিন প্যানেল', 'Shop Admin Panel'),
        phone: settings.phone || settings.whatsapp || '',
        url: urls[item.key],
        headerColor: item.color,
      });
      triggerDownload(posterUrl, `sobjiwala-${item.key}-qr-poster.png`);
      onToast(tr('QR পোস্টার ডাউনলোড হয়েছে!', 'QR poster downloaded!'), 'success');
    } catch {
      triggerDownload(qrDataUrl, `sobjiwala-${item.key}-qr.png`);
      onToast(tr('QR কোড ডাউনলোড হয়েছে!', 'QR code downloaded!'), 'success');
    } finally {
      setPosterBusy(null);
    }
  };

  const handlePrintPoster = (item: PortalMeta) => {
    setActivePoster(item);
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#E8F5E9] border border-[#128C7E]/30 px-4 py-3 text-xs text-[#075E54] leading-relaxed">
        <strong>{tr('৩টি আলাদা অ্যাপ, ১টি মূল প্রজেক্ট:', '3 Separate Apps, 1 Project:')}</strong>{' '}
        {tr(
          'প্রতিটি লিংকে শুধু ওই জনের আলাদা লগইন, আলাদা নাম ও আলাদা আইকন থাকবে। মূল প্রজেক্টে যেকোনো আপডেট করলেই ৩টি লিংকেই একসাথে আপডেট হয়ে যাবে।',
          'Each link shows only its own login, name, and icon. Any update you make in your main project updates all 3 links automatically.'
        )}
      </div>

      {/* Editable Public Base URL */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-[#111B21] flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[#075E54]" />
              {tr('পাবলিক শেয়ার লিংক (ডোমেইন)', 'Public Share Link (Domain)')}
            </p>
            <p className="text-xs text-[#54656F] mt-0.5 leading-relaxed">
              {tr(
                'Publish / Share করা পাবলিক লিংক (বা নিজস্ব ডোমেইন) এখানে বসালে সব QR কোড ওই লিংকে তৈরি হবে।',
                'Enter your published public link (or custom domain) so all QR codes point to it.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetBaseUrl}
            title={tr('ডিফল্ট লিংকে ফেরত যান', 'Reset to default')}
            className="min-w-[36px] min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-[#54656F] flex items-center justify-center shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={baseUrlInput}
            onChange={(e) => setBaseUrlInput(e.target.value)}
            placeholder="https://your-shop-link.com"
            className="flex-1 min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-[#FAFBFB] text-sm text-[#111B21]"
          />
          <button
            type="button"
            onClick={handleSaveBaseUrl}
            className="min-h-[44px] px-5 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-1.5 shrink-0"
          >
            {savedNotice ? <CheckCircle2 className="w-4 h-4" /> : <QrCode className="w-4 h-4" />}
            {savedNotice ? tr('আপডেট হয়েছে', 'Saved') : tr('QR আপডেট করুন', 'Update QR')}
          </button>
        </div>

        {isDevLink && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-950 leading-relaxed">
            {tr(
              'টিপস: এটি এখন ডেভ প্রিভিউ লিংক। কাস্টমারদের QR পোস্টার প্রিন্ট বা শেয়ার করার আগে নিচের চ্যাট বা উপরের Publish/Share বাটন থেকে পাবলিক লিংক নিয়ে এখানে বসান।',
              'Tip: This is currently a dev preview URL. Before printing/sharing customer QR posters, publish/share the app and paste the public URL above.'
            )}
          </div>
        )}
      </div>

      {/* 3 Separate Apps Cards */}
      <div className="space-y-3.5">
        {PORTAL_ITEMS.map((item) => {
          const Icon = item.Icon;
          const qrUrl = qrMap[item.key];
          const targetUrl = urls[item.key];
          return (
            <div
              key={item.key}
              className="rounded-3xl bg-white border border-slate-200 overflow-hidden shadow-sm"
            >
              {/* Card Header */}
              <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={item.iconSrc}
                    alt={tr(item.titleBn, item.titleEn)}
                    className="w-11 h-11 rounded-2xl border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-bold text-[#111B21] text-base flex items-center gap-1.5">
                        <Icon className="w-4 h-4 text-[#075E54]" />
                        {tr(item.titleBn, item.titleEn)}
                      </h4>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-lg ${
                          item.key === 'customer'
                            ? 'bg-emerald-50 text-emerald-800'
                            : item.key === 'rider'
                            ? 'bg-teal-50 text-teal-800'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {tr(item.badgeBn, item.badgeEn)}
                      </span>
                    </div>
                    <p className="text-xs text-[#54656F] mt-0.5 leading-snug">
                      {tr(item.subtitleBn, item.subtitleEn)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Card Body: QR + Actions */}
              <div className="p-4 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-40 h-40 rounded-2xl bg-white border-2 border-slate-200 p-2 flex items-center justify-center shrink-0">
                  {qrUrl ? (
                    <img
                      src={qrUrl}
                      alt={`${tr(item.titleBn, item.titleEn)} QR`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <QrCode className="w-10 h-10 text-slate-300 animate-pulse" />
                  )}
                </div>

                <div className="flex-1 w-full space-y-2.5 min-w-0">
                  <div className="rounded-xl bg-[#F6F8F7] border border-slate-200 px-3 py-2 text-xs text-[#111B21] font-mono break-all">
                    {targetUrl}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(item.key)}
                      className="min-h-[42px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      {copiedKey === item.key ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      {copiedKey === item.key ? tr('কপি হয়েছে', 'Copied') : tr('লিংক কপি', 'Copy Link')}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShare(item)}
                      className="min-h-[42px] px-3 rounded-xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4" />
                      {tr('শেয়ার করুন', 'Share')}
                    </button>

                    <button
                      type="button"
                      disabled={!qrUrl || posterBusy === item.key}
                      onClick={() => handleDownloadPoster(item)}
                      className="min-h-[42px] px-3 rounded-xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Download className="w-4 h-4" />
                      {item.key === 'customer'
                        ? tr('QR পোস্টার', 'QR Poster')
                        : tr('QR ডাউনলোড', 'Download QR')}
                    </button>

                    <button
                      type="button"
                      disabled={!qrUrl}
                      onClick={() => handlePrintPoster(item)}
                      className="min-h-[42px] px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-[#111B21] font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Printer className="w-4 h-4" />
                      {tr('QR প্রিন্ট', 'Print QR')}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <PWAInstallButton
                      portal={item.key}
                      variant="pill"
                      label={tr('এই ফোনে ইনস্টল', 'Install on this phone')}
                      onToast={onToast}
                    />
                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 rounded-full bg-white border border-slate-200 hover:bg-slate-50 text-[#54656F] font-semibold text-xs inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {tr('লিংক খুলুন', 'Open')}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hidden Printable QR Poster Sheet */}
      {activePoster &&
        qrMap[activePoster.key] &&
        createPortal(
          <div id="qr-poster-print-area" className="hidden print:block">
            <div className="qr-poster-sheet">
              <div className="qr-poster-header">
                <p className="qr-poster-kicker">{tr(activePoster.titleBn, activePoster.titleEn)}</p>
                <h1 className="qr-poster-shop">{shopNameText(settings.shopName)}</h1>
                <p className="qr-poster-sub">
                  {activePoster.key === 'customer'
                    ? tr('তাজা সবজি, মাছ ও মাংস অর্ডার করুন ঘরে বসেই', 'Order fresh groceries online')
                    : tr(activePoster.subtitleBn, activePoster.subtitleEn)}
                </p>
              </div>
              <div className="qr-poster-box">
                <img src={qrMap[activePoster.key]} alt="QR Code" className="qr-poster-img" />
              </div>
              <p className="qr-poster-cta">
                {tr('ফোনের ক্যামেরা দিয়ে QR কোড স্ক্যান করুন', 'Scan with your phone camera')}
              </p>
              <p className="qr-poster-note">
                {tr('অ্যাপ খুলে এক ক্লিকে ইনস্টল ও অর্ডার করুন', 'Open the link to install & order')}
              </p>
              {(settings.phone || settings.whatsapp) && (
                <p className="qr-poster-phone">
                  {tr('কল / হোয়াটসঅ্যাপ:', 'Call / WhatsApp:')} {settings.phone || settings.whatsapp}
                </p>
              )}
              <p className="qr-poster-url">{urls[activePoster.key]}</p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

interface CustomerShareQRModalProps {
  settings: ShopSettings;
  onClose: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const CustomerShareQRModal: React.FC<CustomerShareQRModalProps> = ({
  settings,
  onClose,
  onToast,
}) => {
  const { tr, shopNameText } = useLanguage();
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useBodyScrollLock(true);

  const shareUrl = useMemo(() => getPortalUrl('customer'), []);
  const shop = shopNameText(settings.shopName);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 440,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#075E54', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [shareUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onToast(tr('দোকানের লিংক কপি হয়েছে!', 'Shop link copied!'), 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast(tr('কপি করা যায়নি।', 'Could not copy.'), 'error');
    }
  };

  const handleShare = async () => {
    const text = tr(
      `🥬 ${shop}-এ ঘরে বসেই তাজা সবজি ও বাজার অর্ডার করুন!\nলিংক:\n${shareUrl}`,
      `🥬 Order fresh groceries from ${shop}!\nLink:\n${shareUrl}`
    );
    if (navigator.share) {
      try {
        await navigator.share({ title: shop, text, url: shareUrl });
        return;
      } catch {
        // Fallback to WhatsApp
      }
    }
    const link = document.createElement('a');
    link.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#075E54] text-white px-5 py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-5 h-5 text-[#DCF8C6]" />
            <h3 className="font-bold text-base">{tr('বন্ধুদের সাথে শেয়ার করুন', 'Share with Friends')}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('বন্ধ করুন', 'Close')}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4 text-center">
          <p className="text-sm text-[#54656F] leading-relaxed">
            {tr(
              `${shop}-এর এই QR কোড স্ক্যান করে বা লিংক পাঠিয়ে প্রতিবেশী ও বন্ধুদের অর্ডার করার সুযোগ দিন।`,
              `Scan this QR code or share the link so friends and neighbors can order from ${shop}.`
            )}
          </p>

          <div className="w-56 h-56 rounded-3xl border-2 border-[#075E54]/20 bg-white p-3 shadow-sm flex items-center justify-center">
            {qrUrl ? (
              <img src={qrUrl} alt={`${shop} QR`} className="w-full h-full object-contain" />
            ) : (
              <QrCode className="w-12 h-12 text-slate-300 animate-pulse" />
            )}
          </div>

          <div className="w-full grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[46px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-bold text-sm flex items-center justify-center gap-1.5"
            >
              {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              {copied ? tr('কপি হয়েছে', 'Copied') : tr('লিংক কপি', 'Copy Link')}
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="min-h-[46px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-1.5"
            >
              <MessageCircle className="w-4 h-4" />
              {tr('শেয়ার করুন', 'Share')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface AdminShareQRModalProps {
  settings: ShopSettings;
  onClose: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AdminShareQRModal: React.FC<AdminShareQRModalProps> = ({
  settings,
  onClose,
  onToast,
}) => {
  const { tr } = useLanguage();
  useBodyScrollLock(true);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] bg-[#F6F8F7] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#075E54] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-5 h-5 text-[#DCF8C6] shrink-0" />
            <div className="min-w-0">
              <h3 className="font-bold text-base truncate">
                {tr('অ্যাপ ইনস্টল, শেয়ার ও QR কোড', 'Install, Share & QR Codes')}
              </h3>
              <p className="text-xs text-white/80 truncate">
                {tr('কাস্টমার, রাইডার ও অ্যাডমিন — ৩টি আলাদা অ্যাপ', 'Customer, Rider & Admin — 3 separate apps')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('বন্ধ করুন', 'Close')}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <AppShareQRHub settings={settings} onToast={onToast} />
        </div>
      </div>
    </div>,
    document.body
  );
};
