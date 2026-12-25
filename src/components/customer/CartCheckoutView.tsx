import React, { useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
  Truck,
  CheckCircle2,
  Banknote,
  Smartphone,
  Phone,
  MessageCircle,
  ShoppingBag,
  ArrowLeft,
  Gift,
  Coins,
  Clock,
  FileText,
} from 'lucide-react';
import {
  DEFAULT_DELIVERY_MODES,
  type CartItem,
  type DeliveryMode,
  type DeliveryType,
  type Order,
  type PaymentMethod,
  type PolicyKey,
  type Product,
  type SavedAddress,
  type ShopSettings,
} from '../../types';
import {
  buildWhatsAppLink,
  generateOrderNumber,
  roundMoney,
} from '../../utils/bengali';
import { buildAreasPayload, mapOrderRow, supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { DEFAULT_LAT, DEFAULT_LNG, LocationMap } from '../LocationMap';
import { VegVisual } from '../VegVisual';
import { CallOptionsModal, type CallTarget } from '../CallOptionsModal';
import { PoliciesModal } from './PoliciesModal';
import { calculateLoyaltyBreakdown, estimateProductPoints } from '../../utils/loyalty';
import {
  MAX_SAVED_ADDRESSES,
  findDuplicateAddress,
  getProductDiscount,
  matchAreaByAddress,
} from '../../utils/pricing';

interface CartCheckoutViewProps {
  cart: CartItem[];
  products: Product[];
  settings: ShopSettings;
  addresses: SavedAddress[];
  shopOpen: boolean;
  nowMs?: number;
  onSettingsChange?: (next: ShopSettings) => void;
  onUpdateQty: (productId: string, qty: number) => void;
  onRemoveItem: (productId: string) => void;
  onSyncCartPrices: () => void;
  onClearCart: () => void;
  onOpenQtyPicker: (product: Product, currentQty: number) => void;
  onGoToShop: () => void;
  onGoToOrders: () => void;
  onOrderPlaced?: (order: Order) => void;
  onAddressAdded?: (addr: SavedAddress) => void;
  onBack?: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export const CartCheckoutView: React.FC<CartCheckoutViewProps> = ({
  cart,
  products,
  settings,
  addresses,
  shopOpen,
  nowMs,
  onSettingsChange,
  onUpdateQty,
  onRemoveItem,
  onSyncCartPrices,
  onClearCart,
  onOpenQtyPicker,
  onGoToShop,
  onGoToOrders,
  onOrderPlaced,
  onAddressAdded,
  onBack,
  onToast,
}) => {
  const { firebaseUser, profile, refreshProfile } = useAuth();
  const { tr, num, taka, qty, unitLabel, productName, slotLabel, addrLabelText } = useLanguage();
  const activeModes: DeliveryMode[] = useMemo(() => {
    const src =
      settings.deliveryModes && settings.deliveryModes.length > 0
        ? settings.deliveryModes
        : DEFAULT_DELIVERY_MODES;
    const enabled = src.filter((m) => m.isActive);
    return enabled.length > 0 ? enabled : DEFAULT_DELIVERY_MODES;
  }, [settings.deliveryModes]);
  const [selectedModeId, setSelectedModeId] = useState<string>(activeModes[0]?.id || 'flexible');
  const [customDeliveryTime, setCustomDeliveryTime] = useState<string>('');
  const [paymentMethod] = useState<PaymentMethod>('cod');
  const [note, setNote] = useState('');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [policyModalKey, setPolicyModalKey] = useState<PolicyKey | null>(null);

  // Live map + address state (always auto-locates customer first on checkout)
  const [addrLabel, setAddrLabel] = useState('বাসা');
  const [addrText, setAddrText] = useState('');
  const [pinLat, setPinLat] = useState<number>(DEFAULT_LAT);
  const [pinLng, setPinLng] = useState<number>(DEFAULT_LNG);
  const [detectedAddressHint, setDetectedAddressHint] = useState('');
  const [saveAddressForFuture, setSaveAddressForFuture] = useState(false);
  const addrManuallyEditedRef = useRef(false);

  const [submitting, setSubmitting] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const [redeemPointsOptIn, setRedeemPointsOptIn] = useState(false);
  const [showPreorderConfirm, setShowPreorderConfirm] = useState(false);

  const areasList = settings.areasConfig?.areas || [];
  const currentAreaId = (firebaseUser?.id && settings.areasConfig?.userAreaMap?.[firebaseUser.id]) || '';
  const discOpts = useMemo(
    () => ({ userId: firebaseUser?.id, nowMs }),
    [firebaseUser?.id, nowMs]
  );

  const saveCustomerArea = async (areaId: string, silent = false) => {
    if (!firebaseUser || areasList.length === 0) return;
    try {
      const nextMap = { ...(settings.areasConfig?.userAreaMap || {}) };
      if (areaId) nextMap[firebaseUser.id] = areaId;
      else delete nextMap[firebaseUser.id];
      const nextConfig = {
        areas: areasList,
        userAreaMap: nextMap,
        allowUnassignedDiscount: Boolean(settings.areasConfig?.allowUnassignedDiscount),
      };
      const { error } = await supabase
        .from('settings')
        .upsert(buildAreasPayload(nextConfig));
      if (!error) {
        onSettingsChange?.({ ...settings, areasConfig: nextConfig });
        if (!silent) {
          onToast(tr('এলাকা আপডেট হয়েছে।', 'Area updated.'), 'success');
        }
      }
    } catch {
      // ignore non-blocking area save error
    }
  };

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  // Detect live price or availability changes against cart snapshots
  const changedItems = useMemo(() => {
    return cart.filter((item) => {
      const live = productMap.get(item.productId);
      if (!live) return true;
      if (!live.isAvailable || live.stockQty === 0 || live.isHidden) return true;
      const effective = getProductDiscount(live, settings, discOpts).finalPrice;
      return effective !== item.price;
    });
  }, [cart, productMap, settings, discOpts]);

  const subtotal = useMemo(() => {
    return roundMoney(
      cart.reduce((sum, item) => {
        const live = productMap.get(item.productId);
        const unitPrice = live ? getProductDiscount(live, settings, discOpts).finalPrice : item.price;
        return sum + unitPrice * item.qty;
      }, 0)
    );
  }, [cart, productMap, settings, discOpts]);

  const selectedMode =
    activeModes.find((m) => m.id === selectedModeId) || activeModes[0];
  const getModeCharge = (mode: DeliveryMode) => {
    if (mode.freeAboveMinOrder && subtotal >= settings.freeDeliveryMinOrder) return 0;
    return Math.max(0, Number(mode.charge) || 0);
  };
  const deliveryCharge = selectedMode ? getModeCharge(selectedMode) : 0;
  const effectiveDeliveryType: DeliveryType = deliveryCharge === 0 ? 'free' : 'paid';
  const billBeforeDiscount = subtotal + deliveryCharge;
  const loyalty = useMemo(
    () =>
      calculateLoyaltyBreakdown(
        settings,
        subtotal,
        deliveryCharge,
        profile?.loyaltyPoints ?? 0,
        redeemPointsOptIn
      ),
    [settings, subtotal, deliveryCharge, profile?.loyaltyPoints, redeemPointsOptIn]
  );
  const grandTotal = loyalty.finalTotal;

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId);
  const hasValidAddress = selectedAddress
    ? selectedAddress.addressText.trim().length >= 3
    : addrText.trim().length >= 5;

  const hasUnavailableItems = cart.some((item) => {
    const live = productMap.get(item.productId);
    return !live || !live.isAvailable || live.stockQty === 0 || live.isHidden;
  });

  const executePlaceOrder = async (isPreorder: boolean) => {
    if (!firebaseUser || !profile) return;
    setShowPreorderConfirm(false);
    setSubmitting(true);
    try {
      let finalAddressText = '';
      let finalLat = pinLat;
      let finalLng = pinLng;

      if (selectedAddress) {
        finalAddressText = selectedAddress.addressText;
        finalLat = selectedAddress.lat;
        finalLng = selectedAddress.lng;
      } else {
        finalAddressText = addrText.trim().replace(/\s+/g, ' ').slice(0, 400);
        if (saveAddressForFuture) {
          const dup = findDuplicateAddress(addresses, finalAddressText);
          if (dup) {
            // Reuse existing address without creating a duplicate
            finalLat = dup.lat;
            finalLng = dup.lng;
          } else if (addresses.length >= MAX_SAVED_ADDRESSES) {
            onToast(
              tr(
                `সর্বোচ্চ ${num(MAX_SAVED_ADDRESSES)}টি ঠিকানা সেভ থাকে, তাই এটি নতুন করে সেভ করা হয়নি।`,
                `Max ${num(MAX_SAVED_ADDRESSES)} saved addresses reached; order placed without saving a new one.`
              ),
              'info'
            );
          } else {
            const newId = `addr_${Date.now()}`;
            const cleanLabel = addrLabel.trim().slice(0, 40) || 'বাসা';
            const isDefault = addresses.length === 0;
            const { error: addrErr } = await supabase.from('addresses').insert({
              id: newId,
              user_id: firebaseUser.id,
              label: cleanLabel,
              address_text: finalAddressText,
              lat: pinLat,
              lng: pinLng,
              is_default: isDefault,
            });
            if (addrErr) {
              console.error('Address save warning:', addrErr);
            } else {
              onAddressAdded?.({
                id: newId,
                userId: firebaseUser.id,
                label: cleanLabel,
                addressText: finalAddressText,
                lat: pinLat,
                lng: pinLng,
                isDefault,
              });
            }
          }
        }
      }

      // Auto-group customer by area if typed/selected address matches an area name
      if (areasList.length > 0) {
        const matched = matchAreaByAddress(finalAddressText, areasList);
        if (matched && matched.id !== currentAreaId) {
          void saveCustomerArea(matched.id, true);
        }
      }

      const orderId = `ord_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const orderNumber = generateOrderNumber();

      const phoneVal = (customerPhone || profile.phone).trim();
      const items = cart.map((item) => {
        const live = productMap.get(item.productId);
        const unitPrice = live ? getProductDiscount(live, settings, discOpts).finalPrice : item.price;
        return {
          productId: item.productId,
          name: live ? live.name : item.name,
          unit: item.unit,
          qty: item.qty,
          price: unitPrice,
          lineTotal: roundMoney(unitPrice * item.qty),
        };
      });

      const finalNote = isPreorder
        ? `[অগ্রিম অর্ডার] ${note.trim()}`.trim().slice(0, 400)
        : note.trim().slice(0, 400);

      const resolvedSlotText = isPreorder
        ? 'আগামীকাল সকাল ৭:০০ – ৮:০০ (অগ্রিম অর্ডার)'
        : selectedMode?.isCustom
        ? `কাস্টম সময়: ${customDeliveryTime.trim()}`
        : selectedMode
        ? tr(selectedMode.labelBn, selectedMode.labelEn)
        : settings.deliverySlots[0] || 'নির্ধারিত সময়';

      const insertPayload = {
        id: orderId,
        order_number: orderNumber,
        user_id: firebaseUser.id,
        customer_name: profile.name.slice(0, 100),
        customer_phone: phoneVal.slice(0, 20),
        items,
        subtotal,
        delivery_type: effectiveDeliveryType,
        delivery_slot: resolvedSlotText.slice(0, 140),
        delivery_charge: deliveryCharge,
        total: billBeforeDiscount,
        address_text: finalAddressText,
        lat: Number(finalLat.toFixed(6)),
        lng: Number(finalLng.toFixed(6)),
        note: finalNote,
        payment_method: paymentMethod,
        status: 'pending',
        cancel_reason: '',
      };

      const { data: inserted, error: orderErr } = await supabase
        .from('orders')
        .insert(insertPayload)
        .select('*')
        .single();

      if (orderErr) {
        throw new Error(orderErr.message);
      }

      let finalOrder = mapOrderRow(inserted as Record<string, unknown>);

      // Apply opt-in loyalty redemption & earning atomically via server RPC
      const requestedRedeem = redeemPointsOptIn ? loyalty.redeemedPoints : 0;
      const { data: loyaltyRes, error: loyaltyErr } = await supabase.rpc(
        'apply_order_loyalty_points',
        {
          target_order_id: orderId,
          requested_redeem_points: requestedRedeem,
        }
      );

      if (!loyaltyErr && loyaltyRes && typeof loyaltyRes === 'object') {
        const resObj = loyaltyRes as Record<string, unknown>;
        finalOrder = {
          ...finalOrder,
          total: Number(resObj.total ?? finalOrder.total),
          pointsRedeemed: Number(resObj.points_redeemed ?? 0),
          pointsDiscount: Number(resObj.points_discount ?? 0),
          pointsEarned: Number(resObj.points_earned ?? 0),
        };
        await refreshProfile();
      } else if (loyaltyErr) {
        console.warn('Loyalty RPC error:', loyaltyErr.message);
        if (requestedRedeem > 0 || loyalty.earnedPoints > 0) {
          onToast(
            tr(
              'অর্ডার সফল হয়েছে, তবে পয়েন্ট যোগ করতে Supabase SQL Editor-এ supabase_loyalty_fix.sql ফাইলটি একবার Run করুন।',
              'Order placed, but run supabase_loyalty_fix.sql once in Supabase SQL Editor to enable point crediting.'
            ),
            'info'
          );
        }
      }

      onOrderPlaced?.(finalOrder);
      setPlacedOrder(finalOrder);
      setRedeemPointsOptIn(false);
      onClearCart();
      onToast(
        (finalOrder.pointsEarned ?? 0) > 0
          ? tr(
              `আপনার অর্ডার সফল হয়েছে এবং +${num(finalOrder.pointsEarned ?? 0)} পয়েন্ট যোগ হয়েছে!`,
              `Order placed and +${num(finalOrder.pointsEarned ?? 0)} points added!`
            )
          : tr('আপনার অর্ডার সফলভাবে গ্রহণ করা হয়েছে!', 'Your order has been placed successfully!'),
        'success'
      );
    } catch (error) {
      onToast((error as Error)?.message || tr('অর্ডার পাঠাতে সমস্যা হয়েছে।', 'Could not place your order.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!firebaseUser || !profile) return;
    if (cart.length === 0) return;
    if (hasUnavailableItems) {
      onToast(tr('কার্টে এমন পণ্য আছে যা আজ নেই। অনুগ্রহ করে বাদ দিন।', 'Some items in your cart are unavailable today. Please remove them.'), 'error');
      return;
    }
    if (changedItems.length > 0) {
      onSyncCartPrices();
      onToast(tr('দাম আপডেট হয়েছে, নতুন বিল দেখে আবার নিশ্চিত করুন।', 'Prices updated. Please review the new total and confirm again.'), 'info');
      return;
    }
    const phoneVal = (customerPhone || profile.phone).trim();
    if (phoneVal.replace(/\D/g, '').length < 10) {
      onToast(tr('অনুগ্রহ করে আপনার সঠিক মোবাইল নম্বর দিন।', 'Please enter a valid mobile number.'), 'error');
      return;
    }
    if (!hasValidAddress) {
      onToast(tr('ঠিকানা ছাড়া অর্ডার নিশ্চিত করা যাবে না। অনুগ্রহ করে ঠিকানা ও লোকেশন দিন।', 'Please enter your delivery address and location to confirm the order.'), 'error');
      return;
    }
    if (shopOpen && selectedMode?.isCustom && customDeliveryTime.trim().length < 2) {
      onToast(
        tr('অনুগ্রহ করে আপনার পছন্দের কাস্টম ডেলিভারি সময় লিখুন।', 'Please enter your preferred custom delivery time.'),
        'error'
      );
      return;
    }
    if (submitting) return;
    if (!shopOpen) {
      setShowPreorderConfirm(true);
      return;
    }
    await executePlaceOrder(false);
  };

  // Thank You Screen after placing order
  if (placedOrder) {
    return (
      <div className="max-w-lg mx-auto py-8 pb-28 animate-fade-in">
        <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 text-center space-y-5">
          <div className="w-20 h-20 mx-auto rounded-full bg-[#DCF8C6] text-[#075E54] flex items-center justify-center">
            <CheckCircle2 className="w-11 h-11" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold text-[#111B21]">
              {tr('ধন্যবাদ! অর্ডার সম্পন্ন হয়েছে', 'Thank you! Order placed')}
            </h2>
            <p className="text-base text-[#54656F]">
              {tr('অর্ডার নম্বর', 'Order number')}:{' '}
              <span className="font-bold text-[#075E54] tabular-nums">{placedOrder.orderNumber}</span>
            </p>
            <p className="text-sm text-[#54656F]">
              {tr('বর্তমান অবস্থা', 'Current status')}:{' '}
              <span className="font-semibold text-amber-700">{tr('অপেক্ষমাণ', 'Pending')}</span>.{' '}
              {tr(
                'দোকানদার অর্ডার গ্রহণ করলে আপনাকে জানানো হবে।',
                'You will be notified when the shop accepts your order.'
              )}
            </p>
          </div>

          <div className="bg-[#F6F8F7] rounded-2xl p-4 text-left space-y-2 text-sm">
            {(placedOrder.pointsDiscount ?? 0) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>
                  {tr(
                    `পয়েন্ট ছাড় (${num(placedOrder.pointsRedeemed ?? 0)} পয়েন্ট)`,
                    `Points Discount (${num(placedOrder.pointsRedeemed ?? 0)} pts)`
                  )}
                </span>
                <span className="font-bold tabular-nums">−{taka(placedOrder.pointsDiscount ?? 0)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#54656F]">{tr('সর্বমোট বিল', 'Total Bill')}</span>
              <span className="font-bold text-[#111B21] tabular-nums">{taka(placedOrder.total)}</span>
            </div>
            {(placedOrder.pointsEarned ?? 0) > 0 && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-bold">
                <span className="flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-yellow-300 shrink-0" />
                  {tr('আপনার অ্যাকাউন্টে যোগ হয়েছে', 'Added to your account')}
                </span>
                <span className="tabular-nums text-yellow-200">
                  +{num(placedOrder.pointsEarned ?? 0)} {tr('পয়েন্ট', 'pts')}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#54656F]">{tr('পেমেন্ট', 'Payment')}</span>
              <span className="font-semibold text-[#111B21]">{tr('ক্যাশ অন ডেলিভারি', 'Cash on Delivery')}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#54656F] shrink-0">{tr('ডেলিভারি সময়', 'Delivery time')}</span>
              <span className="font-medium text-[#111B21] text-right">{slotLabel(placedOrder.deliverySlot)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-2">
            <button
              type="button"
              onClick={onGoToOrders}
              className="w-full min-h-[52px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold transition-colors"
            >
              {tr('আমার অর্ডার দেখুন', 'View My Orders')}
            </button>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() =>
                  setCallTarget({
                    name: settings.shopName,
                    roleLabel: tr('দোকান', 'Shop'),
                    phone: settings.phone,
                    whatsapp: settings.whatsapp,
                    message: tr(
                      `আসসালামু আলাইকুম, আমার অর্ডার নম্বর ${placedOrder.orderNumber} সম্পর্কে জানতে চাই।`,
                      `Assalamu Alaikum, I have a question about order ${placedOrder.orderNumber}.`
                    ),
                  })
                }
                className="min-h-[46px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-semibold flex items-center justify-center gap-2 text-sm"
              >
                <Phone className="w-4 h-4 text-[#075E54]" />
                {tr('দোকানে কল করুন', 'Call Shop')}
              </button>
              <a
                href={buildWhatsAppLink(
                  settings.whatsapp,
                  tr(
                    `আসসালামু আলাইকুম, আমার অর্ডার নম্বর ${placedOrder.orderNumber} সম্পর্কে জানতে চাই।`,
                    `Assalamu Alaikum, I have a question about order ${placedOrder.orderNumber}.`
                  )
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[46px] rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] text-[#075E54] font-semibold flex items-center justify-center gap-2 text-sm"
              >
                <MessageCircle className="w-4 h-4" />
                {tr('হোয়াটসঅ্যাপ', 'WhatsApp')}
              </a>
            </div>
          </div>
        </div>
        {callTarget && <CallOptionsModal target={callTarget} onClose={() => setCallTarget(null)} />}
      </div>
    );
  }

  // Empty cart state
  if (cart.length === 0) {
    return (
      <div className="space-y-4 pb-24 animate-fade-in">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack ?? onGoToShop}
            aria-label={tr('পিছনে যান', 'Go back')}
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] hover:bg-slate-50 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="text-xl font-bold text-[#111B21]">{tr('কার্ট', 'Cart')}</h2>
        </div>
        <div className="max-w-md mx-auto py-12 text-center space-y-5">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-white border border-slate-200 flex items-center justify-center text-[#128C7E]">
            <ShoppingBag className="w-10 h-10" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold text-[#111B21]">{tr('আপনার কার্ট খালি', 'Your cart is empty')}</h2>
            <p className="text-base text-[#54656F]">{tr('তাজা পণ্য বাছাই করে কার্টে যোগ করুন।', 'Browse fresh items and add them to your cart.')}</p>
          </div>
          <button
            type="button"
            onClick={onGoToShop}
            className="min-h-[50px] px-8 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold text-base transition-colors"
          >
            {tr('বাজার দেখুন', 'Browse Market')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-32 lg:pb-12 animate-fade-in">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack ?? onGoToShop}
            aria-label={tr('পিছনে যান', 'Go back')}
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-[#111B21] hover:bg-slate-50 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="text-xl sm:text-2xl font-bold text-[#111B21] leading-snug">{tr('কার্ট ও চেকআউট', 'Cart & Checkout')}</h2>
        </div>
        <button
          type="button"
          onClick={onGoToShop}
          className="text-xs sm:text-sm font-semibold text-[#128C7E] hover:underline whitespace-nowrap shrink-0"
        >
          {tr('+ আরও পণ্য', '+ Add more')}
        </button>
      </div>

      {!shopOpen && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 font-semibold flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
          <span className="text-sm leading-relaxed">
            {settings.shopClosedNotice ||
              tr(
                'এখন দোকান বন্ধ আছে। আপনি চাইলে অগ্রিম অর্ডার করে রাখতে পারেন; সকাল ৭টা থেকে ৮টার মধ্যে ডেলিভারি পেয়ে যাবেন।',
                'The shop is currently closed. You can place a pre-order now for delivery tomorrow between 7:00 AM and 8:00 AM.'
              )}
          </span>
        </div>
      )}

      {/* Price / stock change warning */}
      {changedItems.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
          <div className="flex items-start gap-2.5 text-amber-900 text-sm font-semibold">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
            <span>
              {tr(
                'কার্টে থাকা কিছু পণ্যের দাম বা স্টক পরিবর্তন হয়েছে। অনুগ্রহ করে নতুন দাম আপডেট করে নিন।',
                'Prices or stock for some cart items changed. Please accept the latest prices.'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={onSyncCartPrices}
            className="min-h-[40px] px-4 rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700"
          >
            {tr('নতুন দাম গ্রহণ করুন', 'Accept New Prices')}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left column: Items + Location + Note */}
        <div className="lg:col-span-7 space-y-5">
          {/* Selected Items */}
          <div className="bg-white rounded-3xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
            {cart.map((item) => {
              const live = productMap.get(item.productId);
              const unavailable = !live || !live.isAvailable || live.stockQty === 0 || live.isHidden;
              const disc = live ? getProductDiscount(live, settings, discOpts) : null;
              const currentPrice = disc ? disc.finalPrice : item.price;
              const priceChanged = live && currentPrice !== item.price;
              const step = item.unit === 'kg' ? 0.5 : 1;

                  const displayName = productName(item.productId, item.name);

                  return (
                    <div key={item.productId} className={`p-4 flex items-center gap-3.5 ${unavailable ? 'bg-slate-50 opacity-75' : ''}`}>
                      <VegVisual
                        imageUrl={live?.imageUrl ?? item.imageUrl}
                        iconKey={live?.iconKey ?? item.iconKey}
                        name={displayName}
                        grayscale={unavailable}
                        className="w-16 h-16 rounded-2xl shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-[#111B21] truncate">{displayName}</h3>
                            <p className="text-xs text-[#54656F] tabular-nums">
                              {disc?.hasDiscount && (
                                <span className="line-through text-slate-400 mr-1">{taka(disc.originalPrice)}</span>
                              )}
                              <span className={disc?.hasDiscount ? 'font-bold text-[#075E54]' : ''}>
                                {taka(currentPrice)} / {unitLabel(item.unit)}
                              </span>
                              {disc?.hasDiscount && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                                  {tr(disc.labelBn, disc.labelEn)}
                                </span>
                              )}
                              {priceChanged && (
                                <span className="text-amber-700 font-semibold ml-1.5">
                                  ({tr('আগে', 'was')} {taka(item.price)})
                                </span>
                              )}
                            </p>
                            {!unavailable && estimateProductPoints(settings, currentPrice * item.qty) > 0 && (
                              <p className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200/80 text-[11px] font-bold text-purple-700 tabular-nums">
                                <Coins className="w-3 h-3 text-fuchsia-600 shrink-0" />
                                {tr(
                                  `+${num(estimateProductPoints(settings, currentPrice * item.qty))} পয়েন্ট পাবেন`,
                                  `+${num(estimateProductPoints(settings, currentPrice * item.qty))} pts`
                                )}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.productId)}
                            aria-label={tr('মুছে ফেলুন', 'Remove')}
                            className="p-2 text-slate-400 hover:text-red-600 rounded-xl min-w-[40px] min-h-[40px] flex items-center justify-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {unavailable ? (
                          <p className="text-xs font-semibold text-red-700 mt-1">
                            {tr('আজ নেই — অনুগ্রহ করে মুছে ফেলুন', 'Unavailable today — please remove')}
                          </p>
                        ) : (
                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1 bg-[#F6F8F7] rounded-xl p-1 border border-slate-200">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = Number((item.qty - step).toFixed(2));
                                  if (next < (live?.minOrder ?? step)) {
                                    onRemoveItem(item.productId);
                                  } else {
                                    onUpdateQty(item.productId, next);
                                  }
                                }}
                                aria-label={tr('পরিমাণ কমান', 'Decrease quantity')}
                                className="w-9 h-9 rounded-lg bg-white text-[#075E54] flex items-center justify-center shadow-sm active:scale-95"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => live && onOpenQtyPicker(live, item.qty)}
                                className="px-2.5 text-sm font-bold text-[#111B21] tabular-nums whitespace-nowrap"
                              >
                                {qty(item.qty, item.unit)}
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateQty(item.productId, Number((item.qty + step).toFixed(2)))}
                                aria-label={tr('পরিমাণ বাড়ান', 'Increase quantity')}
                                className="w-9 h-9 rounded-lg bg-[#075E54] text-white flex items-center justify-center shadow-sm active:scale-95"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                            <span className="text-base font-bold text-[#075E54] tabular-nums whitespace-nowrap">
                              {taka(roundMoney(currentPrice * item.qty))}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Delivery Location */}
              <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-[#075E54]" />
                  <h3 className="text-lg font-bold text-[#111B21]">
                    {tr('ডেলিভারি ঠিকানা ও লোকেশন', 'Delivery Address & Location')}
                  </h3>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-semibold text-[#111B21]">
                    {tr('যোগাযোগের মোবাইল নম্বর', 'Contact Mobile Number')}
                  </label>
              <input
                type="tel"
                inputMode="numeric"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="017xxxxxxxx"
                className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base tabular-nums focus:border-[#128C7E]"
              />
            </div>

            <div className="space-y-3">
              <LocationMap
                lat={pinLat}
                lng={pinLng}
                heightClass="h-56"
                autoLocateOnMount
                enableSearch
                onLocationChange={(lat, lng, suggested, source) => {
                  setPinLat(lat);
                  setPinLng(lng);
                  if (source === 'auto' && selectedAddressId) {
                    return;
                  }
                  if (source !== 'auto') {
                    setSelectedAddressId('');
                  }
                  if (suggested) {
                    setDetectedAddressHint(suggested);
                    if (!addrManuallyEditedRef.current || source === 'search') {
                      setAddrText(suggested);
                      if (source === 'search') {
                        addrManuallyEditedRef.current = false;
                      }
                    }
                  }
                }}
              />

              {detectedAddressHint && addrManuallyEditedRef.current && addrText.trim() !== detectedAddressHint.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setAddrText(detectedAddressHint);
                    setSelectedAddressId('');
                    addrManuallyEditedRef.current = false;
                  }}
                  className="w-full text-left text-xs text-[#075E54] bg-[#E8F5E9] border border-[#128C7E]/30 rounded-xl px-3.5 py-2.5 leading-snug hover:bg-[#DCF8C6] transition-colors"
                >
                  <span className="font-bold block">
                    {tr('ম্যাপের নির্বাচিত ঠিকানা বসাতে ট্যাপ করুন:', 'Tap to use the selected map address:')}
                  </span>
                  <span className="text-[#111B21]">{detectedAddressHint}</span>
                </button>
              )}

              {addresses.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-semibold text-[#54656F]">
                    {tr('অথবা সেভ করা ঠিকানা বাছুন:', 'Or pick a saved address:')}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {addresses.map((addr) => {
                      const active = addr.id === selectedAddressId;
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => {
                            setSelectedAddressId(addr.id);
                            setPinLat(addr.lat);
                            setPinLng(addr.lng);
                            setAddrLabel(addr.label);
                            setAddrText(addr.addressText);
                            setDetectedAddressHint('');
                            addrManuallyEditedRef.current = false;
                          }}
                          className={`w-full text-left px-3.5 py-2.5 rounded-2xl border transition-colors ${
                            active
                              ? 'bg-[#E8F5E9] border-[#075E54]'
                              : 'bg-white border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-[#111B21] truncate">{addrLabelText(addr.label)}</span>
                            {active && <CheckCircle2 className="w-4 h-4 text-[#075E54] shrink-0" />}
                          </div>
                          <p className="text-xs text-[#54656F] mt-0.5 line-clamp-1">{addr.addressText}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                {['বাসা', 'অফিস', 'অন্যান্য'].map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setAddrLabel(lbl)}
                    className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold border ${
                      addrLabel === lbl
                        ? 'bg-[#075E54] text-white border-[#075E54]'
                        : 'bg-white text-[#54656F] border-slate-200'
                    }`}
                  >
                    {addrLabelText(lbl)}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-[#111B21]">
                  {tr('সম্পূর্ণ ঠিকানা (এলাকা, বাসা/ফ্ল্যাট নম্বর, ল্যান্ডমার্ক) *', 'Full Address (Area, House/Flat No., Landmark) *')}
                </label>
                <textarea
                  rows={3}
                  value={addrText}
                  onChange={(e) => {
                    addrManuallyEditedRef.current = true;
                    setSelectedAddressId('');
                    setAddrText(e.target.value);
                  }}
                  placeholder={tr('যেমন: বাড়ি ১২, রোড ৫, মিরপুর ১০, মসজিদের পাশে...', 'e.g. House 12, Road 5, Mirpur 10, near mosque...')}
                  className="w-full p-3.5 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
                />
                <p className="text-xs text-[#54656F]">
                  {tr(
                    'চাইলে ম্যাপে অন্য জায়গা বাছুন, উপরে সার্চ করুন, অথবা সরাসরি এখানে ঠিকানা লিখে দিন।',
                    'You can pick another spot on the map, search above, or type your address directly here.'
                  )}
                </p>
              </div>

              {areasList.length > 0 && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#111B21]">
                    {tr('আপনার এলাকা / মহল্লা', 'Your Area / Zone')}
                  </label>
                  <select
                    value={currentAreaId}
                    onChange={(e) => void saveCustomerArea(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-2xl border border-slate-300 bg-[#F6F8F7] text-sm font-semibold text-[#111B21]"
                  >
                    <option value="">{tr('— এলাকা নির্বাচন করুন —', '— Select your area —')}</option>
                    {areasList.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!selectedAddressId && (
                <label className="flex items-center gap-2.5 text-sm text-[#111B21] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAddressForFuture}
                    onChange={(e) => setSaveAddressForFuture(e.target.checked)}
                    className="w-5 h-5 accent-[#075E54] rounded"
                  />
                  {tr(
                    `ভবিষ্যতের অর্ডারের জন্য এই ঠিকানা সেভ করুন (${num(addresses.length)}/${num(MAX_SAVED_ADDRESSES)})`,
                    `Save this address for future orders (${num(addresses.length)}/${num(MAX_SAVED_ADDRESSES)})`
                  )}
                </label>
              )}
            </div>
          </div>

          {/* Order Note */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-2">
            <label className="text-base font-bold text-[#111B21] block">
              {tr('অর্ডারের নোট (ঐচ্ছিক)', 'Order Note (Optional)')}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={tr('যেমন: পাকা টমেটো দিবেন, আলু মাঝারি সাইজের...', 'e.g. Ripe tomatoes, medium-sized potatoes...')}
              className="w-full min-h-[46px] px-4 rounded-2xl border border-slate-300 text-base focus:border-[#128C7E]"
            />
          </div>
        </div>

        {/* Right column: Delivery option + Payment + Bill summary */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-20">
          {/* Dynamic Delivery Time & Charge Options */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-[#075E54]" />
              <h3 className="text-lg font-bold text-[#111B21]">
                {tr('ডেলিভারি সময় ও চার্জ', 'Delivery Time & Charge')}
              </h3>
            </div>

            <div className="space-y-2.5">
              {activeModes.map((modeItem) => {
                const active = selectedMode?.id === modeItem.id;
                const modeFee = getModeCharge(modeItem);
                return (
                  <div key={modeItem.id} className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setSelectedModeId(modeItem.id)}
                      className={`w-full text-left p-3.5 rounded-2xl border transition-colors ${
                        active
                          ? 'bg-[#E8F5E9] border-[#075E54]'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-[#111B21] leading-snug">
                          {tr(modeItem.labelBn, modeItem.labelEn)}
                        </span>
                        <span
                          className={`text-sm font-extrabold tabular-nums shrink-0 ${
                            modeFee === 0 ? 'text-[#075E54]' : 'text-[#111B21]'
                          }`}
                        >
                          {modeFee === 0 ? tr('ফ্রি', 'Free') : taka(modeFee)}
                        </span>
                      </div>
                      {(modeItem.descriptionBn || modeItem.descriptionEn) && (
                        <p className="text-xs text-[#54656F] mt-0.5 leading-snug">
                          {tr(modeItem.descriptionBn || '', modeItem.descriptionEn || '')}
                        </p>
                      )}
                      {modeItem.freeAboveMinOrder && subtotal < settings.freeDeliveryMinOrder && (
                        <p className="text-[11px] font-semibold text-amber-800 mt-1">
                          {tr(
                            `${taka(settings.freeDeliveryMinOrder)}+ অর্ডারে ফ্রি ডেলিভারি`,
                            `Free on orders ${taka(settings.freeDeliveryMinOrder)}+`
                          )}
                        </p>
                      )}
                    </button>

                    {active && modeItem.isCustom && (
                      <div className="space-y-1 pl-1">
                        <label className="text-xs font-semibold text-[#111B21] block">
                          {tr('আপনি কখন ডেলিভারি নিতে চান? *', 'When would you like delivery? *')}
                        </label>
                        <input
                          type="text"
                          value={customDeliveryTime}
                          onChange={(e) => setCustomDeliveryTime(e.target.value)}
                          placeholder={tr(
                            'যেমন: আজ বিকাল ৫টায় অথবা ৩ ঘণ্টা পর',
                            'e.g., Today at 5 PM or after 3 hours'
                          )}
                          className="w-full min-h-[44px] px-3.5 rounded-2xl border border-[#075E54]/50 bg-white text-sm"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Payment Method */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-lg font-bold text-[#111B21]">{tr('পেমেন্ট মাধ্যম', 'Payment Method')}</h3>
            <div className="p-3.5 rounded-2xl bg-[#E8F5E9] border border-[#075E54] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Banknote className="w-5 h-5 text-[#075E54]" />
                <span className="font-bold text-[#111B21]">{tr('ক্যাশ অন ডেলিভারি', 'Cash on Delivery')}</span>
              </div>
              <CheckCircle2 className="w-5 h-5 text-[#075E54]" />
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between opacity-65">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#54656F]" />
                <span className="text-sm font-medium text-[#54656F]">{tr('বিকাশ / নগদ', 'bKash / Nagad')}</span>
              </div>
              <span className="text-xs text-[#54656F]">{tr('শীঘ্রই আসছে', 'Coming soon')}</span>
            </div>
          </div>

          {/* Bill Summary & Confirm Button */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-lg font-bold text-[#111B21]">{tr('বিলের সারাংশ', 'Bill Summary')}</h3>

            {/* Loyalty Points (Strictly Opt-in) */}
            <div className="rounded-2xl border border-[#128C7E]/25 bg-[#F4FBF6] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#075E54] flex items-center gap-1.5">
                  <Gift className="w-4 h-4 shrink-0" />
                  {tr('লয়্যালটি পয়েন্ট', 'Loyalty Points')}
                </span>
                <span className="text-sm font-bold text-[#075E54] tabular-nums">
                  {tr(`${num(loyalty.availablePoints)} পয়েন্ট`, `${num(loyalty.availablePoints)} pts`)}
                </span>
              </div>

              {loyalty.enabled ? (
                <>
                  <p className="text-xs text-[#54656F]">
                    {tr(
                      `রেট: ${num(loyalty.pointsUnit)} পয়েন্ট = ${taka(loyalty.moneyValue)} ছাড়`,
                      `Rate: ${num(loyalty.pointsUnit)} pts = ${taka(loyalty.moneyValue)} off`
                    )}
                    {loyalty.earnedPoints > 0 && (
                      <>
                        {' · '}
                        {tr(
                          `এই অর্ডারে পাবেন +${num(loyalty.earnedPoints)} পয়েন্ট`,
                          `Earn +${num(loyalty.earnedPoints)} pts on this order`
                        )}
                      </>
                    )}
                  </p>

                  <label
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors ${
                      loyalty.canRedeem
                        ? redeemPointsOptIn
                          ? 'bg-[#DCF8C6] border-[#075E54]/40 cursor-pointer'
                          : 'bg-white border-slate-200 hover:border-[#128C7E] cursor-pointer'
                        : 'bg-slate-50 border-slate-200 opacity-65 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(redeemPointsOptIn && loyalty.canRedeem)}
                      disabled={!loyalty.canRedeem}
                      onChange={(e) => setRedeemPointsOptIn(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#075E54] rounded shrink-0"
                    />
                    <div className="min-w-0 flex-1 text-xs leading-snug">
                      <p className="font-bold text-[#111B21]">
                        {tr('পয়েন্ট ভাঙ্গান', 'Redeem Points')}
                      </p>
                      <p className="text-[#54656F] mt-0.5">
                        {loyalty.canRedeem
                          ? tr(
                              `টিক দিলে ${num(loyalty.maxRedeemablePoints)} পয়েন্ট ব্যবহার করে ${taka(loyalty.maxDiscount)} ছাড় পাবেন।`,
                              `Check to redeem ${num(loyalty.maxRedeemablePoints)} pts for ${taka(loyalty.maxDiscount)} off.`
                            )
                          : tr(
                              `ছাড় পেতে কমপক্ষে ${num(loyalty.pointsUnit)} পয়েন্ট প্রয়োজন।`,
                              `Need at least ${num(loyalty.pointsUnit)} pts to redeem.`
                            )}
                      </p>
                    </div>
                  </label>
                </>
              ) : (
                <p className="text-xs text-[#54656F]">
                  {tr(
                    'বর্তমানে পয়েন্ট ভাঙ্গানো বন্ধ আছে।',
                    'Point redemption is currently disabled by the shop.'
                  )}
                </p>
              )}
            </div>

            <div className="space-y-2 text-base">
              <div className="flex justify-between text-[#54656F]">
                <span>{tr('পণ্যের মোট', 'Subtotal')}</span>
                <span className="font-semibold text-[#111B21] tabular-nums">{taka(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#54656F]">
                <span>{tr('ডেলিভারি চার্জ', 'Delivery Charge')}</span>
                <span className="font-semibold text-[#111B21] tabular-nums">
                  {deliveryCharge === 0 ? tr('ফ্রি', 'Free') : taka(deliveryCharge)}
                </span>
              </div>
              {loyalty.pointsDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>
                    {tr(
                      `পয়েন্ট ছাড় (${num(loyalty.redeemedPoints)} পয়েন্ট)`,
                      `Points Discount (${num(loyalty.redeemedPoints)} pts)`
                    )}
                  </span>
                  <span className="tabular-nums">−{taka(loyalty.pointsDiscount)}</span>
                </div>
              )}
              <div className="h-px bg-slate-200 my-2" />
              <div className="flex justify-between text-xl font-bold text-[#075E54]">
                <span>{tr('সর্বমোট', 'Total')}</span>
                <span className="tabular-nums">{taka(grandTotal)}</span>
              </div>
            </div>

            {loyalty.earnPointsRate > 0 && (
              <div
                className={`rounded-2xl p-3.5 flex items-center gap-3 ${
                  loyalty.earnedPoints > 0
                    ? 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white shadow-sm'
                    : 'bg-purple-50 border border-purple-200 text-purple-900'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    loyalty.earnedPoints > 0
                      ? 'bg-white/20 text-yellow-300'
                      : 'bg-purple-100 text-purple-700'
                  }`}
                >
                  <Coins className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1 text-xs sm:text-[13px] leading-snug">
                  {loyalty.earnedPoints > 0 ? (
                    <>
                      <p className="font-extrabold">
                        {tr(
                          `অর্ডার কনফার্ম করলে আপনার অ্যাকাউন্টে +${num(loyalty.earnedPoints)} পয়েন্ট যোগ হবে!`,
                          `Confirm this order to earn +${num(loyalty.earnedPoints)} points!`
                        )}
                      </p>
                      <p className="text-[11px] text-purple-100 mt-0.5 tabular-nums">
                        {tr(
                          `প্রতি ${taka(loyalty.earnSpendUnit)} অর্ডারে +${num(loyalty.earnPointsRate)} পয়েন্ট জমা হয়।`,
                          `You earn +${num(loyalty.earnPointsRate)} pts per ${taka(loyalty.earnSpendUnit)}.`
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-bold">
                        {tr(
                          `আর মাত্র ${taka(Math.max(1, Math.ceil(loyalty.earnSpendUnit - subtotal)))} যোগ করলেই +${num(loyalty.earnPointsRate)} পয়েন্ট পাবেন!`,
                          `Add ${taka(Math.max(1, Math.ceil(loyalty.earnSpendUnit - subtotal)))} more to earn +${num(loyalty.earnPointsRate)} pts!`
                        )}
                      </p>
                      <p className="text-[11px] text-purple-700/80 mt-0.5 tabular-nums">
                        {tr(
                          `প্রতি ${taka(loyalty.earnSpendUnit)} পণ্যে +${num(loyalty.earnPointsRate)} পয়েন্ট আপনার অ্যাকাউন্টে যোগ হবে।`,
                          `Earn +${num(loyalty.earnPointsRate)} pts per ${taka(loyalty.earnSpendUnit)} of items.`
                        )}
                      </p>
                    </>
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={submitting || hasUnavailableItems}
              onClick={handlePlaceOrder}
              className="w-full min-h-[54px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white text-lg font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] disabled:opacity-50"
            >
              {submitting
                ? tr('অর্ডার পাঠানো হচ্ছে...', 'Placing order...')
                : !shopOpen
                ? tr('অগ্রিম অর্ডার নিশ্চিত করুন', 'Confirm Pre-order')
                : tr('অর্ডার নিশ্চিত করুন', 'Confirm Order')}
            </button>

            {!hasValidAddress && (
              <p className="text-xs text-center text-amber-800">
                {tr(
                  '* অর্ডার নিশ্চিত করতে উপরে আপনার ডেলিভারি ঠিকানা লিখুন বা নির্বাচন করুন।',
                  '* Please enter or select your delivery address above to confirm.'
                )}
              </p>
            )}

            {/* Policy links footer */}
            <div className="pt-2 border-t border-slate-100 text-center text-[11px] text-[#54656F] space-y-1">
              <p className="flex items-center justify-center gap-1">
                <FileText className="w-3 h-3 shrink-0" />
                {tr('অর্ডার নিশ্চিত করলে আপনি আমাদের নীতিমালায় সম্মত হচ্ছেন:', 'By ordering you agree to our:')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-semibold text-[#075E54]">
                <button type="button" onClick={() => setPolicyModalKey('terms')} className="hover:underline">
                  {tr('শর্তাবলী', 'Terms')}
                </button>
                <span>·</span>
                <button type="button" onClick={() => setPolicyModalKey('privacy')} className="hover:underline">
                  {tr('প্রাইভেসি', 'Privacy')}
                </button>
                <span>·</span>
                <button type="button" onClick={() => setPolicyModalKey('refund')} className="hover:underline">
                  {tr('রিফান্ড', 'Refund')}
                </button>
                <span>·</span>
                <button type="button" onClick={() => setPolicyModalKey('delivery')} className="hover:underline">
                  {tr('ডেলিভারি পলিসি', 'Delivery')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Closed-Shop Pre-order Confirmation Pop-up */}
      {showPreorderConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setShowPreorderConfirm(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="text-center space-y-2">
              <h3 className="text-xl font-bold text-[#111B21]">
                {tr('অগ্রিম অর্ডার নিশ্চিত করবেন?', 'Confirm Pre-order?')}
              </h3>
              <p className="text-sm text-[#54656F] leading-relaxed">
                {tr(
                  'এখন দোকান বন্ধ, তাই এখন ডেলিভারি সম্ভব নয়। আপনি আগামীকাল সকাল ৭টা থেকে ৮টার মধ্যে ডেলিভারি নিতে চাইলে অর্ডারটি কনফার্ম করুন।',
                  'The shop is currently closed, so immediate delivery is not available. Confirm this order if you would like delivery tomorrow between 7:00 AM and 8:00 AM.'
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setShowPreorderConfirm(false)}
                className="min-h-[48px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#111B21] font-bold"
              >
                {tr('না', 'No')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => executePlaceOrder(true)}
                className="min-h-[48px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold disabled:opacity-60"
              >
                {tr('হ্যাঁ', 'Yes')}
              </button>
            </div>
          </div>
        </div>
      )}

      {policyModalKey && (
        <PoliciesModal
          policies={settings.policies}
          initialKey={policyModalKey}
          onClose={() => setPolicyModalKey(null)}
        />
      )}
    </div>
  );
};
