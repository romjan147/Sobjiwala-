import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import type { AuditOrder, OrderItemAudit } from './types';
import { formatBDT, formatDateTimeBN, formatQty, roundMoney2 } from './auditService';

type PaperWidth = 58 | 80;

interface AuditThermalReceiptModalProps {
  order: AuditOrder;
  auditItems: OrderItemAudit[];
  productNameMap: Record<string, string>;
  shopName?: string;
  shopPhone?: string;
  onClose: () => void;
}

export const AuditThermalReceiptModal: React.FC<AuditThermalReceiptModalProps> = ({
  order,
  auditItems,
  productNameMap,
  shopName = 'সবজিওয়ালা',
  shopPhone = '',
  onClose,
}) => {
  const [paperWidth, setPaperWidth] = useState<PaperWidth>(58);
  const [includeAuditProfitOnPrint, setIncludeAuditProfitOnPrint] = useState(false);

  useBodyScrollLock(true);

  const lines =
    auditItems.length > 0
      ? auditItems.map((it) => ({
          key: it.id,
          name: productNameMap[it.productId] || it.productId,
          qty: it.soldQty,
          unitPrice: it.unitSellPrice,
          costPrice: it.unitCostPrice,
          lineTotal: roundMoney2(it.soldQty * it.unitSellPrice),
          lineProfit: it.lineProfit,
          hasCost: true,
        }))
      : order.rawItems.map((it, idx) => {
          const q = Number(it.qty || 0);
          const p = Number(it.unitPrice || 0);
          return {
            key: `${it.productId || 'item'}-${idx}`,
            name: it.name || (it.productId ? productNameMap[it.productId] : '') || 'পণ্য',
            qty: q,
            unitPrice: p,
            costPrice: 0,
            lineTotal: Number(it.lineTotal || roundMoney2(q * p)),
            lineProfit: 0,
            hasCost: false,
          };
        });

  const subtotal = roundMoney2(lines.reduce((s, l) => s + l.lineTotal, 0));
  const totalProfit = roundMoney2(
    lines.reduce((s, l) => s + (l.hasCost ? l.lineProfit : 0), 0)
  );
  const hasProfitData = lines.some((l) => l.hasCost);

  const renderReceiptContent = (showProfit: boolean) => (
    <div
      className={`bg-white text-black mx-auto font-sans ${
        paperWidth === 58 ? 'w-[54mm] text-[11px]' : 'w-[76mm] text-[12px]'
      } leading-snug`}
    >
      <div className="text-center pb-2 border-b border-dashed border-black">
        <div className="font-bold text-[15px]">{shopName}</div>
        <div className="text-[10px]">
          {showProfit ? 'অডিট মেমো (অভ্যন্তরীণ কপি)' : 'ক্যাশ মেমো'}
        </div>
        {shopPhone && <div className="text-[10px] tabular-nums">ফোন: {shopPhone}</div>}
      </div>

      <div className="py-2 border-b border-dashed border-black space-y-0.5 text-[10px]">
        <div className="flex justify-between gap-2">
          <span>অর্ডার:</span>
          <span className="font-bold tabular-nums">#{order.orderNumber}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>তারিখ:</span>
          <span className="tabular-nums text-right">{formatDateTimeBN(order.createdAt)}</span>
        </div>
        <div>
          <span className="font-semibold">কাস্টমার:</span> {order.customerName}
        </div>
        {order.customerPhone && (
          <div className="tabular-nums">
            <span className="font-semibold">ফোন:</span> {order.customerPhone}
          </div>
        )}
        {order.customerAddress && (
          <div>
            <span className="font-semibold">ঠিকানা:</span> {order.customerAddress}
          </div>
        )}
      </div>

      <div className="py-2 border-b border-dashed border-black">
        <div className="flex justify-between font-bold pb-1 border-b border-black/30 text-[10px]">
          <span>পণ্য ও পরিমাণ</span>
          <span>মোট</span>
        </div>
        <div className="divide-y divide-dotted divide-black/25">
          {lines.map((line) => (
            <div key={line.key} className="py-1">
              <div className="flex justify-between gap-2">
                <span className="font-medium break-words min-w-0">
                  {line.name}{' '}
                  <span className="text-[10px] tabular-nums">
                    ({formatQty(line.qty)} × {formatBDT(line.unitPrice)})
                  </span>
                </span>
                <span className="font-semibold tabular-nums whitespace-nowrap shrink-0">
                  {formatBDT(line.lineTotal)}
                </span>
              </div>
              {showProfit && line.hasCost && (
                <div className="flex justify-between text-[9px] text-black/75 tabular-nums">
                  <span>কেনা: {formatBDT(line.costPrice)}/একক</span>
                  <span>লাভ: {formatBDT(line.lineProfit)}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="py-2 space-y-1 text-[11px] tabular-nums">
        <div className="flex justify-between">
          <span>উপ-মোট</span>
          <span>{formatBDT(subtotal)}</span>
        </div>
        {order.deliveryCharge > 0 && (
          <div className="flex justify-between">
            <span>ডেলিভারি চার্জ</span>
            <span>{formatBDT(order.deliveryCharge)}</span>
          </div>
        )}
        {order.discount > 0 && (
          <div className="flex justify-between">
            <span>ছাড়</span>
            <span>-{formatBDT(order.discount)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-[13px] pt-1 border-t border-black">
          <span>সর্বমোট</span>
          <span>{formatBDT(order.totalAmount)}</span>
        </div>
        {showProfit && hasProfitData && (
          <div className="flex justify-between font-bold text-[11px] pt-1 border-t border-dashed border-black">
            <span>আইটেম মোট লাভ</span>
            <span>{formatBDT(totalProfit)}</span>
          </div>
        )}
      </div>

      <div className="text-center pt-2 border-t border-dashed border-black text-[10px]">
        ধন্যবাদ! আবার আসবেন।
      </div>
    </div>
  );

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="থার্মাল রিসিট প্রিভিউ"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                থার্মাল রিসিট প্রিভিউ
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                অর্ডার #{order.orderNumber} · {paperWidth}মিমি পেপার
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="বন্ধ করুন"
              className="w-9 h-9 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setPaperWidth(58)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  paperWidth === 58
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                58মিমি রোল
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth(80)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  paperWidth === 80
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                80মিমি রোল
              </button>
            </div>

            {hasProfitData && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeAuditProfitOnPrint}
                  onChange={(e) => setIncludeAuditProfitOnPrint(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>প্রিন্টে ক্রয়মূল্য ও লাভ দেখান</span>
              </label>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
            <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm mx-auto w-fit">
              {renderReceiptContent(includeAuditProfitOnPrint)}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-200 bg-white">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              বন্ধ করুন
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              প্রিন্ট করুন
            </button>
          </div>
        </div>
      </div>

      {createPortal(
        <div
          id="thermal-receipt-print-area"
          className={paperWidth === 58 ? 'paper-58' : 'paper-80'}
        >
          {renderReceiptContent(includeAuditProfitOnPrint)}
        </div>,
        document.body
      )}
    </>
  );
};
