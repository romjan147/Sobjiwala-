import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import {
  buildDateRangeForPreset,
  checkAuditAdminRole,
  createExpenseEntry,
  createPurchaseBatch,
  exportAuditCsv,
  fetchAuditDataset,
  formatBDT,
  formatDateTimeBN,
  formatQty,
  formatShortDateBN,
  isDateInRange,
  logSpoilageOnBatch,
  roundMoney2,
  toLocalDateKey,
} from './auditService';
import { AuditThermalReceiptModal } from './AuditThermalReceiptModal';
import type {
  AuditAuthResult,
  AuditDataset,
  AuditOrder,
  AuditTab,
  DatePreset,
  DateRangeFilter,
  ExpenseCategory,
  ExpenseEntry,
  PurchaseBatch,
} from './types';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS_BN } from './types';

interface AccountsAuditPageProps {
  onBack?: () => void;
  shopName?: string;
  shopPhone?: string;
  onToast?: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const EMPTY_DATASET: AuditDataset = {
  products: [],
  purchaseBatches: [],
  orderItemsAudit: [],
  expenses: [],
  dailySummary: [],
  orders: [],
  missingTables: [],
};

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: 'অপেক্ষমাণ',
  accepted: 'গৃহীত',
  on_the_way: 'পথে আছে',
  delivered: 'ডেলিভারড',
  cancelled: 'বাতিল',
  rejected: 'প্রত্যাখ্যাত',
};

const ORDER_STATUS_TEXT_COLOR: Record<string, string> = {
  pending: 'text-amber-700',
  accepted: 'text-sky-700',
  on_the_way: 'text-indigo-700',
  delivered: 'text-emerald-700',
  cancelled: 'text-red-700',
  rejected: 'text-red-700',
};

