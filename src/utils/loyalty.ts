import type { ShopSettings } from '../types';

export interface LoyaltyCalcResult {
  enabled: boolean;
  availablePoints: number;
  pointsUnit: number;
  moneyValue: number;
  earnSpendUnit: number;
  earnPointsRate: number;
  maxRedeemablePoints: number;
  maxDiscount: number;
  canRedeem: boolean;
  redeemedPoints: number;
  pointsDiscount: number;
  finalTotal: number;
  earnedPoints: number;
}

/**
 * Pure helper mirroring the server-side `apply_order_loyalty_points` SQL math.
 * Redemption is strictly opt-in: when `optInRedeem` is false, redeemedPoints = 0
 * and finalTotal equals the full bill (subtotal + deliveryCharge).
 */
export function calculateLoyaltyBreakdown(
  settings: Pick<
    ShopSettings,
    | 'loyaltyEnabled'
    | 'loyaltyPointsUnit'
    | 'loyaltyMoneyValue'
    | 'loyaltyEarnSpendUnit'
    | 'loyaltyEarnPoints'
  >,
  subtotal: number,
  deliveryCharge: number,
  availablePointsRaw: number,
  optInRedeem: boolean
): LoyaltyCalcResult {
  const enabled = Boolean(settings.loyaltyEnabled);
  const availablePoints = Math.max(0, Math.floor(Number(availablePointsRaw) || 0));
  const pointsUnit = Math.max(1, Math.floor(Number(settings.loyaltyPointsUnit) || 10));
  const moneyValue = Math.max(1, Math.floor(Number(settings.loyaltyMoneyValue) || 10));
  const earnSpendUnit = Math.max(1, Math.floor(Number(settings.loyaltyEarnSpendUnit) || 100));
  const earnPointsRate = Math.max(0, Math.floor(Number(settings.loyaltyEarnPoints) || 0));

  const billBefore = Math.max(0, Math.round(subtotal + deliveryCharge));

  const maxUnitsByBalance = Math.floor(availablePoints / pointsUnit);
  const maxUnitsByBill = Math.floor(billBefore / moneyValue);
  const maxUnits = enabled ? Math.max(0, Math.min(maxUnitsByBalance, maxUnitsByBill)) : 0;

  const maxRedeemablePoints = maxUnits * pointsUnit;
  const maxDiscount = maxUnits * moneyValue;
  const canRedeem = enabled && maxUnits > 0;

  const redeemedPoints = optInRedeem && canRedeem ? maxRedeemablePoints : 0;
  const pointsDiscount = optInRedeem && canRedeem ? maxDiscount : 0;
  const finalTotal = Math.max(0, billBefore - pointsDiscount);

  const earnedPoints =
    earnPointsRate > 0 && subtotal > 0
      ? Math.floor(subtotal / earnSpendUnit) * earnPointsRate
      : 0;

  return {
    enabled,
    availablePoints,
    pointsUnit,
    moneyValue,
    earnSpendUnit,
    earnPointsRate,
    maxRedeemablePoints,
    maxDiscount,
    canRedeem,
    redeemedPoints,
    pointsDiscount,
    finalTotal,
    earnedPoints,
  };
}

/**
 * Proportional point estimate for displaying on individual product cards & quantity sheets.
 * Mirrors the admin's earn rate (`loyaltyEarnPoints` per `loyaltyEarnSpendUnit` BDT).
 * Exact order-level awarding uses `floor(subtotal / earnSpendUnit) * earnPoints`.
 */
export function estimateProductPoints(
  settings: Pick<ShopSettings, 'loyaltyEarnSpendUnit' | 'loyaltyEarnPoints'>,
  amount: number
): number {
  const spendUnit = Math.max(1, Math.floor(Number(settings.loyaltyEarnSpendUnit) || 100));
  const earnPointsRate = Math.max(0, Math.floor(Number(settings.loyaltyEarnPoints) || 0));
  if (earnPointsRate <= 0 || !Number.isFinite(amount) || amount <= 0) return 0;
  const raw = (amount * earnPointsRate) / spendUnit;
  if (raw > 0 && raw < 0.1) return Math.round(raw * 100) / 100;
  return Math.round(raw * 10) / 10;
}

