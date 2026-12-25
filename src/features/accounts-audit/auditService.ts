import {
  isPermissionDeniedError,
  isSchemaMissingError,
  supabase,
} from '../../lib/supabase';
import type {
  AuditAuthResult,
  AuditDataset,
  AuditOrder,
  AuditOrderItemFallback,
  AuditProduct,
  CreateExpenseInput,
  CreatePurchaseBatchInput,
  DailyAuditSummary,
  DatePreset,
  DateRangeFilter,
  ExpenseCategory,
  ExpenseEntry,
  LogSpoilageInput,
  OrderItemAudit,
  PurchaseBatch,
} from './types';
import { EXPENSE_CATEGORIES } from './types';

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function roundMoney2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function formatBDT(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return safe < 0 ? `-৳${formatted}` : `৳${formatted}`;
}

export function formatQty(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function toLocalDateKey(value: string | Date | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    if (typeof value === 'string' && value.length >= 10) return value.slice(0, 10);
    return '';
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatShortDateBN(value: string): string {
  if (!value) return '—';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('bn-BD', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeBN(value: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('bn-BD', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function buildDateRangeForPreset(preset: DatePreset): DateRangeFilter {
  const now = new Date();
  const today = toLocalDateKey(now);
  if (preset === 'today') {
    return { preset: 'today', from: today, to: today };
  }
  if (preset === '7d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { preset: '7d', from: toLocalDateKey(start), to: today };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { preset: 'month', from: toLocalDateKey(start), to: today };
  }
  return { preset: 'custom', from: today, to: today };
}

export function isDateInRange(
  value: string,
  from: string,
  to: string
): boolean {
  const key = toLocalDateKey(value);
  if (!key) return false;
  if (from && key < from) return false;
  if (to && key > to) return false;
  return true;
}

function toIsoTimestampFromInput(input: string): string {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return new Date(`${trimmed}T${hh}:${mm}:${ss}`).toISOString();
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function sanitizeCategory(raw: unknown): ExpenseCategory {
  const str = String(raw || '').trim().toLowerCase();
  return (EXPENSE_CATEGORIES as ReadonlyArray<string>).includes(str)
    ? (str as ExpenseCategory)
    : 'other';
}

/**
 * Strictly checks Supabase Auth session and `user_roles` table for `role === 'admin'`.
 * Never bypasses the `user_roles` check.
 */
export async function checkAuditAdminRole(): Promise<AuditAuthResult> {
  try {
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return {
        authorized: false,
        reason: 'unauthenticated',
        detail: authErr?.message || 'Supabase Auth সেশন পাওয়া যায়নি।',
      };
    }

    const { data: roleRows, error: roleErr } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id);

    if (roleErr) {
      if (isSchemaMissingError(roleErr)) {
        return {
          authorized: false,
          reason: 'missing_table',
          userId: user.id,
          email: user.email,
          detail: roleErr.message,
        };
      }
      return {
        authorized: false,
        reason: isPermissionDeniedError(roleErr) ? 'not_admin' : 'error',
        userId: user.id,
        email: user.email,
        detail: roleErr.message,
      };
    }

    const matchingAdmin = (roleRows || []).find(
      (r) => String((r as { role?: unknown }).role || '').trim().toLowerCase() === 'admin'
    );

    if (!matchingAdmin) {
      const firstRole = (roleRows || [])[0] as { role?: unknown } | undefined;
      return {
        authorized: false,
        reason: 'not_admin',
        userId: user.id,
        email: user.email,
        role: firstRole ? String(firstRole.role || '') : null,
      };
    }

    return {
      authorized: true,
      reason: 'ok',
      userId: user.id,
      email: user.email,
      role: 'admin',
    };
  } catch (err) {
    return {
      authorized: false,
      reason: 'error',
      detail: err instanceof Error ? err.message : 'Authorization check failed',
    };
  }
}

function mapPurchaseBatch(row: Record<string, unknown>): PurchaseBatch {
  return {
    id: String(row.id ?? ''),
    productId: String(row.product_id ?? ''),
    supplierName: String(row.supplier_name ?? '').trim(),
    purchasedQty: toNum(row.purchased_qty),
    remainingQty: toNum(row.remaining_qty),
    spoiledQty: toNum(row.spoiled_qty),
    unitBuyPrice: toNum(row.unit_buy_price),
    logisticsCost: toNum(row.logistics_cost),
    purchasedAt: String(row.purchased_at ?? ''),
  };
}

function mapOrderItemAudit(row: Record<string, unknown>): OrderItemAudit {
  const soldQty = toNum(row.sold_qty);
  const unitSell = toNum(row.unit_sell_price);
  const unitCost = toNum(row.unit_cost_price);
  const rawProfit = row.line_profit;
  return {
    id: String(row.id ?? ''),
    orderId: String(row.order_id ?? ''),
    productId: String(row.product_id ?? ''),
    batchId: row.batch_id ? String(row.batch_id) : null,
    soldQty,
    unitSellPrice: unitSell,
    unitCostPrice: unitCost,
    lineProfit:
      rawProfit !== null && rawProfit !== undefined
        ? toNum(rawProfit)
        : roundMoney2((unitSell - unitCost) * soldQty),
  };
}

function mapExpense(row: Record<string, unknown>): ExpenseEntry {
  return {
    id: String(row.id ?? ''),
    category: sanitizeCategory(row.category),
    amount: toNum(row.amount),
    note: String(row.note ?? ''),
    spentAt: String(row.spent_at ?? ''),
  };
}

function mapDailySummary(row: Record<string, unknown>): DailyAuditSummary {
  const grossSales = toNum(row.gross_sales);
  const cogs = toNum(row.cogs);
  return {
    auditDate: toLocalDateKey(String(row.audit_date ?? '')),
    totalOrders: toNum(row.total_orders),
    grossSales,
    cogs,
    grossProfit:
      row.gross_profit !== null && row.gross_profit !== undefined
        ? toNum(row.gross_profit)
        : roundMoney2(grossSales - cogs),
  };
}

function parseRawOrderItems(raw: unknown): AuditOrderItemFallback[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      productId: rec.productId ? String(rec.productId) : rec.product_id ? String(rec.product_id) : undefined,
      name: rec.name ? String(rec.name) : undefined,
      qty: toNum(rec.qty ?? rec.quantity, 0),
      unit: rec.unit ? String(rec.unit) : undefined,
      unitPrice: toNum(rec.unitPrice ?? rec.unit_price ?? rec.price, 0),
      lineTotal: toNum(rec.lineTotal ?? rec.line_total ?? rec.total, 0),
    };
  });
}

function mapAuditOrder(row: Record<string, unknown>): AuditOrder {
  const id = String(row.id ?? '');
  const addressVal =
    row.address_text ?? row.customer_address ?? row.shipping_address ?? row.address ?? '';
  const addressText =
    typeof addressVal === 'string'
      ? addressVal
      : addressVal && typeof addressVal === 'object'
        ? String((addressVal as Record<string, unknown>).addressText ?? (addressVal as Record<string, unknown>).text ?? '')
        : '';

  return {
    id,
    orderNumber: String(row.order_number ?? id.slice(0, 8).toUpperCase()),
    customerId: String(row.user_id ?? row.customer_id ?? ''),
    customerName: String(row.customer_name ?? row.name ?? 'কাস্টমার'),
    customerPhone: String(row.customer_phone ?? row.phone ?? ''),
    customerAddress: addressText,
    status: String(row.status ?? 'pending'),
    totalAmount: toNum(row.total_amount ?? row.total),
    deliveryCharge: toNum(row.delivery_charge ?? 0),
    discount: toNum(row.discount_amount ?? row.discount ?? 0),
    createdAt: String(row.created_at ?? ''),
    rawItems: parseRawOrderItems(row.items),
  };
}

function mapAuditProduct(row: Record<string, unknown>): AuditProduct {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? 'পণ্য'),
    unit: String(row.unit ?? 'কেজি'),
    currentPrice: toNum(row.price ?? 0),
  };
}

