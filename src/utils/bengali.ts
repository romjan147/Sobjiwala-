import { UNIT_LABELS, type VegUnit } from '../types';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

/** Convert English digits in any string/number to Bengali digits */
export function toBnNumber(value: number | string | undefined | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) return '০';
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/** Format Taka price in Bengali, e.g. ৪৫ টাকা */
export function formatTaka(amount: number | undefined | null): string {
  const num = Number(amount ?? 0);
  const rounded = Number.isInteger(num) ? num : Number(num.toFixed(1));
  return `${toBnNumber(rounded)} টাকা`;
}

/** Format quantity cleanly in Bengali according to unit */
export function formatQty(qty: number, unit: VegUnit): string {
  if (unit === 'kg') {
    if (qty > 0 && qty < 1) {
      const grams = Math.round(qty * 1000);
      return `${toBnNumber(grams)} গ্রাম`;
    }
    const clean = Number.isInteger(qty) ? qty : Number(qty.toFixed(2));
    return `${toBnNumber(clean)} কেজি`;
  }
  const clean = Number.isInteger(qty) ? qty : Number(qty.toFixed(1));
  return `${toBnNumber(clean)} ${UNIT_LABELS[unit]}`;
}

export function parseDateValue(ts?: string | Date | number | null): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return Number.isNaN(ts.getTime()) ? null : ts;
  if (typeof ts === 'number' || typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** Format timestamp to human-readable Bengali time like "আজ সকাল ৮:৩০" */
export function formatBnTime(ts?: string | Date | number | null): string {
  const date = parseDateValue(ts);
  if (!date) return 'এখনও আপডেট হয়নি';

  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  let period = 'সকাল';
  if (hours >= 0 && hours < 5) period = 'রাত';
  else if (hours >= 5 && hours < 12) period = 'সকাল';
  else if (hours >= 12 && hours < 15) period = 'দুপুর';
  else if (hours >= 15 && hours < 18) period = 'বিকাল';
  else if (hours >= 18 && hours < 20) period = 'সন্ধ্যা';
  else period = 'রাত';

  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  const timeStr = `${period} ${toBnNumber(h12)}:${toBnNumber(minutes)}`;

  if (isToday) return `আজ ${timeStr}`;
  if (isYesterday) return `গতকাল ${timeStr}`;

  const months = [
    'জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
    'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে',
  ];
  return `${toBnNumber(date.getDate())} ${months[date.getMonth()]}, ${timeStr}`;
}

export function getDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSameDay(ts?: string | Date | number | null, target: Date = new Date()): boolean {
  const d = parseDateValue(ts);
  if (!d) return false;
  return (
    d.getDate() === target.getDate() &&
    d.getMonth() === target.getMonth() &&
    d.getFullYear() === target.getFullYear()
  );
}

/** Synthesize a clean, realistic alert chime using Web Audio API for new orders */
export function playNewOrderAlertSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();

    const notes = [880, 1174.66, 880, 1318.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.18);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.32, ctx.currentTime + idx * 0.18 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.18 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.18);
      osc.stop(ctx.currentTime + idx * 0.18 + 0.26);
    });
  } catch {
    // Ignore autoplay restriction silently
  }
}

/** Compress an uploaded gallery/camera photo to a small JPEG Data URL */
export async function compressImageToDataUrl(
  file: File,
  maxWidth = 420,
  maxHeight = 320,
  quality = 0.68
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ছবি পড়া যায়নি'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ছবি লোড করা যায়নি'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ছবি ছোট করা যায়নি'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** Convert Bangladeshi mobile number to clean synthetic email for Auth Email/Password */
export function phoneToAuthEmail(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return `${digits}@sobjiwala.app`;
}

export function cleanPhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Normalize Bangladeshi mobile number to E.164 (+8801XXXXXXXXX) for Supabase Phone Auth */
export function toBdE164Phone(phone: string): string {
  const digits = cleanPhoneDigits(phone);
  if (digits.startsWith('880')) return `+${digits}`;
  if (digits.startsWith('0')) return `+88${digits}`;
  return `+880${digits}`;
}

export function normalizeWhatsAppNumber(whatsapp: string): string {
  const digits = cleanPhoneDigits(whatsapp);
  if (digits.startsWith('01')) return `88${digits}`;
  return digits;
}

export function buildWhatsAppLink(whatsapp: string, message: string): string {
  const num = normalizeWhatsAppNumber(whatsapp);
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

export function buildGoogleMapsNavLink(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export function roundMoney(val: number): number {
  return Math.round(val);
}

export function generateOrderNumber(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const rnd = String(Math.floor(100 + Math.random() * 900));
  return `SB-${hh}${mm}-${rnd}`;
}