export const AccountsAuditPage: React.FC<AccountsAuditPageProps> = ({
  onBack,
  shopName = 'সবজিওয়ালা',
  shopPhone = '',
  onToast,
}) => {
  const [authState, setAuthState] = useState<AuditAuthResult | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [dataset, setDataset] = useState<AuditDataset>(EMPTY_DATASET);

  const [activeTab, setActiveTab] = useState<AuditTab>('overview');
  const [dateRange, setDateRange] = useState<DateRangeFilter>(() =>
    buildDateRangeForPreset('month')
  );

  // Local fallback toast banner (also notifies parent if onToast provided)
  const [localToast, setLocalToast] = useState<{
    text: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);

  const notify = useCallback(
    (text: string, tone: 'success' | 'error' | 'info' = 'success') => {
      if (onToast) {
        onToast(text, tone);
      } else {
        setLocalToast({ text, tone });
        window.setTimeout(() => setLocalToast(null), 4000);
      }
    },
    [onToast]
  );

  // Purchase batch form state
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [batchForm, setBatchForm] = useState({
    productId: '',
    supplierName: '',
    purchasedQty: '',
    unitBuyPrice: '',
    logisticsCost: '0',
    purchasedAt: toLocalDateKey(new Date()),
  });
  const [savingBatch, setSavingBatch] = useState(false);

  // Spoilage modal state
  const [spoilageBatch, setSpoilageBatch] = useState<PurchaseBatch | null>(null);
  const [spoilageQty, setSpoilageQty] = useState('');
  const [spoilageNote, setSpoilageNote] = useState('');
  const [spoilageDate, setSpoilageDate] = useState(toLocalDateKey(new Date()));
  const [savingSpoilage, setSavingSpoilage] = useState(false);

  // Batch adjustment modal state (immutable entry in expenses_ledger)
  const [adjustBatch, setAdjustBatch] = useState<PurchaseBatch | null>(null);
  const [batchAdjAmount, setBatchAdjAmount] = useState('');
  const [batchAdjNote, setBatchAdjNote] = useState('');
  const [savingBatchAdj, setSavingBatchAdj] = useState(false);

  // Expense form & filter state
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    category: 'packaging' as ExpenseCategory,
    amount: '',
    note: '',
    spentAt: toLocalDateKey(new Date()),
  });
  const [savingExpense, setSavingExpense] = useState(false);

  // Immutable expense adjustment / void modal state
  const [voidTarget, setVoidTarget] = useState<ExpenseEntry | null>(null);
  const [voidAmount, setVoidAmount] = useState('');
  const [voidNote, setVoidNote] = useState('');
  const [savingVoid, setSavingVoid] = useState(false);

  // Order audit state
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [selectedOrder, setSelectedOrder] = useState<AuditOrder | null>(null);
  const [printOrder, setPrintOrder] = useState<AuditOrder | null>(null);

  useBodyScrollLock(Boolean(spoilageBatch || adjustBatch || voidTarget || selectedOrder));

  const loadAllAuditData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const next = await fetchAuditDataset();
      setDataset(next);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'হিসাব ও অডিট ডেটা লোড করা যায়নি।'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const verifyAndLoad = useCallback(async () => {
    setCheckingAuth(true);
    const result = await checkAuditAdminRole();
    setAuthState(result);
    setCheckingAuth(false);
    if (result.authorized) {
      await loadAllAuditData();
    }
  }, [loadAllAuditData]);

  useEffect(() => {
    void verifyAndLoad();
  }, [verifyAndLoad]);

  // Product lookup map
  const productNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of dataset.products) {
      map[p.id] = p.name;
    }
    return map;
  }, [dataset.products]);

  const productUnitMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of dataset.products) {
      map[p.id] = p.unit;
    }
    return map;
  }, [dataset.products]);

  // Audit items grouped by order_id
  const auditItemsByOrder = useMemo(() => {
    const map: Record<string, typeof dataset.orderItemsAudit> = {};
    for (const it of dataset.orderItemsAudit) {
      if (!map[it.orderId]) map[it.orderId] = [];
      map[it.orderId].push(it);
    }
    return map;
  }, [dataset.orderItemsAudit]);

  // Date-filtered slices
  const filteredBatches = useMemo(
    () =>
      dataset.purchaseBatches.filter((b) =>
        isDateInRange(b.purchasedAt, dateRange.from, dateRange.to)
      ),
    [dataset.purchaseBatches, dateRange.from, dateRange.to]
  );

  const filteredExpenses = useMemo(
    () =>
      dataset.expenses.filter((e) =>
        isDateInRange(e.spentAt, dateRange.from, dateRange.to)
      ),
    [dataset.expenses, dateRange.from, dateRange.to]
  );

  const filteredDailySummary = useMemo(
    () =>
      dataset.dailySummary.filter((d) =>
        isDateInRange(d.auditDate, dateRange.from, dateRange.to)
      ),
    [dataset.dailySummary, dateRange.from, dateRange.to]
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return dataset.orders.filter((o) => {
      if (!isDateInRange(o.createdAt, dateRange.from, dateRange.to)) return false;
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (q) {
        const hay = `${o.orderNumber} ${o.customerName} ${o.customerPhone} ${o.customerAddress}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dataset.orders, dateRange.from, dateRange.to, orderSearch, orderStatusFilter]);

  // Daily merged P&L series (Gross Sales vs Net Profit)
  const dailyPnlSeries = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        label: string;
        totalOrders: number;
        grossSales: number;
        cogs: number;
        grossProfit: number;
        spoilageExpense: number;
        otherExpense: number;
        netProfit: number;
      }
    >();

    const ensure = (dateKey: string) => {
      if (!map.has(dateKey)) {
        const shortLabel = /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
          ? `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`
          : dateKey;
        map.set(dateKey, {
          date: dateKey,
          label: shortLabel,
          totalOrders: 0,
          grossSales: 0,
          cogs: 0,
          grossProfit: 0,
          spoilageExpense: 0,
          otherExpense: 0,
          netProfit: 0,
        });
      }
      return map.get(dateKey)!;
    };

    for (const s of filteredDailySummary) {
      if (!s.auditDate) continue;
      const bucket = ensure(s.auditDate);
      bucket.totalOrders += s.totalOrders;
      bucket.grossSales = roundMoney2(bucket.grossSales + s.grossSales);
      bucket.cogs = roundMoney2(bucket.cogs + s.cogs);
      bucket.grossProfit = roundMoney2(bucket.grossProfit + s.grossProfit);
    }

    for (const e of filteredExpenses) {
      const key = toLocalDateKey(e.spentAt);
      if (!key) continue;
      const bucket = ensure(key);
      if (e.category === 'spoilage') {
        bucket.spoilageExpense = roundMoney2(bucket.spoilageExpense + e.amount);
      } else {
        bucket.otherExpense = roundMoney2(bucket.otherExpense + e.amount);
      }
    }

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        netProfit: roundMoney2(
          row.grossProfit - row.spoilageExpense - row.otherExpense
        ),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredDailySummary, filteredExpenses]);

  // Aggregated KPIs
  const kpis = useMemo(() => {
    const grossSales = roundMoney2(
      dailyPnlSeries.reduce((s, r) => s + r.grossSales, 0)
    );
    const cogs = roundMoney2(dailyPnlSeries.reduce((s, r) => s + r.cogs, 0));
    const grossProfit = roundMoney2(
      dailyPnlSeries.reduce((s, r) => s + r.grossProfit, 0)
    );
    const spoilageExpense = roundMoney2(
      dailyPnlSeries.reduce((s, r) => s + r.spoilageExpense, 0)
    );
    const otherExpense = roundMoney2(
      dailyPnlSeries.reduce((s, r) => s + r.otherExpense, 0)
    );
    const totalExpenses = roundMoney2(spoilageExpense + otherExpense);
    const netProfit = roundMoney2(grossProfit - totalExpenses);
    const totalOrders = dailyPnlSeries.reduce((s, r) => s + r.totalOrders, 0);

    const byCategory: Record<ExpenseCategory, number> = {
      spoilage: 0,
      packaging: 0,
      rider: 0,
      rent: 0,
      utilities: 0,
      other: 0,
    };
    for (const e of filteredExpenses) {
      byCategory[e.category] = roundMoney2(byCategory[e.category] + e.amount);
    }

    const totalPurchaseValue = roundMoney2(
      filteredBatches.reduce(
        (s, b) => s + b.purchasedQty * b.unitBuyPrice + b.logisticsCost,
        0
      )
    );
    const totalLogisticsCost = roundMoney2(
      filteredBatches.reduce((s, b) => s + b.logisticsCost, 0)
    );
    const totalSpoiledQty = roundMoney2(
      filteredBatches.reduce((s, b) => s + b.spoiledQty, 0)
    );
    const totalRemainingValue = roundMoney2(
      filteredBatches.reduce((s, b) => s + b.remainingQty * b.unitBuyPrice, 0)
    );

    return {
      grossSales,
      cogs,
      grossProfit,
      spoilageExpense,
      otherExpense,
      totalExpenses,
      netProfit,
      totalOrders,
      byCategory,
      totalPurchaseValue,
      totalLogisticsCost,
      totalSpoiledQty,
      totalRemainingValue,
    };
  }, [dailyPnlSeries, filteredExpenses, filteredBatches]);

  // Customer order history for currently selected order drawer
  const selectedCustomerHistory = useMemo(() => {
    if (!selectedOrder) return [];
    return dataset.orders.filter((o) => {
      if (selectedOrder.customerId && o.customerId) {
        return o.customerId === selectedOrder.customerId;
      }
      if (selectedOrder.customerPhone && o.customerPhone) {
        return o.customerPhone === selectedOrder.customerPhone;
      }
      return o.id === selectedOrder.id;
    });
  }, [dataset.orders, selectedOrder]);

  const handlePresetClick = (preset: DatePreset) => {
    setDateRange(buildDateRangeForPreset(preset));
  };

  const handleExportCsv = () => {
    exportAuditCsv({
      range: dateRange,
      summaryRows: dailyPnlSeries.map((r) => ({
        date: r.date,
        totalOrders: r.totalOrders,
        grossSales: r.grossSales,
        cogs: r.cogs,
        grossProfit: r.grossProfit,
        spoilageExpense: r.spoilageExpense,
        otherExpense: r.otherExpense,
        netProfit: r.netProfit,
      })),
      expenses: filteredExpenses,
      batches: filteredBatches,
      productNameMap,
    });
    notify('CSV রিপোর্ট ডাউনলোড হয়েছে।', 'success');
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBatch(true);
    try {
      const created = await createPurchaseBatch({
        productId: batchForm.productId,
        supplierName: batchForm.supplierName,
        purchasedQty: Number(batchForm.purchasedQty),
        unitBuyPrice: Number(batchForm.unitBuyPrice),
        logisticsCost: Number(batchForm.logisticsCost || 0),
        purchasedAt: batchForm.purchasedAt,
      });
      setDataset((prev) => ({
        ...prev,
        purchaseBatches: [created, ...prev.purchaseBatches],
      }));
      setBatchForm({
        productId: '',
        supplierName: '',
        purchasedQty: '',
        unitBuyPrice: '',
        logisticsCost: '0',
        purchasedAt: toLocalDateKey(new Date()),
      });
      setShowPurchaseForm(false);
      notify('নতুন ক্রয় লট সংরক্ষণ হয়েছে।', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ক্রয় লট যোগ করা যায়নি।', 'error');
    } finally {
      setSavingBatch(false);
    }
  };

  const handleSubmitSpoilage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spoilageBatch) return;
    setSavingSpoilage(true);
    try {
      const { batch: updatedBatch, expense } = await logSpoilageOnBatch({
        batch: spoilageBatch,
        productName: productNameMap[spoilageBatch.productId] || spoilageBatch.productId,
        spoiledQty: Number(spoilageQty),
        note: spoilageNote,
        spentAt: spoilageDate,
      });
      setDataset((prev) => ({
        ...prev,
        purchaseBatches: prev.purchaseBatches.map((b) =>
          b.id === updatedBatch.id ? updatedBatch : b
        ),
        expenses: [expense, ...prev.expenses],
      }));
      setSpoilageBatch(null);
      setSpoilageQty('');
      setSpoilageNote('');
      notify(
        `পচন লগ সম্পন্ন — ${formatBDT(expense.amount)} স্বয়ংক্রিয়ভাবে spoilage খরচে যুক্ত হয়েছে।`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'পচন লগ করা যায়নি।', 'error');
    } finally {
      setSavingSpoilage(false);
    }
  };

  const handleSubmitBatchAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBatch) return;
    setSavingBatchAdj(true);
    try {
      const amount = Number(batchAdjAmount);
      const pName = productNameMap[adjustBatch.productId] || adjustBatch.productId;
      const entry = await createExpenseEntry(
        {
          category: 'other',
          amount,
          note: `[BATCH-ADJ ref: ${adjustBatch.id.slice(0, 8)}] ${pName} — ${batchAdjNote.trim()}`,
          spentAt: toLocalDateKey(new Date()),
        },
        { allowNegative: true }
      );
      setDataset((prev) => ({ ...prev, expenses: [entry, ...prev.expenses] }));
      setAdjustBatch(null);
      setBatchAdjAmount('');
      setBatchAdjNote('');
      notify('লটের সমন্বয় এন্ট্রি অডিট লেজারে যুক্ত হয়েছে।', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সমন্বয় এন্ট্রি যোগ করা যায়নি।', 'error');
    } finally {
      setSavingBatchAdj(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingExpense(true);
    try {
      const created = await createExpenseEntry({
        category: expenseForm.category,
        amount: Number(expenseForm.amount),
        note: expenseForm.note,
        spentAt: expenseForm.spentAt,
      });
      setDataset((prev) => ({ ...prev, expenses: [created, ...prev.expenses] }));
      setExpenseForm({
        category: 'packaging',
        amount: '',
        note: '',
        spentAt: toLocalDateKey(new Date()),
      });
      setShowExpenseForm(false);
      notify('খরচের এন্ট্রি সংরক্ষণ হয়েছে।', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'খরচ যোগ করা যায়নি।', 'error');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleSubmitVoidAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    setSavingVoid(true);
    try {
      const amount = Number(voidAmount);
      const entry = await createExpenseEntry(
        {
          category: voidTarget.category,
          amount,
          note: `[VOID/ADJ ref: ${voidTarget.id.slice(0, 8)}] ${voidNote.trim()}`,
          spentAt: toLocalDateKey(new Date()),
        },
        { allowNegative: true }
      );
      setDataset((prev) => ({ ...prev, expenses: [entry, ...prev.expenses] }));
      setVoidTarget(null);
      setVoidAmount('');
      setVoidNote('');
      notify('সমন্বয়/ভয়েড এন্ট্রি সংরক্ষিত হয়েছে (মূল এন্ট্রি অপরিবর্তিত)।', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সমন্বয় এন্ট্রি করা যায়নি।', 'error');
    } finally {
      setSavingVoid(false);
    }
  };

  const visibleExpenses = useMemo(
    () =>
      expenseCategoryFilter === 'all'
        ? filteredExpenses
        : filteredExpenses.filter((e) => e.category === expenseCategoryFilter),
    [filteredExpenses, expenseCategoryFilter]
  );

  // Strict Auth Gate UI — never displays or queries audit data if unauthorized
  if (checkingAuth) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="w-10 h-10 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-50"
              aria-label="পিছনে যান"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div className="h-7 w-56 bg-slate-200 rounded animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl p-4 animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!authState?.authorized) {
    return (
      <div className="max-w-xl mx-auto py-12 px-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-700 mx-auto flex items-center justify-center">
            {authState?.reason === 'missing_table' ? (
              <ShieldAlert className="w-7 h-7" />
            ) : (
              <Lock className="w-7 h-7" />
            )}
          </div>
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-slate-900">Unauthorized</h1>
            <p className="text-sm text-slate-600">
              {authState?.reason === 'unauthenticated' &&
                'এই হিসাব ও অডিট পেজটি দেখার জন্য Supabase Auth-এ অ্যাডমিন অ্যাকাউন্টে লগ-ইন করা থাকতে হবে।'}
              {authState?.reason === 'not_admin' &&
                'আপনার অ্যাকাউন্টে user_roles টেবিলে role = "admin" অনুমতি নেই। শুধুমাত্র অনুমোদিত অ্যাডমিনরা এই ডেটা দেখতে পারবেন।'}
              {authState?.reason === 'missing_table' &&
                'Supabase প্রজেক্টে user_roles টেবিলটি পাওয়া যায়নি বা অ্যাক্সেস করা যায়নি। নিরাপত্তার জন্য ডেটা দেখানো বন্ধ রাখা হয়েছে।'}
              {authState?.reason === 'error' &&
                'অ্যাডমিন ভূমিকা যাচাই করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'}
            </p>
            {authState?.email && (
              <p className="text-xs text-slate-500 pt-1 tabular-nums">
                লগ-ইন করা ইমেইল: {authState.email}
                {authState.role ? ` · বর্তমান রোল: ${authState.role}` : ''}
              </p>
            )}
            {authState?.detail && (
              <p className="text-xs text-slate-400 break-words">{authState.detail}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                অ্যাডমিন হোমে ফিরুন
              </button>
            )}
            <button
              type="button"
              onClick={() => void verifyAndLoad()}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              আবার যাচাই করুন
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      {/* Local toast fallback when parent doesn't supply onToast */}
      {localToast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border text-sm font-medium shadow-lg ${
            localToast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : localToast.tone === 'info'
                ? 'bg-sky-50 border-sky-200 text-sky-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {localToast.text}
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-start gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="পিছনে যান"
              className="w-10 h-10 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center shrink-0 mt-0.5"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              হিসাব ও অডিট
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              অপরিবর্তনীয় অডিট লেজার · ডিলিট বন্ধ · {authState.email || 'Admin'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadAllAuditData()}
            disabled={loading}
            className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            রিফ্রেশ
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            CSV ডাউনলোড
          </button>
        </div>
      </div>

      {/* Missing tables / Error banners */}
      {dataset.missingTables.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">কিছু অডিট টেবিল বা ভিউ এখনও Supabase-এ তৈরি হয়নি</p>
          <p className="text-xs mt-0.5 text-amber-800">
            অনুপস্থিত: {dataset.missingTables.join(', ')}। বাকি থাকা টেবিলগুলোর ডেটা নিচে দেখানো হচ্ছে।
          </p>
        </div>
      )}

      {loadError && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-900 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadAllAuditData()}
            className="px-3 py-1.5 text-xs font-semibold bg-white border border-red-200 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            আবার চেষ্টা
          </button>
        </div>
      )}

      {/* Toolbar: Date Filters + Sub-Tab Navigation */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Sub-tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-xl overflow-x-auto no-scrollbar w-fit max-w-full">
          {(
            [
              { id: 'overview', label: 'ওভারভিউ' },
              { id: 'purchases', label: 'ক্রয় ও স্টক লট' },
              { id: 'expenses', label: 'খরচ ও সমন্বয়' },
              { id: 'orders', label: 'কাস্টমার ও অর্ডার অডিট' },
            ] as Array<{ id: AuditTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-white text-[#075E54] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Date Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
            {(
              [
                { id: 'today', label: 'আজ' },
                { id: '7d', label: '৭ দিন' },
                { id: 'month', label: 'এই মাস' },
                { id: 'custom', label: 'কাস্টম' },
              ] as Array<{ id: DatePreset; label: string }>
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePresetClick(p.id)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dateRange.preset === p.id
                    ? 'bg-[#075E54] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {dateRange.preset === 'custom' ? (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={dateRange.from}
                max={dateRange.to}
                onChange={(e) =>
                  setDateRange((prev) => ({ ...prev, from: e.target.value }))
                }
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 tabular-nums"
                aria-label="শুরুর তারিখ"
              />
              <span className="text-slate-400">থেকে</span>
              <input
                type="date"
                value={dateRange.to}
                min={dateRange.from}
                onChange={(e) =>
                  setDateRange((prev) => ({ ...prev, to: e.target.value }))
                }
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800 tabular-nums"
                aria-label="শেষ তারিখ"
              />
            </div>
          ) : (
            <span className="text-xs text-slate-500 tabular-nums px-1">
              {formatShortDateBN(dateRange.from)} – {formatShortDateBN(dateRange.to)}
            </span>
          )}
        </div>
      </div>

      {/* ==================== TAB 1: OVERVIEW ==================== */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* KPI Strip */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 animate-pulse"
                >
                  <div className="h-3 w-24 bg-slate-200 rounded" />
                  <div className="h-7 w-28 bg-slate-200 rounded" />
                  <div className="h-3 w-20 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500 font-medium">মোট বিক্রি (Gross Sales)</p>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {formatBDT(kpis.grossSales)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  ডেলিভারড অর্ডার · {kpis.totalOrders}টি
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500 font-medium">কেনা খরচ (COGS)</p>
                <p className="text-2xl font-bold text-slate-900 tabular-nums">
                  {formatBDT(kpis.cogs)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  ক্রয় মূল্য (বিক্রীত স্টক)
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500 font-medium">মোট লাভ (Gross Profit)</p>
                <p className="text-2xl font-bold text-emerald-700 tabular-nums">
                  {formatBDT(kpis.grossProfit)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  মার্জিন ·{' '}
                  {kpis.grossSales > 0
                    ? `${((kpis.grossProfit / kpis.grossSales) * 100).toFixed(1)}%`
                    : '0%'}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-500 font-medium">পচন ও অন্যান্য খরচ</p>
                <p className="text-2xl font-bold text-amber-700 tabular-nums">
                  {formatBDT(kpis.totalExpenses)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  পচন {formatBDT(kpis.spoilageExpense)} · অন্যান্য{' '}
                  {formatBDT(kpis.otherExpense)}
                </p>
              </div>

              <div
                className={`border rounded-xl p-4 space-y-1 ${
                  kpis.netProfit >= 0
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-red-50 border-red-200'
                }`}
              >
                <p
                  className={`text-xs font-semibold ${
                    kpis.netProfit >= 0 ? 'text-emerald-800' : 'text-red-800'
                  }`}
                >
                  আসল নিট লাভ (Net Profit)
                </p>
                <p
                  className={`text-2xl font-bold tabular-nums ${
                    kpis.netProfit >= 0 ? 'text-[#075E54]' : 'text-red-700'
                  }`}
                >
                  {formatBDT(kpis.netProfit)}
                </p>
                <p
                  className={`text-xs tabular-nums ${
                    kpis.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {kpis.netProfit >= 0 ? 'লাভজনক' : 'ক্ষতি'} · সব খরচ বাদে
                </p>
              </div>
            </div>
          )}

          {/* Chart + Expense Breakdown Split */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    দৈনিক বিক্রি বনাম নিট লাভ
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Gross Sales বনাম Net Profit (৳ BDT)
                  </p>
                </div>
                <TrendingUp className="w-5 h-5 text-[#075E54] shrink-0" />
              </div>

              {loading ? (
                <div className="h-72 bg-slate-100 rounded-lg animate-pulse" />
              ) : dailyPnlSeries.length === 0 ? (
                <div className="h-72 flex flex-col items-center justify-center text-center text-slate-500 border border-dashed border-slate-200 rounded-lg p-6">
                  <FileSpreadsheet className="w-8 h-8 text-slate-300 mb-2" />
                  <p className="text-sm font-medium text-slate-700">
                    এই তারিখে কোনো অডিট ডেটা পাওয়া যায়নি
                  </p>
                  <p className="text-xs mt-1">
                    তারিখের রেঞ্জ পরিবর্তন করুন অথবা নতুন ক্রয় ও খরচ এন্ট্রি দিন।
                  </p>
                </div>
              ) : (
                <div className="w-full h-72 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={dailyPnlSeries}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 12, fill: '#475569' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#475569' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickFormatter={(v) => `৳${v}`}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E2E8F0',
                          fontSize: '12px',
                        }}
                        formatter={(value, name) => [
                          formatBDT(Number(value ?? 0)),
                          name === 'grossSales' ? 'মোট বিক্রি (Sales)' : 'নিট লাভ (Net Profit)',
                        ]}
                      />
                      <Legend
                        formatter={(val) =>
                          val === 'grossSales' ? 'মোট বিক্রি (Gross Sales)' : 'নিট লাভ (Net Profit)'
                        }
                        wrapperStyle={{ fontSize: '12px' }}
                      />
                      <Bar
                        dataKey="grossSales"
                        fill="#10B981"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={36}
                      />
                      <Line
                        type="monotone"
                        dataKey="netProfit"
                        stroke="#075E54"
                        strokeWidth={2.5}
                        dot={{ r: 3.5, fill: '#075E54' }}
                        activeDot={{ r: 5 }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Expense Breakdown */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">খরচের খাতওয়ারি হিসাব</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  expenses_ledger অনুযায়ী মোট খরচ
                </p>
                <div className="mt-4 divide-y divide-slate-100">
                  {EXPENSE_CATEGORIES.map((cat) => {
                    const amount = kpis.byCategory[cat];
                    const share =
                      kpis.totalExpenses > 0
                        ? Math.max(0, Math.min(100, (amount / kpis.totalExpenses) * 100))
                        : 0;
                    return (
                      <div key={cat} className="py-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                          <span className="text-slate-700 font-medium truncate">
                            {EXPENSE_CATEGORY_LABELS_BN[cat]}
                          </span>
                          <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                            {formatBDT(amount)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              cat === 'spoilage' ? 'bg-amber-500' : 'bg-[#075E54]'
                            }`}
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-2 tabular-nums">
                <span>পরিবহন খরচ (লট এন্ট্রি)</span>
                <span className="font-semibold text-slate-900">
                  {formatBDT(kpis.totalLogisticsCost)}
                </span>
              </div>
            </div>
          </div>

          {/* Daily Summary Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                দৈনিক লাভ-ক্ষতির সারাংশ
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {dailyPnlSeries.length} দিন
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">তারিখ</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">অর্ডার</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">মোট বিক্রি</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">কেনা (COGS)</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">মোট লাভ</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">পচন খরচ</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">অন্যান্য খরচ</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">নিট লাভ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={8} className="px-4 py-3">
                          <div className="h-5 bg-slate-100 rounded animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : dailyPnlSeries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                        নির্বাচিত তারিখের মধ্যে কোনো সারাংশ পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    dailyPnlSeries
                      .slice()
                      .reverse()
                      .map((row) => (
                        <tr key={row.date} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                            {formatShortDateBN(row.date)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700">{row.totalOrders}</td>
                          <td className="px-4 py-3 text-right font-medium text-slate-900">
                            {formatBDT(row.grossSales)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700">
                            {formatBDT(row.cogs)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-emerald-700">
                            {formatBDT(row.grossProfit)}
                          </td>
                          <td className="px-4 py-3 text-right text-amber-700">
                            {formatBDT(row.spoilageExpense)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700">
                            {formatBDT(row.otherExpense)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-bold ${
                              row.netProfit >= 0 ? 'text-[#075E54]' : 'text-red-700'
                            }`}
                          >
                            {formatBDT(row.netProfit)}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: PURCHASE & STOCK LOTS ==================== */}
      {activeTab === 'purchases' && (
        <div className="space-y-5">
          {/* Stock Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">মোট ক্রয় (পরিবহনসহ)</p>
              <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">
                {formatBDT(kpis.totalPurchaseValue)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">মোট পরিবহন খরচ</p>
              <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">
                {formatBDT(kpis.totalLogisticsCost)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">অবশিষ্ট স্টকের ক্রয়মূল্য</p>
              <p className="text-xl font-bold text-[#075E54] tabular-nums mt-1">
                {formatBDT(kpis.totalRemainingValue)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">মোট নষ্ট / পচা পরিমাণ</p>
              <p className="text-xl font-bold text-amber-700 tabular-nums mt-1">
                {formatQty(kpis.totalSpoiledQty)} একক
              </p>
            </div>
          </div>

          {/* Action Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">ক্রয় লট ও স্টক তালিকা</h2>
              <p className="text-xs text-slate-500">
                পচন লগ করলে স্বয়ংক্রিয়ভাবে expenses_ledger-এ spoilage খরচ হিসেবে যুক্ত হয়।
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPurchaseForm((v) => !v)}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {showPurchaseForm ? 'ফর্ম বন্ধ করুন' : 'নতুন ক্রয় লট'}
            </button>
          </div>

          {/* New Purchase Batch Form */}
          {showPurchaseForm && (
            <form
              onSubmit={handleCreateBatch}
              className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>পণ্য / সবজি</span>
                <select
                  required
                  value={batchForm.productId}
                  onChange={(e) =>
                    setBatchForm((prev) => ({ ...prev, productId: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
                >
                  <option value="">নির্বাচন করুন...</option>
                  {dataset.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>আড়ত / সাপ্লায়ারের নাম</span>
                <input
                  required
                  type="text"
                  maxLength={120}
                  placeholder="যেমন: কারওয়ান বাজার আড়ত"
                  value={batchForm.supplierName}
                  onChange={(e) =>
                    setBatchForm((prev) => ({ ...prev, supplierName: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900"
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>ক্রয়ের পরিমাণ (কেজি/পিস)</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0"
                  value={batchForm.purchasedQty}
                  onChange={(e) =>
                    setBatchForm((prev) => ({ ...prev, purchasedQty: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>প্রতি এককের ক্রয়মূল্য (৳)</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0"
                  value={batchForm.unitBuyPrice}
                  onChange={(e) =>
                    setBatchForm((prev) => ({ ...prev, unitBuyPrice: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>পরিবহন খরচ (৳)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={batchForm.logisticsCost}
                  onChange={(e) =>
                    setBatchForm((prev) => ({ ...prev, logisticsCost: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>ক্রয়ের তারিখ</span>
                <input
                  required
                  type="date"
                  value={batchForm.purchasedAt}
                  onChange={(e) =>
                    setBatchForm((prev) => ({ ...prev, purchasedAt: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>

              <div className="sm:col-span-2 lg:col-span-3 flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPurchaseForm(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingBatch}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                >
                  {savingBatch ? 'সংরক্ষণ হচ্ছে...' : 'লট সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          )}

          {/* Batches Table (NO Delete Buttons!) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">তারিখ</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">পণ্য ও সাপ্লায়ার</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">ক্রয়</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">অবশিষ্ট</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">পচা/নষ্ট</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">একক দর</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">পরিবহন</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">মোট মূল্য</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={9} className="px-4 py-3">
                          <div className="h-5 bg-slate-100 rounded animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : filteredBatches.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                        এই তারিখে কোনো ক্রয় লট নেই। উপরে “নতুন ক্রয় লট” থেকে যুক্ত করুন।
                      </td>
                    </tr>
                  ) : (
                    filteredBatches.map((b) => {
                      const pName = productNameMap[b.productId] || b.productId;
                      const unit = productUnitMap[b.productId] || '';
                      const totalValue = roundMoney2(
                        b.purchasedQty * b.unitBuyPrice + b.logisticsCost
                      );
                      const remainPct =
                        b.purchasedQty > 0
                          ? Math.max(0, Math.min(100, (b.remainingQty / b.purchasedQty) * 100))
                          : 0;
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {formatShortDateBN(b.purchasedAt)}
                          </td>
                          <td className="px-4 py-3 min-w-[180px]">
                            <div className="font-semibold text-slate-900">{pName}</div>
                            <div className="text-xs text-slate-500">
                              {b.supplierName} · লট #{b.id.slice(0, 6)}
                            </div>
                            <div className="h-1 w-28 bg-slate-100 rounded-full overflow-hidden mt-1.5">
                              <div
                                className="h-full bg-emerald-600 rounded-full"
                                style={{ width: `${remainPct}%` }}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right text-slate-800 whitespace-nowrap">
                            {formatQty(b.purchasedQty)} {unit}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-[#075E54] whitespace-nowrap">
                            {formatQty(b.remainingQty)} {unit}
                          </td>
                          <td className="px-4 py-3 text-right text-amber-700 whitespace-nowrap">
                            {formatQty(b.spoiledQty)} {unit}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-800 whitespace-nowrap">
                            {formatBDT(b.unitBuyPrice)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                            {formatBDT(b.logisticsCost)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                            {formatBDT(totalValue)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={b.remainingQty <= 0}
                                onClick={() => {
                                  setSpoilageBatch(b);
                                  setSpoilageQty('');
                                  setSpoilageNote('');
                                  setSpoilageDate(toLocalDateKey(new Date()));
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg disabled:opacity-40 whitespace-nowrap"
                              >
                                পচন লগ
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustBatch(b);
                                  setBatchAdjAmount('');
                                  setBatchAdjNote('');
                                }}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap"
                              >
                                সমন্বয়
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: EXPENSES & ADJUSTMENTS ==================== */}
      {activeTab === 'expenses' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                খরচ ও অডিট সমন্বয় লেজার
              </h2>
              <p className="text-xs text-slate-500">
                কোনো এন্ট্রি সরাসরি ডিলিট করা যায় না। ভুল হলে “সমন্বয়/ভয়েড” এন্ট্রি দিন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowExpenseForm((v) => !v)}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {showExpenseForm ? 'ফর্ম বন্ধ করুন' : 'নতুন খরচ এন্ট্রি'}
            </button>
          </div>

          {showExpenseForm && (
            <form
              onSubmit={handleCreateExpense}
              className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>খরচের খাত</span>
                <select
                  value={expenseForm.category}
                  onChange={(e) =>
                    setExpenseForm((prev) => ({
                      ...prev,
                      category: e.target.value as ExpenseCategory,
                    }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {EXPENSE_CATEGORY_LABELS_BN[c]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>টাকার পরিমাণ (৳)</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0"
                  value={expenseForm.amount}
                  onChange={(e) =>
                    setExpenseForm((prev) => ({ ...prev, amount: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>তারিখ</span>
                <input
                  required
                  type="date"
                  value={expenseForm.spentAt}
                  onChange={(e) =>
                    setExpenseForm((prev) => ({ ...prev, spentAt: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>বিবরণ / নোট</span>
                <input
                  required
                  type="text"
                  maxLength={350}
                  placeholder="যেমন: পলিথিন ও ব্যাগ ক্রয়"
                  value={expenseForm.note}
                  onChange={(e) =>
                    setExpenseForm((prev) => ({ ...prev, note: e.target.value }))
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900"
                />
              </label>

              <div className="sm:col-span-2 lg:col-span-4 flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowExpenseForm(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg disabled:opacity-60"
                >
                  {savingExpense ? 'সংরক্ষণ হচ্ছে...' : 'খরচ সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          )}

          {/* Category Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setExpenseCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                expenseCategoryFilter === 'all'
                  ? 'bg-[#075E54] text-white border-[#075E54]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              সব খাত ({filteredExpenses.length})
            </button>
            {EXPENSE_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setExpenseCategoryFilter(c)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  expenseCategoryFilter === c
                    ? 'bg-[#075E54] text-white border-[#075E54]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {EXPENSE_CATEGORY_LABELS_BN[c]}
              </button>
            ))}
          </div>

          {/* Expenses Table (NO Delete Buttons!) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">তারিখ</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">খাত</th>
                    <th className="px-4 py-3 font-semibold">বিবরণ ও অডিট নোট</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">পরিমাণ</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={5} className="px-4 py-3">
                          <div className="h-5 bg-slate-100 rounded animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : visibleExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                        নির্বাচিত ফিল্টারে কোনো খরচ বা সমন্বয় এন্ট্রি নেই।
                      </td>
                    </tr>
                  ) : (
                    visibleExpenses.map((entry) => {
                      const isAdjustment = entry.amount < 0 || entry.note.startsWith('[VOID/ADJ');
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {formatShortDateBN(entry.spentAt)}
                          </td>
                          <td className="px-4 py-3 text-slate-800 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                entry.category === 'spoilage'
                                  ? 'text-amber-700'
                                  : isAdjustment
                                    ? 'text-sky-700'
                                    : 'text-slate-700'
                              }`}
                            >
                              {EXPENSE_CATEGORY_LABELS_BN[entry.category]}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-700 max-w-md break-words">
                            {entry.note || '—'}
                            <span className="block text-[11px] text-slate-400">
                              ID #{entry.id.slice(0, 8)}
                            </span>
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-bold whitespace-nowrap ${
                              entry.amount < 0 ? 'text-emerald-700' : 'text-slate-900'
                            }`}
                          >
                            {formatBDT(entry.amount)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setVoidTarget(entry);
                                setVoidAmount(String(roundMoney2(-entry.amount)));
                                setVoidNote('ভুল এন্ট্রি সমন্বয়/ভয়েড');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              সমন্বয়/ভয়েড
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: CUSTOMER & ORDER AUDIT ==================== */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="অর্ডার নং, নাম, ফোন বা ঠিকানা খুঁজুন..."
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'সব' },
                { id: 'delivered', label: 'ডেলিভারড' },
                { id: 'pending', label: 'অপেক্ষমাণ' },
                { id: 'accepted', label: 'গৃহীত' },
                { id: 'cancelled', label: 'বাতিল' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setOrderStatusFilter(st.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    orderStatusFilter === st.id
                      ? 'bg-[#075E54] text-white border-[#075E54]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">অর্ডার</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">কাস্টমার</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">তারিখ</th>
                    <th className="px-4 py-3 font-semibold whitespace-nowrap">স্ট্যাটাস</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">মোট বিল</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">অডিট লাভ</th>
                    <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={7} className="px-4 py-3">
                          <div className="h-5 bg-slate-100 rounded animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                        নির্বাচিত তারিখ ও ফিল্টারে কোনো অর্ডার পাওয়া যায়নি।
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((order) => {
                      const itemsAudit = auditItemsByOrder[order.id] || [];
                      const hasAudit = itemsAudit.length > 0;
                      const profit = hasAudit
                        ? roundMoney2(itemsAudit.reduce((s, it) => s + it.lineProfit, 0))
                        : null;
                      return (
                        <tr
                          key={order.id}
                          onClick={() => setSelectedOrder(order)}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                            #{order.orderNumber}
                          </td>
                          <td className="px-4 py-3 min-w-[180px]">
                            <div className="font-medium text-slate-900">{order.customerName}</div>
                            <div className="text-xs text-slate-500">
                              {order.customerPhone || 'ফোন নেই'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                            {formatDateTimeBN(order.createdAt)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                ORDER_STATUS_TEXT_COLOR[order.status] || 'text-slate-600'
                              }`}
                            >
                              {ORDER_STATUS_LABELS[order.status] || order.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                            {formatBDT(order.totalAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                            {profit === null ? (
                              <span className="text-xs text-slate-400">অপেক্ষমাণ</span>
                            ) : (
                              <span className={profit >= 0 ? 'text-[#075E54]' : 'text-red-700'}>
                                {formatBDT(profit)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPrintOrder(order);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#075E54] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              রিসিট
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODALS ==================== */}

      {/* Spoilage Log Modal */}
      {spoilageBatch && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSpoilageBatch(null)}
        >
          <form
            onSubmit={handleSubmitSpoilage}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">পচন / নষ্ট লগ করুন</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {productNameMap[spoilageBatch.productId] || spoilageBatch.productId} · অবশিষ্ট:{' '}
                  {formatQty(spoilageBatch.remainingQty)} · ক্রয়মূল্য:{' '}
                  {formatBDT(spoilageBatch.unitBuyPrice)}/একক
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSpoilageBatch(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1 text-xs font-medium text-slate-700">
                <span>নষ্ট / পচা পরিমাণ</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={spoilageBatch.remainingQty}
                  value={spoilageQty}
                  onChange={(e) => setSpoilageQty(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>
              {Number(spoilageQty) > 0 && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 tabular-nums">
                  স্বয়ংক্রিয়ভাবে expenses_ledger (spoilage)-এ যুক্ত হবে:{' '}
                  <strong>
                    {formatBDT(
                      roundMoney2(Number(spoilageQty) * spoilageBatch.unitBuyPrice)
                    )}
                  </strong>
                </p>
              )}
              <label className="block space-y-1 text-xs font-medium text-slate-700">
                <span>তারিখ</span>
                <input
                  required
                  type="date"
                  value={spoilageDate}
                  onChange={(e) => setSpoilageDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-slate-700">
                <span>কারণ / নোট</span>
                <input
                  type="text"
                  maxLength={240}
                  placeholder="যেমন: গরমে নরম হয়ে গেছে"
                  value={spoilageNote}
                  onChange={(e) => setSpoilageNote(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSpoilageBatch(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={savingSpoilage}
                className="px-4 py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg disabled:opacity-60"
              >
                {savingSpoilage ? 'লগ হচ্ছে...' : 'পচন লগ সংরক্ষণ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Batch Adjustment Modal (Immutable Ledger Entry) */}
      {adjustBatch && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setAdjustBatch(null)}
        >
          <form
            onSubmit={handleSubmitBatchAdjustment}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">ক্রয় লটের সমন্বয় এন্ট্রি</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  মূল লট ডিলিট না করে আলাদা সমন্বয় এন্ট্রি যুক্ত করা হবে।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustBatch(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block space-y-1 text-xs font-medium text-slate-700">
                <span>সমন্বয় পরিমাণ (৳) — কমাতে হলে ঋণাত্মক (-) দিন</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  placeholder="যেমন: -150 বা 150"
                  value={batchAdjAmount}
                  onChange={(e) => setBatchAdjAmount(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-slate-700">
                <span>কারণ / বিবরণ</span>
                <input
                  required
                  type="text"
                  maxLength={240}
                  placeholder="যেমন: পরিবহন ভাড়া ভুল এন্ট্রি সমন্বয়"
                  value={batchAdjNote}
                  onChange={(e) => setBatchAdjNote(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAdjustBatch(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={savingBatchAdj}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg disabled:opacity-60"
              >
                {savingBatchAdj ? 'সংরক্ষণ হচ্ছে...' : 'সমন্বয় যুক্ত করুন'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Expense Void / Adjustment Modal (Immutable Ledger Entry) */}
      {voidTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setVoidTarget(null)}
        >
          <form
            onSubmit={handleSubmitVoidAdjustment}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  খরচ সমন্বয় / ভয়েড এন্ট্রি
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  রেফারেন্স #{voidTarget.id.slice(0, 8)} · মূল পরিমাণ:{' '}
                  {formatBDT(voidTarget.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              অডিট নিরাপত্তার জন্য মূল এন্ট্রিটি মুছে ফেলা হবে না। এর বিপরীতে একটি আলাদা সমন্বয়/ভয়েড এন্ট্রি যুক্ত হবে।
            </p>
            <div className="space-y-3">
              <label className="block space-y-1 text-xs font-medium text-slate-700">
                <span>সমন্বয় পরিমাণ (৳)</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  value={voidAmount}
                  onChange={(e) => setVoidAmount(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-slate-700">
                <span>সমন্বয়ের কারণ</span>
                <input
                  required
                  type="text"
                  maxLength={240}
                  value={voidNote}
                  onChange={(e) => setVoidNote(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 text-sm text-slate-900"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={savingVoid}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg disabled:opacity-60"
              >
                {savingVoid ? 'সংরক্ষণ হচ্ছে...' : 'সমন্বয়/ভয়েড সংরক্ষণ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Order & Customer Audit Detail Drawer */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex justify-end"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="bg-white w-full max-w-2xl h-full flex flex-col border-l border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-lg font-bold text-slate-900 tabular-nums">
                  অর্ডার অডিট #{selectedOrder.orderNumber}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatDateTimeBN(selectedOrder.createdAt)} ·{' '}
                  {ORDER_STATUS_LABELS[selectedOrder.status] || selectedOrder.status}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrintOrder(selectedOrder)}
                  className="px-3 py-2 text-xs font-semibold text-white bg-[#075E54] hover:bg-emerald-800 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4" />
                  58/80মিমি রিসিট
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="w-9 h-9 rounded-lg hover:bg-slate-100 text-slate-600 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {/* Customer Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-5 border-b border-slate-200 text-sm">
                <div>
                  <p className="text-xs text-slate-500">কাস্টমারের নাম</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {selectedOrder.customerName}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">ফোন নম্বর</p>
                  <p className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {selectedOrder.customerPhone || '—'}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-slate-500">ডেলিভারি ঠিকানা</p>
                  <p className="text-slate-800 mt-0.5">
                    {selectedOrder.customerAddress || 'ঠিকানা সংরক্ষিত নেই'}
                  </p>
                </div>
              </div>

              {/* Per-Item Profit Breakdown */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-bold text-slate-900">
                  আইটেমভিত্তিক ক্রয়-বিক্রয় ও লাভ
                </h4>
                {(() => {
                  const rows = auditItemsByOrder[selectedOrder.id] || [];
                  if (rows.length > 0) {
                    const totalLineProfit = roundMoney2(
                      rows.reduce((s, r) => s + r.lineProfit, 0)
                    );
                    return (
                      <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="px-3 py-2.5 font-semibold">পণ্য</th>
                              <th className="px-3 py-2.5 font-semibold text-right">পরিমাণ</th>
                              <th className="px-3 py-2.5 font-semibold text-right">কেনা দর</th>
                              <th className="px-3 py-2.5 font-semibold text-right">বিক্রয় দর</th>
                              <th className="px-3 py-2.5 font-semibold text-right">লাভ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 tabular-nums">
                            {rows.map((it) => (
                              <tr key={it.id}>
                                <td className="px-3 py-2.5 font-medium text-slate-900">
                                  {productNameMap[it.productId] || it.productId}
                                  {it.batchId && (
                                    <span className="block text-[11px] text-slate-400">
                                      লট #{it.batchId.slice(0, 6)}
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {formatQty(it.soldQty)}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {formatBDT(it.unitCostPrice)}
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-700">
                                  {formatBDT(it.unitSellPrice)}
                                </td>
                                <td
                                  className={`px-3 py-2.5 text-right font-semibold ${
                                    it.lineProfit >= 0 ? 'text-[#075E54]' : 'text-red-700'
                                  }`}
                                >
                                  {formatBDT(it.lineProfit)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot className="bg-emerald-50/70 border-t border-emerald-200 tabular-nums">
                            <tr>
                              <td colSpan={4} className="px-3 py-2.5 font-bold text-slate-900">
                                মোট আইটেম লাভ
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-[#075E54]">
                                {formatBDT(totalLineProfit)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    );
                  }
                  return (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <p className="text-xs text-slate-500 bg-slate-50 px-3 py-2 border-b border-slate-200">
                        order_items_audit টেবিলে এই অর্ডারের ক্রয়মূল্য এখনও লগ হয়নি — অর্ডার আইটেমের বিক্রয় তালিকা দেখানো হচ্ছে:
                      </p>
                      <div className="divide-y divide-slate-100 text-sm">
                        {selectedOrder.rawItems.map((it, idx) => (
                          <div
                            key={`${it.productId || idx}`}
                            className="px-3 py-2.5 flex items-center justify-between gap-2 tabular-nums"
                          >
                            <span className="text-slate-800">
                              {it.name || (it.productId ? productNameMap[it.productId] : 'পণ্য')}{' '}
                              <span className="text-xs text-slate-500">
                                ({formatQty(Number(it.qty || 0))} {it.unit || ''})
                              </span>
                            </span>
                            <span className="font-semibold text-slate-900">
                              {formatBDT(
                                Number(
                                  it.lineTotal || Number(it.qty || 0) * Number(it.unitPrice || 0)
                                )
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Customer Order History */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <h4 className="text-sm font-bold text-slate-900">
                  এই কাস্টমারের অর্ডার হিস্ট্রি ({selectedCustomerHistory.length}টি)
                </h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {selectedCustomerHistory.slice(0, 15).map((hist) => (
                    <div
                      key={hist.id}
                      onClick={() => setSelectedOrder(hist)}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm cursor-pointer hover:bg-slate-50 ${
                        hist.id === selectedOrder.id ? 'bg-emerald-50/60' : 'bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900 tabular-nums">
                          #{hist.orderNumber}
                        </span>
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-600 tabular-nums">
                          {formatShortDateBN(hist.createdAt)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 tabular-nums">
                        <span
                          className={`text-xs font-semibold ${
                            ORDER_STATUS_TEXT_COLOR[hist.status] || 'text-slate-600'
                          }`}
                        >
                          {ORDER_STATUS_LABELS[hist.status] || hist.status}
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatBDT(hist.totalAmount)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Thermal Receipt Preview & Print Modal */}
      {printOrder && (
        <AuditThermalReceiptModal
          order={printOrder}
          auditItems={auditItemsByOrder[printOrder.id] || []}
          productNameMap={productNameMap}
          shopName={shopName}
          shopPhone={shopPhone}
          onClose={() => setPrintOrder(null)}
        />
      )}
    </div>
  );
};