export async function fetchAuditDataset(): Promise<AuditDataset> {
  const missingTables: string[] = [];

  const [
    productsRes,
    batchesRes,
    orderItemsAuditRes,
    expensesRes,
    dailySummaryRes,
    ordersRes,
  ] = await Promise.all([
    supabase.from('products').select('id, name, unit, price').order('name', { ascending: true }),
    supabase.from('purchase_batches').select('*').order('purchased_at', { ascending: false }),
    supabase.from('order_items_audit').select('*'),
    supabase.from('expenses_ledger').select('*').order('spent_at', { ascending: false }),
    supabase.from('daily_audit_summary').select('*').order('audit_date', { ascending: true }),
    supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(500),
  ]);

  const handleResError = (tableName: string, err: unknown) => {
    if (!err) return;
    if (isSchemaMissingError(err)) {
      missingTables.push(tableName);
      return;
    }
    throw new Error(
      `${tableName}: ${(err as { message?: string }).message || 'ডেটা লোড করা যায়নি'}`
    );
  };

  handleResError('products', productsRes.error);
  handleResError('purchase_batches', batchesRes.error);
  handleResError('order_items_audit', orderItemsAuditRes.error);
  handleResError('expenses_ledger', expensesRes.error);
  handleResError('daily_audit_summary', dailySummaryRes.error);
  handleResError('orders', ordersRes.error);

  return {
    products: (productsRes.data || []).map((r) => mapAuditProduct(r as Record<string, unknown>)),
    purchaseBatches: (batchesRes.data || []).map((r) =>
      mapPurchaseBatch(r as Record<string, unknown>)
    ),
    orderItemsAudit: (orderItemsAuditRes.data || []).map((r) =>
      mapOrderItemAudit(r as Record<string, unknown>)
    ),
    expenses: (expensesRes.data || []).map((r) => mapExpense(r as Record<string, unknown>)),
    dailySummary: (dailySummaryRes.data || []).map((r) =>
      mapDailySummary(r as Record<string, unknown>)
    ),
    orders: (ordersRes.data || []).map((r) => mapAuditOrder(r as Record<string, unknown>)),
    missingTables,
  };
}

