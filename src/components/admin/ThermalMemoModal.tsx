import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bluetooth,
  CheckCircle2,
  Copy,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type { Order, ShopSettings } from '../../types';
import { DEFAULT_SETTINGS } from '../../types';
import { roundMoney } from '../../utils/bengali';
import { useLanguage } from '../../context/LanguageContext';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

type ThermalPaperSize = 58 | 80;

const PAPER_SIZE_STORAGE_KEY = 'sobjiwala_thermal_paper_mm';

interface ThermalMemoModalProps {
  order: Order;
  settings?: ShopSettings;
  justAccepted?: boolean;
  onClose: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

interface BluetoothCharacteristicLike {
  writeValue: (data: BufferSource) => Promise<void>;
}

interface BluetoothServiceLike {
  getCharacteristics: () => Promise<Array<BluetoothCharacteristicLike & { properties?: { write?: boolean; writeWithoutResponse?: boolean } }>>;
}

interface BluetoothGattServerLike {
  connected: boolean;
  connect: () => Promise<BluetoothGattServerLike>;
  getPrimaryService: (uuid: string | number) => Promise<BluetoothServiceLike>;
  getPrimaryServices: () => Promise<BluetoothServiceLike[]>;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: BluetoothGattServerLike;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice: (options: Record<string, unknown>) => Promise<BluetoothDeviceLike>;
  };
}

const BLE_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

function padRight(str: string, len: number): string {
  const s = str.length > len ? str.slice(0, len) : str;
  return s + ' '.repeat(Math.max(0, len - s.length));
}

function padLeft(str: string, len: number): string {
  const s = str.length > len ? str.slice(0, len) : str;
  return ' '.repeat(Math.max(0, len - s.length)) + s;
}

function toAsciiSafe(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, '').trim();
}

