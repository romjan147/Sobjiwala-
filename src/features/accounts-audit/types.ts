export type ExpenseCategory =
  | 'spoilage'
  | 'packaging'
  | 'rider'
  | 'rent'
  | 'utilities'
  | 'other';

export const EXPENSE_CATEGORIES: ReadonlyArray<ExpenseCategory> = [
  'spoilage',
  'packaging',
  'rider',
  'rent',
  'utilities',
  'other',
];

export const EXPENSE_CATEGORY_LABELS_BN: Record<ExpenseCategory, string> = {
  spoilage: 'পচন / নষ্ট (Spoilage)',
  packaging: 'প্যাকিং খরচ',
  rider: 'রাইডার পেমেন্ট',
  rent: 'দোকান ভাড়া',
  utilities: 'বিদ্যুৎ / পানি / ইন্টারনেট',
  other: 'অন্যান্য / সমন্বয়',
};

export type AuditTab = 'overview' | 'purchases' | 'expenses' | 'orders';

export type DatePreset = 'today' | '7d' | 'month' | 'custom';

export interface DateRangeFilter {
  preset: DatePreset;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

export interface AuditAuthResult {
  authorized: boolean;
  reason: 'ok' | 'unauthenticated' | 'not_admin' | 'missing_table' | 'error';
  userId?: string;
  email?: string;
  role?: string | null;
  detail?: string;
}

export interface AuditProduct {
  id: string;
  name: string;
  unit: string;
  currentPrice: number;
}

export interface PurchaseBatch {
  id: string;
  productId: string;
  supplierName: string;
  purchasedQty: number;
  remainingQty: number;
  spoiledQty: number;
  unitBuyPrice: number;
  logisticsCost: number;
  purchasedAt: string;
}

export interface OrderItemAudit {
  id: string;
  orderId: string;
  productId: string;
  batchId: string | null;
  soldQty: number;
  unitSellPrice: number;
  unitCostPrice: number;
  lineProfit: number;
}

export interface ExpenseEntry {
  id: string;
  category: ExpenseCategory;
  amount: number;
  note: string;
  spentAt: string;
}

export interface DailyAuditSummary {
  auditDate: string; // YYYY-MM-DD
  totalOrders: number;
  grossSales: number;
  cogs: number;
  grossProfit: number;
}

export interface AuditOrderItemFallback {
  productId?: string;
  name?: string;
  qty?: number;
  unit?: string;
  unitPrice?: number;
  lineTotal?: number;
}

export interface AuditOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  status: string;
  totalAmount: number;
  deliveryCharge: number;
  discount: number;
  createdAt: string;
  rawItems: AuditOrderItemFallback[];
}

export interface CreatePurchaseBatchInput {
  productId: string;
  supplierName: string;
  purchasedQty: number;
  unitBuyPrice: number;
  logisticsCost: number;
  purchasedAt: string; // YYYY-MM-DD or ISO
}

export interface LogSpoilageInput {
  batch: PurchaseBatch;
  productName: string;
  spoiledQty: number;
  note: string;
  spentAt: string; // YYYY-MM-DD or ISO
}

export interface CreateExpenseInput {
  category: ExpenseCategory;
  amount: number;
  note: string;
  spentAt: string; // YYYY-MM-DD or ISO
}

export interface AuditDataset {
  products: AuditProduct[];
  purchaseBatches: PurchaseBatch[];
  orderItemsAudit: OrderItemAudit[];
  expenses: ExpenseEntry[];
  dailySummary: DailyAuditSummary[];
  orders: AuditOrder[];
  missingTables: string[];
}