export async function createPurchaseBatch(
  input: CreatePurchaseBatchInput
): Promise<PurchaseBatch> {
  const productId = input.productId.trim();
  const supplierName = input.supplierName.trim();
  const purchasedQty = roundMoney2(input.purchasedQty);
  const unitBuyPrice = roundMoney2(input.unitBuyPrice);
  const logisticsCost = roundMoney2(Math.max(0, input.logisticsCost));

  if (!productId) throw new Error('একটি সবজি বা পণ্য নির্বাচন করুন।');
  if (!supplierName || supplierName.length > 120) {
    throw new Error('আড়ত বা সাপ্লায়ারের সঠিক নাম লিখুন।');
  }
  if (!(purchasedQty > 0)) throw new Error('ক্রয়ের পরিমাণ শূন্যের বেশি হতে হবে।');
  if (!(unitBuyPrice > 0)) throw new Error('একক ক্রয়মূল্য শূন্যের বেশি হতে হবে।');

  const payload = {
    product_id: productId,
    supplier_name: supplierName,
    purchased_qty: purchasedQty,
    remaining_qty: purchasedQty,
    spoiled_qty: 0,
    unit_buy_price: unitBuyPrice,
    logistics_cost: logisticsCost,
    purchased_at: toIsoTimestampFromInput(input.purchasedAt),
  };

  const { data, error } = await supabase
    .from('purchase_batches')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message || 'ক্রয় লট সংরক্ষণ করা যায়নি।');
  }
  return mapPurchaseBatch(data as Record<string, unknown>);
}

/**
 * Logs spoilage on a purchase batch AND automatically inserts a matching
 * 'spoilage' entry into `expenses_ledger`. Rolls back batch update if ledger insert fails.
 */
export async function logSpoilageOnBatch(
  input: LogSpoilageInput
): Promise<{ batch: PurchaseBatch; expense: ExpenseEntry }> {
  const qty = roundMoney2(input.spoiledQty);
  if (!(qty > 0)) {
    throw new Error('পচনের পরিমাণ শূন্যের বেশি হতে হবে।');
  }
  if (qty > input.batch.remainingQty + 1e-6) {
    throw new Error(
      `পচনের পরিমাণ বর্তমান অবশিষ্ট স্টক (${formatQty(input.batch.remainingQty)}) এর চেয়ে বেশি হতে পারে না।`
    );
  }

  const nextRemaining = roundMoney2(Math.max(0, input.batch.remainingQty - qty));
  const nextSpoiled = roundMoney2(input.batch.spoiledQty + qty);
  const spoilageCost = roundMoney2(qty * input.batch.unitBuyPrice);
  const spentAtIso = toIsoTimestampFromInput(input.spentAt);

  const { data: updatedBatchRow, error: updateErr } = await supabase
    .from('purchase_batches')
    .update({
      remaining_qty: nextRemaining,
      spoiled_qty: nextSpoiled,
    })
    .eq('id', input.batch.id)
    .select('*')
    .single();

  if (updateErr) {
    throw new Error(updateErr.message || 'স্টক লট আপডেট করা যায়নি।');
  }

  const reasonText = input.note.trim().slice(0, 240);
  const note = `[Spoilage · লট ${input.batch.id.slice(0, 8)}] ${input.productName} (${formatQty(qty)} × ${formatBDT(input.batch.unitBuyPrice)})${reasonText ? ` — ${reasonText}` : ''}`;

  const { data: expenseRow, error: expenseErr } = await supabase
    .from('expenses_ledger')
    .insert({
      category: 'spoilage',
      amount: spoilageCost,
      note,
      spent_at: spentAtIso,
    })
    .select('*')
    .single();

  if (expenseErr) {
    // Attempt rollback of batch update to keep ledger & stock consistent
    await supabase
      .from('purchase_batches')
      .update({
        remaining_qty: input.batch.remainingQty,
        spoiled_qty: input.batch.spoiledQty,
      })
      .eq('id', input.batch.id);
    throw new Error(
      expenseErr.message || 'পচন খরচ expenses_ledger-এ যুক্ত করা যায়নি। স্টক অপরিবর্তিত রাখা হয়েছে।'
    );
  }

  return {
    batch: mapPurchaseBatch(updatedBatchRow as Record<string, unknown>),
    expense: mapExpense(expenseRow as Record<string, unknown>),
  };
}