export const ThermalMemoModal: React.FC<ThermalMemoModalProps> = ({
  order,
  settings = DEFAULT_SETTINGS,
  justAccepted = false,
  onClose,
  onToast,
}) => {
  const { tr, num, taka, qty, time, productName, slotLabel, shopNameText } = useLanguage();
  const [paperSize, setPaperSize] = useState<ThermalPaperSize>(() => {
    try {
      return localStorage.getItem(PAPER_SIZE_STORAGE_KEY) === '80' ? 80 : 58;
    } catch {
      return 58;
    }
  });
  const [bleBusy, setBleBusy] = useState(false);

  useBodyScrollLock(true);

  const changePaperSize = (size: ThermalPaperSize) => {
    setPaperSize(size);
    try {
      localStorage.setItem(PAPER_SIZE_STORAGE_KEY, String(size));
    } catch {
      // Ignore storage errors
    }
  };

  const shopTitle = shopNameText(settings.shopName || DEFAULT_SETTINGS.shopName);
  const memoTime = time(order.acceptedAt || order.updatedAt || order.createdAt);
  const subtotal = roundMoney(order.subtotal);
  const deliveryCharge = roundMoney(order.deliveryCharge);
  const pointsDiscount = roundMoney(order.pointsDiscount ?? 0);
  const grandTotal = roundMoney(order.total);

  const plainTextMemo = useMemo(() => {
    const width = paperSize === 80 ? 42 : 32;
    const line = '-'.repeat(width);
    const doubleLine = '='.repeat(width);
    const out: string[] = [
      shopTitle,
      settings.phone ? `Tel: ${settings.phone}` : '',
      line,
      'CASH MEMO / ক্যাশ মেমো',
      `অর্ডার: ${order.orderNumber}`,
      `সময়: ${memoTime}`,
      `কাস্টমার: ${order.customerName}`,
      `ফোন: ${order.customerPhone}`,
      `ঠিকানা: ${order.addressText}`,
      order.riderName ? `রাইডার: ${order.riderName}` : '',
      `স্লট: ${slotLabel(order.deliverySlot)}`,
      line,
    ].filter(Boolean);

    order.items.forEach((item) => {
      const name = productName(item.productId, item.name);
      const qStr = qty(item.qty, item.unit);
      const amtStr = `${roundMoney(item.lineTotal)} TK`;
      out.push(`${name}`);
      out.push(`  ${qStr} x ${roundMoney(item.price)}  =  ${amtStr}`);
    });

    out.push(line);
    out.push(`পণ্যের মোট: ${subtotal} টাকা`);
    out.push(`ডেলিভারি চার্জ: ${deliveryCharge === 0 ? 'ফ্রি' : `${deliveryCharge} টাকা`}`);
    if (pointsDiscount > 0) {
      out.push(`পয়েন্ট ছাড়: -${pointsDiscount} টাকা`);
    }
    out.push(doubleLine);
    out.push(`সর্বমোট বিল: ${grandTotal} টাকা`);
    out.push(`পেমেন্ট: ${order.paymentMethod === 'cod' ? 'ক্যাশ অন ডেলিভারি' : order.paymentMethod.toUpperCase()}`);
    if (order.note) {
      out.push(line);
      out.push(`নোট: ${order.note}`);
    }
    out.push(line);
    out.push('ধন্যবাদ! আবার আসবেন।');
    return out.join('\n');
  }, [
    paperSize,
    shopTitle,
    settings.phone,
    order,
    memoTime,
    slotLabel,
    productName,
    qty,
    subtotal,
    deliveryCharge,
    pointsDiscount,
    grandTotal,
  ]);

  const handleBrowserPrint = () => {
    try {
      let styleEl = document.getElementById('thermal-page-size') as HTMLStyleElement | null;
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'thermal-page-size';
        document.head.appendChild(styleEl);
      }
      styleEl.textContent = `@media print { @page { size: ${paperSize}mm auto; margin: 0; } }`;
      window.setTimeout(() => {
        window.print();
      }, 60);
    } catch {
      onToast(
        tr('প্রিন্ট ডায়ালগ খোলা যায়নি। নিচের কপি বাটন ব্যবহার করুন।', 'Could not open print dialog. Use Copy below.'),
        'error'
      );
    }
  };

  const handleBluetoothPrint = async () => {
    const nav = navigator as NavigatorWithBluetooth;
    if (!nav.bluetooth) {
      onToast(
        tr(
          'এই ব্রাউজারে সরাসরি ব্লুটুথ প্রিন্ট সমর্থিত নয়। "প্রিন্ট মেমো" বা "কপি" দিয়ে RawBT/প্রিন্টার অ্যাপে প্রিন্ট করুন।',
          'Direct Web Bluetooth is not supported in this browser. Use "Print Memo" or "Copy" with RawBT / your printer app.'
        ),
        'info'
      );
      return;
    }

    setBleBusy(true);
    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: BLE_PRINTER_SERVICES,
      });
      if (!device.gatt) {
        throw new Error(tr('প্রিন্টারে সংযোগ করা যায়নি।', 'Could not connect to printer GATT.'));
      }
      const server = await device.gatt.connect();
      let writableChar: BluetoothCharacteristicLike | null = null;

      for (const uuid of BLE_PRINTER_SERVICES) {
        try {
          const svc = await server.getPrimaryService(uuid);
          const chars = await svc.getCharacteristics();
          const found = chars.find((c) => c.properties?.write || c.properties?.writeWithoutResponse);
          if (found) {
            writableChar = found;
            break;
          }
        } catch {
          // Try next service UUID
        }
      }

      if (!writableChar) {
        const services = await server.getPrimaryServices();
        for (const svc of services) {
          const chars = await svc.getCharacteristics();
          const found = chars.find((c) => c.properties?.write || c.properties?.writeWithoutResponse);
          if (found) {
            writableChar = found;
            break;
          }
        }
      }

      if (!writableChar) {
        throw new Error(
          tr(
            'ব্লুটুথ প্রিন্টারের রাইট চ্যানেল পাওয়া যায়নি। "প্রিন্ট মেমো" বা RawBT অ্যাপ ব্যবহার করুন।',
            'Could not find writable printer characteristic. Use "Print Memo" or RawBT.'
          )
        );
      }

      // Build ASCII-safe ESC/POS commands (works on all standard 58mm/80mm BLE printers without garbled Unicode)
      const cols = paperSize === 80 ? 42 : 32;
      const sep = '-'.repeat(cols);
      const eq = '='.repeat(cols);
      const lines: string[] = [
        'SOBJIWALA',
        settings.phone ? `Tel: ${toAsciiSafe(settings.phone)}` : '',
        sep,
        `Order: ${toAsciiSafe(order.orderNumber)}`,
        `Date : ${new Date(order.acceptedAt || order.createdAt || Date.now()).toLocaleString('en-GB')}`,
        `Name : ${toAsciiSafe(order.customerName) || 'Customer'}`,
        `Phone: ${toAsciiSafe(order.customerPhone)}`,
        `Addr : ${toAsciiSafe(order.addressText) || '-'}`,
        sep,
      ].filter(Boolean);

      order.items.forEach((item) => {
        const label = toAsciiSafe(item.name) || 'Item';
        const qtyStr = `${item.qty}${item.unit === 'kg' ? 'kg' : 'pc'}`;
        const right = `${roundMoney(item.lineTotal)}`;
        const left = `${label} (${qtyStr})`;
        if (left.length + right.length + 1 <= cols) {
          lines.push(padRight(left, cols - right.length) + right);
        } else {
          lines.push(left.slice(0, cols));
          lines.push(padLeft(`= ${right} TK`, cols));
        }
      });

      lines.push(sep);
      lines.push(padRight('Subtotal:', cols - `${subtotal}`.length) + `${subtotal}`);
      const delStr = deliveryCharge === 0 ? 'FREE' : `${deliveryCharge}`;
      lines.push(padRight('Delivery:', cols - delStr.length) + delStr);
      if (pointsDiscount > 0) {
        const dStr = `-${pointsDiscount}`;
        lines.push(padRight('Points Disc:', cols - dStr.length) + dStr);
      }
      lines.push(eq);
      const totStr = `${grandTotal} TK`;
      lines.push(padRight('TOTAL:', cols - totStr.length) + totStr);
      lines.push(`Pay: ${order.paymentMethod.toUpperCase()}`);
      lines.push(sep);
      lines.push('Thank you! Come again.');
      lines.push('\n\n\n');

      const encoder = new TextEncoder();
      const escInit = new Uint8Array([0x1b, 0x40]); // ESC @ initialize
      const escText = encoder.encode(lines.join('\n'));
      const payload = new Uint8Array(escInit.length + escText.length);
      payload.set(escInit, 0);
      payload.set(escText, escInit.length);

      const chunkSize = 100;
      for (let i = 0; i < payload.length; i += chunkSize) {
        const slice = payload.slice(i, i + chunkSize);
        await writableChar.writeValue(slice);
      }

      onToast(
        tr(
          `${device.name || 'ব্লুটুথ প্রিন্টার'}-এ মেমো পাঠানো হয়েছে!`,
          `Receipt sent to ${device.name || 'Bluetooth printer'}!`
        ),
        'success'
      );
    } catch (err) {
      const msg = String((err as Error)?.message || '');
      if (msg.toLowerCase().includes('cancelled') || msg.toLowerCase().includes('canceled')) {
        return;
      }
      onToast(
        msg ||
          tr(
            'ব্লুটুথ প্রিন্ট করা যায়নি। "প্রিন্ট মেমো" বা "কপি" দিয়ে RawBT অ্যাপ ব্যবহার করুন।',
            'Bluetooth print failed. Try "Print Memo" or Copy to RawBT.'
          ),
        'error'
      );
    } finally {
      setBleBusy(false);
    }
  };

  const handleCopyMemo = async () => {
    try {
      await navigator.clipboard.writeText(plainTextMemo);
      onToast(
        tr('মেমো কপি হয়েছে! RawBT বা প্রিন্টার অ্যাপে পেস্ট করে প্রিন্ট করুন।', 'Memo copied! Paste into RawBT or your printer app.'),
        'success'
      );
    } catch {
      onToast(tr('কপি করা যায়নি।', 'Could not copy.'), 'error');
    }
  };

  const handleShareMemo = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${shopTitle} — ${order.orderNumber}`,
          text: plainTextMemo,
        });
        return;
      } catch {
        // User cancelled or share failed — fallback to copy
      }
    }
    await handleCopyMemo();
  };

  const receiptMarkup = (
    <div
      className={`mx-auto bg-white text-black font-sans ${
        paperSize === 58 ? 'w-[228px] text-[11px]' : 'w-[300px] text-[12px]'
      } leading-snug`}
    >
      {/* Shop Header */}
      <div className="text-center space-y-0.5 pb-2 border-b border-dashed border-black">
        <p className="text-base font-extrabold tracking-tight">{shopTitle}</p>
        {settings.phone && (
          <p className="text-[11px] tabular-nums">
            {tr('ফোন', 'Phone')}: {settings.phone}
          </p>
        )}
        {settings.whatsapp && settings.whatsapp !== settings.phone && (
          <p className="text-[10px] tabular-nums">WhatsApp: {settings.whatsapp}</p>
        )}
        <p className="text-[11px] font-bold pt-1 tracking-wide">
          *** {tr('ক্যাশ মেমো', 'CASH MEMO')} ***
        </p>
      </div>

      {/* Order & Customer Meta */}
      <div className="py-2 border-b border-dashed border-black space-y-0.5">
        <div className="flex justify-between gap-2 font-bold">
          <span>{tr('অর্ডার নং', 'Order No')}:</span>
          <span className="tabular-nums">{order.orderNumber}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>{tr('সময়', 'Date')}:</span>
          <span className="text-right tabular-nums">{memoTime}</span>
        </div>
        <div className="pt-1 space-y-0.5">
          <p>
            <span className="font-bold">{tr('কাস্টমার', 'Customer')}:</span> {order.customerName}
          </p>
          <p className="tabular-nums">
            <span className="font-bold">{tr('মোবাইল', 'Mobile')}:</span> {order.customerPhone}
          </p>
          <p className="break-words">
            <span className="font-bold">{tr('ঠিকানা', 'Address')}:</span> {order.addressText}
          </p>
          {order.riderName && (
            <p>
              <span className="font-bold">{tr('রাইডার', 'Rider')}:</span> {order.riderName}
            </p>
          )}
          <p>
            <span className="font-bold">{tr('সময় স্লট', 'Slot')}:</span> {slotLabel(order.deliverySlot)}
          </p>
        </div>
      </div>

      {/* Items Table */}
      <div className="py-2 border-b border-dashed border-black">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-2 pb-1 mb-1 border-b border-black text-[10px] font-extrabold">
          <span>{tr('পণ্য', 'Item')}</span>
          <span className="text-right">{tr('পরিমাণ', 'Qty')}</span>
          <span className="text-right">{tr('টাকা', 'Amt')}</span>
        </div>
        <div className="space-y-1.5">
          {order.items.map((item, idx) => (
            <div
              key={`${item.productId}-${idx}`}
              className="grid grid-cols-[1fr_auto_auto] gap-x-2 items-start"
            >
              <div className="min-w-0">
                <p className="font-semibold break-words">{productName(item.productId, item.name)}</p>
                <p className="text-[10px] opacity-80 tabular-nums">
                  @{num(roundMoney(item.price))}
                </p>
              </div>
              <span className="text-right whitespace-nowrap tabular-nums">
                {qty(item.qty, item.unit)}
              </span>
              <span className="text-right font-bold whitespace-nowrap tabular-nums">
                {num(roundMoney(item.lineTotal))}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Totals */}
      <div className="py-2 border-b-2 border-double border-black space-y-1">
        <div className="flex justify-between gap-2">
          <span>{tr('পণ্যের মোট', 'Subtotal')}</span>
          <span className="tabular-nums font-semibold">{taka(subtotal)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>{tr('ডেলিভারি চার্জ', 'Delivery')}</span>
          <span className="tabular-nums font-semibold">
            {deliveryCharge === 0 ? tr('ফ্রি', 'Free') : taka(deliveryCharge)}
          </span>
        </div>
        {pointsDiscount > 0 && (
          <div className="flex justify-between gap-2">
            <span>{tr('পয়েন্ট ছাড়', 'Points Disc.')}</span>
            <span className="tabular-nums font-semibold">−{taka(pointsDiscount)}</span>
          </div>
        )}
        <div className="flex justify-between gap-2 pt-1.5 border-t border-black text-sm font-extrabold">
          <span>{tr('সর্বমোট বিল', 'TOTAL')}</span>
          <span className="tabular-nums">{taka(grandTotal)}</span>
        </div>
        <p className="text-[10px] font-bold text-right">
          {order.paymentMethod === 'cod'
            ? tr('ক্যাশ অন ডেলিভারি', 'Cash on Delivery')
            : order.paymentMethod.toUpperCase()}
        </p>
      </div>

      {order.note && (
        <div className="py-1.5 border-b border-dashed border-black text-[10px] break-words">
          <span className="font-bold">{tr('নোট', 'Note')}:</span> {order.note}
        </div>
      )}

      {/* Footer */}
      <div className="pt-2.5 text-center space-y-0.5 text-[10px]">
        <p className="font-bold">{tr('ধন্যবাদ! আবার আসবেন।', 'Thank you! Please come again.')}</p>
        <p className="opacity-80">{shopTitle}</p>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;

  return (
    <>
      {/* Hidden dedicated print container mounted straight into document.body */}
      {createPortal(
        <div
          id="thermal-receipt-print-area"
          className={paperSize === 58 ? 'paper-58' : 'paper-80'}
        >
          {receiptMarkup}
        </div>,
        document.body
      )}

      {/* Interactive Preview Modal */}
      {createPortal(
        <div
          className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-[2px] flex items-start sm:items-center justify-center p-3 sm:p-4 pt-5 sm:pt-4 overflow-y-auto overscroll-contain animate-fade-in"
          onClick={onClose}
        >
          <div
            className="w-full max-w-md max-h-[92vh] bg-white rounded-3xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-[#111B21] flex items-center gap-2">
                  <Printer className="w-5 h-5 text-[#075E54] shrink-0" />
                  {tr('থার্মাল ক্যাশ মেমো', 'Thermal Cash Memo')}
                </h3>
                <p className="text-xs text-[#54656F] mt-0.5">
                  {order.orderNumber} · {order.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={tr('বন্ধ করুন', 'Close')}
                className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {justAccepted && (
              <div className="mx-4 mt-3 rounded-2xl bg-[#E8F5E9] border border-[#128C7E]/30 px-3.5 py-2.5 text-xs font-bold text-[#075E54] flex items-center gap-2 shrink-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {tr(
                    'অর্ডার গ্রহণ করা হয়েছে! বাজার ব্যাগে দিয়ে নিচ থেকে মেমো প্রিন্ট করুন।',
                    'Order accepted! Print this memo for the delivery bag.'
                  )}
                </span>
              </div>
            )}

            {/* Paper Size Selector */}
            <div className="px-4 pt-3 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-bold text-[#54656F]">
                {tr('রোল সাইজ:', 'Paper size:')}
              </span>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
                {([58, 80] as ThermalPaperSize[]).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => changePaperSize(size)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition-colors tabular-nums ${
                      paperSize === size
                        ? 'bg-[#075E54] text-white shadow-sm'
                        : 'text-[#54656F] hover:text-[#111B21]'
                    }`}
                  >
                    {size}mm {size === 58 ? tr('(ছোট)', '(Small)') : tr('(বড়)', '(Wide)')}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Thermal Paper Preview */}
            <div className="p-4 overflow-y-auto overscroll-contain flex-1 bg-slate-100/80 m-4 rounded-2xl border border-slate-200 flex justify-center">
              <div className="bg-white shadow-md border border-dashed border-slate-300 px-3.5 py-4 h-fit">
                {receiptMarkup}
              </div>
            </div>

            {/* Actions */}
            <div className="p-4 pt-2 border-t border-slate-100 bg-white space-y-2.5 shrink-0">
              <button
                type="button"
                onClick={handleBrowserPrint}
                className="w-full min-h-[50px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Printer className="w-5 h-5" />
                {tr(`প্রিন্ট মেমো (${paperSize}mm)`, `Print Memo (${paperSize}mm)`)}
              </button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={bleBusy}
                  onClick={handleBluetoothPrint}
                  className="min-h-[42px] px-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 font-bold text-xs flex items-center justify-center gap-1 disabled:opacity-60"
                >
                  <Bluetooth className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {bleBusy ? tr('সংযোগ...', 'Wait...') : tr('ব্লুটুথ', 'Bluetooth')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyMemo}
                  className="min-h-[42px] px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-bold text-xs flex items-center justify-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tr('কপি', 'Copy')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareMemo}
                  className="min-h-[42px] px-2 rounded-xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-bold text-xs flex items-center justify-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tr('শেয়ার', 'Share')}</span>
                </button>
              </div>
              <p className="text-[10.5px] text-center text-[#54656F] leading-snug">
                {tr(
                  'বাংলা প্রিন্ট ও যেকোনো ব্লুটুথ প্রিন্টারের (RawBT/POS-58) জন্য "প্রিন্ট মেমো" ব্যবহার করুন।',
                  'Use "Print Memo" for Bengali receipts & any Bluetooth printer app (RawBT / POS-58).'
                )}
              </p>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