/**
 * Inserts a new expense or immutable adjustment/void entry into `expenses_ledger`.
 * Negative amounts are permitted ONLY for explicit adjustment/void reversals.
 */
export async function createExpenseEntry(
  input: CreateExpenseInput,
  options?: { allowNegative?: boolean }
): Promise<ExpenseEntry> {
  const amount = roundMoney2(input.amount);
  const note = input.note.trim().slice(0, 400);

  if (!Number.isFinite(amount) || amount === 0) {
    throw new Error('টাকার পরিমাণ শূন্য হতে পারে না।');
  }
  if (!options?.allowNegative && amount < 0) {
    throw new Error('সাধারণ খরচের পরিমাণ ধনাত্মক হতে হবে। ভয়েড বা সমন্বয়ের জন্য সমন্বয় অপশন ব্যবহার করুন।');
  }
  if (!note) {
    throw new Error('অডিটের জন্য সংক্ষিপ্ত নোট বা কারণ লেখা বাধ্যতামূলক।');
  }

  const { data, error } = await supabase
    .from('expenses_ledger')
    .insert({
      category: input.category,
      amount,
      note,
      spent_at: toIsoTimestampFromInput(input.spentAt),
    })
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message || 'খরচের এন্ট্রি সংরক্ষণ করা যায়নি।');
  }
  return mapExpense(data as Record<string, unknown>);
}

function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(roundMoney2(value)) : '0';
  }
  const raw = String(value ?? '');
  // Neutralize spreadsheet formula injection on string cells
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function exportAuditCsv(params: {
  range: DateRangeFilter;
  summaryRows: Array<{
    date: string;
    totalOrders: number;
    grossSales: number;
    cogs: number;
    grossProfit: number;
    spoilageExpense: number;
    otherExpense: number;
    netProfit: number;
  }>;
  expenses: ExpenseEntry[];
  batches: PurchaseBatch[];
  productNameMap: Record<string, string>;
}): void {
  const lines: string[] = [];

  lines.push(
    [
      'Sobjiwala Accounts & Audit Report',
      `From: ${params.range.from}`,
      `To: ${params.range.to}`,
      `Exported: ${new Date().toISOString()}`,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  lines.push('');

  // Section 1: Daily P&L Summary
  lines.push(escapeCsvCell('DAILY PROFIT & LOSS SUMMARY'));
  lines.push(
    [
      'Date',
      'Orders',
      'Gross Sales (BDT)',
      'COGS (BDT)',
      'Gross Profit (BDT)',
      'Spoilage (BDT)',
      'Other Expenses (BDT)',
      'Net Profit (BDT)',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  for (const r of params.summaryRows) {
    lines.push(
      [
        r.date,
        r.totalOrders,
        r.grossSales,
        r.cogs,
        r.grossProfit,
        r.spoilageExpense,
        r.otherExpense,
        r.netProfit,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  lines.push('');

  // Section 2: Expenses & Adjustments
  lines.push(escapeCsvCell('EXPENSES & ADJUSTMENTS LEDGER'));
  lines.push(['ID', 'Date', 'Category', 'Amount (BDT)', 'Note'].map(escapeCsvCell).join(','));
  for (const e of params.expenses) {
    lines.push(
      [e.id, toLocalDateKey(e.spentAt), e.category, e.amount, e.note]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  lines.push('');

  // Section 3: Purchase Batches
  lines.push(escapeCsvCell('PURCHASE BATCHES & STOCK'));
  lines.push(
    [
      'ID',
      'Date',
      'Product',
      'Supplier',
      'Purchased Qty',
      'Remaining Qty',
      'Spoiled Qty',
      'Unit Buy Price (BDT)',
      'Logistics Cost (BDT)',
      'Batch Value (BDT)',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  for (const b of params.batches) {
    const batchValue = roundMoney2(b.purchasedQty * b.unitBuyPrice + b.logisticsCost);
    lines.push(
      [
        b.id,
        toLocalDateKey(b.purchasedAt),
        params.productNameMap[b.productId] || b.productId,
        b.supplierName,
        b.purchasedQty,
        b.remainingQty,
        b.spoiledQty,
        b.unitBuyPrice,
        b.logisticsCost,
        batchValue,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  // UTF-8 BOM ensures Excel opens Bengali script properly
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `sobjiwala-audit-${params.range.from}-to-${params.range.to}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
