import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Phone,
  ShoppingBasket,
  ShoppingCart,
  ClipboardList,
  User as UserIcon,
  Search,
  Plus,
  Minus,
  Table2,
  MessageCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellRing,
  Sparkles,
  Star,
  MessageSquareWarning,
  X,
  Coins,
  Package,
  Percent,
  Users,
  ChefHat,
  BellOff,
  Clock,
  FileText,
} from 'lucide-react';
import {
  DEFAULT_COMBOS,
  DEFAULT_PROMO,
  DEFAULT_REFERRAL_SETTINGS,
  DEFAULT_SETTINGS,
  DEFAULT_SHOP_CLOSED_NOTICE,
  MARKET_MAP,
  MARKETS,
  getProductMarket,
  type CartItem,
  type ComboPackage,
  type ComboSlug,
  type FeedbackItem,
  type FeedbackType,
  type MarketKey,
  type Order,
  type OrderStatus,
  type PolicyKey,
  type Product,
  type PromoAd,
  type ReferralRecord,
  type ReferralSettings,
  type SavedAddress,
  type ShopSettings,
  type VegCategory,
} from '../../types';
import {
  buildWhatsAppLink,
  playNewOrderAlertSound,
  roundMoney,
} from '../../utils/bengali';
import {
  isPermissionDeniedError,
  isSchemaMissingError,
  mapAddressRow,
  mapCombosRow,
  mapFeedbackRow,
  mapOrderRow,
  mapProductRow,
  mapPromoRow,
  mapReferralRow,
  mapReferralSettingsRow,
  mergeAllSettingsRows,
  supabase,
} from '../../lib/supabase';
import { getPromoThemeClasses } from '../admin/AdminPromoView';
import { useAuth } from '../../context/AuthContext';
import { useLanguage, getEnglishMarketLabel, getEnglishProductName } from '../../context/LanguageContext';
import { matchesMultilingualSearch } from '../../utils/search';
import { LanguageToggle } from '../LanguageToggle';
import { MarketArtwork, VegVisual } from '../VegVisual';
import { ScrollableTabBar } from '../ScrollableTabBar';
import { QtyPickerSheet } from './QtyPickerSheet';
import { TodayPriceTable } from './TodayPriceTable';
import { CartCheckoutView } from './CartCheckoutView';
import { CustomerOrdersView } from './CustomerOrdersView';
import { CustomerProfileView, type ProfileSection } from './CustomerProfileView';
import { CustomerReferView } from './CustomerReferView';
import { FeedbackModal } from './FeedbackModal';
import { LoyaltyPointsModal } from './LoyaltyWalletModal';
import { PoliciesModal } from './PoliciesModal';
import { Toast, type ToastMessage, type ToastTone } from '../Toast';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { PullToRefresh } from '../PullToRefresh';
import { restoreScrollPosition, scrollToTopInstant } from '../../utils/scroll';
import { CallOptionsModal, type CallTarget } from '../CallOptionsModal';
import { estimateProductPoints } from '../../utils/loyalty';
import {
  getComboPricing,
  getDiscountScheduleState,
  getProductDiscount,
  isAreaDiscountAllowed,
  isCustomerNotifEnabled,
  setCustomerNotifEnabled,
  showCustomerPushNotification,
} from '../../utils/pricing';

type CustomerTab = 'shop' | 'cart' | 'orders' | 'refer' | 'profile';

const CART_STORAGE_KEY = 'sobjiwala_cart_v1';
const SEEN_PROMO_STORAGE_KEY = 'sobjiwala_seen_promo_version_v1';

export const CustomerApp: React.FC = () => {
  const { firebaseUser, profile, authReady, schemaMissing, refreshProfile } = useAuth();
  const {
    tr,
    num,
    taka,
    qty,
    time,
    unitLabel,
    catLabel,
    statusLabel,
    marketLabel,
    marketShort,
    marketSubtitle,
    marketEmptyHint,
    productName,
    shopNameText,
  } = useLanguage();
  const uid = firebaseUser?.id;

  const [tab, setTab] = useState<CustomerTab>('shop');
  const [profileSection, setProfileSection] = useState<ProfileSection>('menu');
  const [activeMarket, setActiveMarket] = useState<MarketKey | null>(null);
  const [showPriceTable, setShowPriceTable] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [settings, setSettings] = useState<ShopSettings>({ ...DEFAULT_SETTINGS });
  const [combos, setCombos] = useState<ComboPackage[]>(() =>
    DEFAULT_COMBOS.map((c) => ({ ...c, items: [] }))
  );
  const [selectedCombo, setSelectedCombo] = useState<ComboPackage | null>(null);
  const [orderNotifEnabled, setOrderNotifEnabled] = useState<boolean>(() => isCustomerNotifEnabled());
  const [promo, setPromo] = useState<PromoAd>({ ...DEFAULT_PROMO, history: [] });
  const [showPromoModal, setShowPromoModal] = useState(false);
  const [showNotifSheet, setShowNotifSheet] = useState(false);
  const [showPointsModal, setShowPointsModal] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [seenPromoVersion, setSeenPromoVersion] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(SEEN_PROMO_STORAGE_KEY);
      return saved ? Number(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });
  const [orders, setOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackItem[]>([]);
  const [referralSettings, setReferralSettings] = useState<ReferralSettings>({
    ...DEFAULT_REFERRAL_SETTINGS,
  });
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [referralAvailable, setReferralAvailable] = useState(false);
  const [feedbackModal, setFeedbackModal] = useState<{
    type: FeedbackType;
    order?: Order | null;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | VegCategory>('all');
  const [pickerProduct, setPickerProduct] = useState<{ product: Product; initialQty?: number } | null>(null);
  const [callTarget, setCallTarget] = useState<CallTarget | null>(null);
  const [policyModalKey, setPolicyModalKey] = useState<PolicyKey | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const prevOrderStatusRef = useRef<Map<string, OrderStatus>>(new Map());
  const prevPromoVersionRef = useRef<number | null>(null);
  const entryPromoShownRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  // Live 1-second ticker for scheduled discount countdown
  useEffect(() => {
    if (!settings.discountStartAt && !settings.discountEndAt) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [settings.discountStartAt, settings.discountEndAt]);

  const scheduleState = useMemo(
    () => getDiscountScheduleState(settings, nowMs),
    [settings.discountEnabled, settings.discountStartAt, settings.discountEndAt, nowMs]
  );

  const areaDiscountAllowed = useMemo(
    () => isAreaDiscountAllowed(settings.areasConfig, uid),
    [settings.areasConfig, uid]
  );

  const discOpts = useMemo(() => ({ userId: uid, nowMs }), [uid, nowMs]);

  // Auto-fire discount start / reminder / end notifications (deduplicated via localStorage)
  useEffect(() => {
    if (!uid || !settings.discountEnabled || !areaDiscountAllowed) return;
    const fireOnce = (storageKey: string, title: string, body: string, tag: string) => {
      try {
        if (window.localStorage.getItem(storageKey) === '1') return;
        window.localStorage.setItem(storageKey, '1');
      } catch {
        return;
      }
      if (!isCustomerNotifEnabled()) return;
      playNewOrderAlertSound();
      showToast(body, 'info');
      void showCustomerPushNotification(title, body, tag);
    };

    const schedId = `${settings.discountStartAt || 'none'}_${settings.discountEndAt || 'none'}`;
    if (scheduleState.phase === 'active') {
      if (settings.discountStartAt) {
        fireOnce(
          `sobjiwala_disc_start_${schedId}`,
          tr('সবজিওয়ালা — ডিসকাউন্ট শুরু!', 'Sobjiwala — Discount Started!'),
          tr(
            'ডিসকাউন্ট শুরু হয়েছে! এখনই কম দামে আপনার প্রয়োজনীয় সবজি অর্ডার করুন।',
            'Discounts have started! Order your fresh essentials at lower prices now.'
          ),
          'disc-start'
        );
      }
    } else if (scheduleState.phase === 'ended' && settings.discountEndAt) {
      fireOnce(
        `sobjiwala_disc_end_${schedId}`,
        tr('সবজিওয়ালা — ডিসকাউন্ট শেষ', 'Sobjiwala — Discount Ended'),
        tr(
          'ডিসকাউন্ট অফারটি এখন শেষ হয়েছে। পরবর্তী অফারের জন্য সাথেই থাকুন!',
          'The discount offer has ended. Stay tuned for our next offer!'
        ),
        'disc-end'
      );
    }

    const remVer = Number(settings.discountReminderVersion || 0);
    if (remVer > 0 && scheduleState.phase !== 'ended' && scheduleState.phase !== 'scheduled') {
      fireOnce(
        `sobjiwala_disc_rem_${remVer}`,
        tr('সবজিওয়ালা — অফার রিমাইন্ডার!', 'Sobjiwala — Offer Reminder!'),
        tr(
          'আপনার ডিসকাউন্ট চলছে—সীমিত সময়ের মধ্যে কম দামে পণ্য নিয়ে নিন!',
          'Your discount is live — grab your items at lower prices before it ends!'
        ),
        `disc-rem-${remVer}`
      );
    }
  }, [
    uid,
    settings.discountEnabled,
    settings.discountStartAt,
    settings.discountEndAt,
    settings.discountReminderVersion,
    scheduleState.phase,
    areaDiscountAllowed,
    tr,
  ]);

  const markPromoSeen = (version: number) => {
    const next = Math.max(seenPromoVersion, version);
    setSeenPromoVersion(next);
    try {
      localStorage.setItem(SEEN_PROMO_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
  };

  const showToast = (text: string, tone: ToastTone = 'success') => {
    setToast({ id: Date.now(), text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  };

  const hasPromoContent = Boolean(promo.isActive && (promo.title.trim() || promo.message.trim()));

  // Lock background page scroll while Notifications sheet or Promo modal is open
  useBodyScrollLock(showNotifSheet || (showPromoModal && hasPromoContent));

  // Android hardware/gesture Back button (History API popstate) support
  const currentNavKey = callTarget
    ? 'overlay:call'
    : selectedCombo
      ? 'overlay:combo'
      : policyModalKey
        ? 'overlay:policy'
        : pickerProduct
          ? 'overlay:picker'
          : feedbackModal
            ? 'overlay:feedback'
            : showPointsModal
              ? 'overlay:points'
              : showNotifSheet
                ? 'overlay:notif'
                : showPromoModal && hasPromoContent
                  ? 'overlay:promo'
                  : tab === 'profile' && profileSection !== 'menu'
                    ? `profile:${profileSection}`
                    : tab === 'shop' && activeMarket
                      ? `market:${activeMarket}`
                      : tab === 'shop' && showPriceTable
                        ? 'sub:prices'
                        : tab === 'shop' && search.trim().length > 0
                          ? 'sub:search'
                          : tab !== 'shop'
                            ? `tab:${tab}`
                            : 'home';

  const viewKey =
    tab === 'profile'
      ? `profile:${profileSection}`
      : tab === 'shop' && activeMarket
        ? `market:${activeMarket}`
        : tab === 'shop' && showPriceTable
          ? 'prices'
          : `tab:${tab}`;

  const historyDepthRef = useRef(0);
  const lastNavKeyRef = useRef(currentNavKey);
  const isPoppingRef = useRef(false);
  const scrollMapRef = useRef<Record<string, number>>({});
  const shouldRestoreScrollRef = useRef(false);
  const suppressSaveUntilRef = useRef(0);
  const viewKeyRef = useRef(viewKey);
  const isFirstMountRef = useRef(true);
  const referReturnTabRef = useRef<CustomerTab>('profile');
  viewKeyRef.current = viewKey;

  useEffect(() => {
    const onScroll = () => {
      if (Date.now() < suppressSaveUntilRef.current) return;
      scrollMapRef.current[viewKeyRef.current] = window.scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const snapshotAndNavigate = (fn: () => void, restoreTarget = false) => {
    scrollMapRef.current[viewKeyRef.current] = window.scrollY;
    shouldRestoreScrollRef.current = restoreTarget;
    suppressSaveUntilRef.current = Date.now() + 240;
    fn();
  };

  const openReferPage = (returnTab: CustomerTab) => {
    referReturnTabRef.current = returnTab;
    snapshotAndNavigate(() => setTab('refer'), false);
  };

  const openProfileSection = (next: ProfileSection) => {
    snapshotAndNavigate(() => setProfileSection(next), next === 'menu');
  };

  const openMarket = (key: MarketKey) => {
    snapshotAndNavigate(() => {
      setActiveMarket(key);
      setCategory('all');
      setSearch('');
    }, false);
  };

  const openPriceTable = () => {
    snapshotAndNavigate(() => setShowPriceTable(true), false);
  };

  const switchMainTab = (next: CustomerTab) => {
    if (next === tab) {
      if (next === 'shop' && (activeMarket || showPriceTable)) {
        snapshotAndNavigate(() => {
          setActiveMarket(null);
          setShowPriceTable(false);
        }, true);
      } else if (next === 'profile' && profileSection !== 'menu') {
        openProfileSection('menu');
      }
      return;
    }
    snapshotAndNavigate(() => {
      setTab(next);
      if (next === 'shop') {
        setActiveMarket(null);
        setShowPriceTable(false);
      } else if (next === 'profile') {
        setProfileSection('menu');
      }
    }, false);
  };

  const navStateRef = useRef({
    currentNavKey,
    tab,
    profileSection,
    activeMarket,
    showPriceTable,
    search,
    showNotifSheet,
    showPointsModal,
    showPromoModal,
    pickerProduct,
    feedbackModal,
    callTarget,
    selectedCombo,
    policyModalKey,
    hasPromoContent,
    promoVersion: promo.version,
    markPromoSeen,
  });
  navStateRef.current = {
    currentNavKey,
    tab,
    profileSection,
    activeMarket,
    showPriceTable,
    search,
    showNotifSheet,
    showPointsModal,
    showPromoModal,
    pickerProduct,
    feedbackModal,
    callTarget,
    selectedCombo,
    policyModalKey,
    hasPromoContent,
    promoVersion: promo.version,
    markPromoSeen,
  };

  const popOneLayer = () => {
    const s = navStateRef.current;
    if (s.callTarget) {
      setCallTarget(null);
    } else if (s.selectedCombo) {
      setSelectedCombo(null);
    } else if (s.policyModalKey) {
      setPolicyModalKey(null);
    } else if (s.pickerProduct) {
      setPickerProduct(null);
    } else if (s.feedbackModal) {
      setFeedbackModal(null);
    } else if (s.showPointsModal) {
      setShowPointsModal(false);
    } else if (s.showNotifSheet) {
      setShowNotifSheet(false);
    } else if (s.showPromoModal && s.hasPromoContent) {
      setShowPromoModal(false);
      if (s.promoVersion > 0) s.markPromoSeen(s.promoVersion);
    } else if (s.tab === 'refer') {
      shouldRestoreScrollRef.current = true;
      suppressSaveUntilRef.current = Date.now() + 240;
      setTab(referReturnTabRef.current || 'profile');
    } else if (s.tab === 'profile' && s.profileSection !== 'menu') {
      shouldRestoreScrollRef.current = true;
      suppressSaveUntilRef.current = Date.now() + 240;
      setProfileSection('menu');
    } else if (s.tab === 'shop' && s.activeMarket) {
      shouldRestoreScrollRef.current = true;
      suppressSaveUntilRef.current = Date.now() + 240;
      setActiveMarket(null);
      setCategory('all');
      setSearch('');
    } else if (s.tab === 'shop' && s.showPriceTable) {
      shouldRestoreScrollRef.current = true;
      suppressSaveUntilRef.current = Date.now() + 240;
      setShowPriceTable(false);
    } else if (s.tab === 'shop' && s.search.trim().length > 0) {
      shouldRestoreScrollRef.current = true;
      suppressSaveUntilRef.current = Date.now() + 240;
      setSearch('');
    } else if (s.tab !== 'shop') {
      shouldRestoreScrollRef.current = true;
      suppressSaveUntilRef.current = Date.now() + 240;
      setTab('shop');
    }
  };

  const handleGoBack = () => {
    if (
      typeof window !== 'undefined' &&
      historyDepthRef.current > 0 &&
      window.history.state &&
      typeof window.history.state === 'object' &&
      'sobjiwalaNav' in window.history.state
    ) {
      window.history.back();
    } else {
      popOneLayer();
    }
  };

  useLayoutEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      scrollToTopInstant();
      const raf = window.requestAnimationFrame(scrollToTopInstant);
      return () => window.cancelAnimationFrame(raf);
    }
    suppressSaveUntilRef.current = Date.now() + 240;
    if (shouldRestoreScrollRef.current) {
      shouldRestoreScrollRef.current = false;
      const savedY = scrollMapRef.current[viewKey] ?? 0;
      return restoreScrollPosition(savedY);
    }
    scrollToTopInstant();
    const raf = window.requestAnimationFrame(scrollToTopInstant);
    return () => window.cancelAnimationFrame(raf);
  }, [viewKey]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (historyDepthRef.current > 0) {
        historyDepthRef.current -= 1;
      }
      if (navStateRef.current.currentNavKey === 'home') return;
      isPoppingRef.current = true;
      popOneLayer();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prevKey = lastNavKeyRef.current;
    lastNavKeyRef.current = currentNavKey;

    if (isPoppingRef.current) {
      isPoppingRef.current = false;
      return;
    }
    if (prevKey === currentNavKey) return;

    if (currentNavKey === 'home') {
      historyDepthRef.current = 0;
      return;
    }

    if (prevKey === 'sub:search' && currentNavKey === 'sub:search') return;

    window.history.pushState({ sobjiwalaNav: currentNavKey }, '');
    historyDepthRef.current += 1;
  }, [currentNavKey]);

  // Persistent localStorage cart
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as CartItem[];
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage errors
    }
  }, [cart]);

  const refreshAllRef = useRef<(() => Promise<void>) | null>(null);

  // Real-time Supabase data loaders
  useEffect(() => {
    if (!authReady || !uid) return;
    let active = true;

    const loadProducts = async () => {
      setProductsError('');
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .order('sort_order', { ascending: true })
        .limit(120);
      if (!active) return;
      if (error) {
        if (isPermissionDeniedError(error)) {
          setProductsError(
            tr(
              'Supabase-এ products টেবিলের অনুমতি (GRANT) বন্ধ আছে। অ্যাডমিন প্যানেল থেকে SQL কপি করে Supabase SQL Editor-এ Run করুন।',
              'Supabase permission (GRANT) for the products table is disabled. Copy the SQL from the Admin panel and run it in Supabase SQL Editor.'
            )
          );
        } else {
          console.warn('Products load error:', error.message);
          setProductsError(error.message || tr('সবজির তালিকা লোড করা যায়নি', 'Could not load product list'));
        }
      } else if (data) {
        setProducts(data.map((row) => mapProductRow(row as Record<string, unknown>)));
      }
      setLoadingProducts(false);
    };

    const loadSettings = async (notifyPromo: boolean) => {
      const { data, error } = await supabase
        .from('settings')
        .select('*')
        .in('id', ['shop', 'promo', 'loyalty', 'store_config', 'combos', 'delivery_modes', 'policies', 'areas']);
      if (!active || error || !data) return;

      const rows = data as Array<Record<string, unknown>>;
      setSettings((prev) => mergeAllSettingsRows(prev, rows));
      const combosRow = rows.find((r) => r.id === 'combos');
      if (combosRow) setCombos(mapCombosRow(combosRow));

      const promoRow = rows.find((r) => r.id === 'promo');
      if (promoRow) {
        const nextPromo = mapPromoRow(promoRow);
        const hasContent = Boolean(nextPromo.title.trim() || nextPromo.message.trim());

        let storedSeenVersion = 0;
        try {
          storedSeenVersion = Number(localStorage.getItem(SEEN_PROMO_STORAGE_KEY) || 0) || 0;
        } catch {
          storedSeenVersion = 0;
        }

        if (!nextPromo.isActive) {
          setShowPromoModal(false);
        } else if (notifyPromo && prevPromoVersionRef.current !== null && nextPromo.version > prevPromoVersionRef.current && hasContent) {
          const msg = `${nextPromo.badge || tr('নতুন অফার', 'New Offer')}: ${nextPromo.title || nextPromo.message}`;
          playNewOrderAlertSound();
          showToast(msg, 'info');
          setShowPromoModal(true);
          if (isCustomerNotifEnabled()) {
            void showCustomerPushNotification(tr('সবজিওয়ালা — নতুন অফার!', 'Sobjiwala — New Offer!'), msg, `promo-${nextPromo.version}`);
          }
        } else if (!entryPromoShownRef.current && hasContent && nextPromo.version > storedSeenVersion) {
          entryPromoShownRef.current = true;
          setShowPromoModal(true);
        }

        prevPromoVersionRef.current = nextPromo.version;
        setPromo(nextPromo);
      }
    };

    const loadOrders = async (notifyChanges: boolean) => {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(50);
      if (!active || error || !data) return;
      const list = data.map((row) => mapOrderRow(row as Record<string, unknown>));

      if (notifyChanges && prevOrderStatusRef.current.size > 0) {
        list.forEach((ord) => {
          const old = prevOrderStatusRef.current.get(ord.id);
          if (old && old !== ord.status) {
            const isConfirmed = ord.status === 'accepted';
            const title = isConfirmed
              ? tr('সবজিওয়ালা — অর্ডার কনফার্ম হয়েছে!', 'Sobjiwala — Order Confirmed!')
              : tr('সবজিওয়ালা — অর্ডার আপডেট', 'Sobjiwala — Order Update');
            const msg = isConfirmed
              ? tr(
                  `আপনার অর্ডার ${ord.orderNumber} দোকানদার গ্রহণ ও কনফার্ম করেছেন!`,
                  `Your order ${ord.orderNumber} has been confirmed by the shop!`
                )
              : tr(
                  `অর্ডার ${ord.orderNumber}: এখন "${statusLabel(ord.status)}"`,
                  `Order ${ord.orderNumber}: now "${statusLabel(ord.status)}"`
                );
            if (isCustomerNotifEnabled()) {
              playNewOrderAlertSound();
              showToast(msg, isConfirmed ? 'success' : 'info');
              void showCustomerPushNotification(title, msg, `order-${ord.id}-${ord.status}`);
            }
          }
        });
      }
      const nextMap = new Map<string, OrderStatus>();
      list.forEach((ord) => nextMap.set(ord.id, ord.status));
      prevOrderStatusRef.current = nextMap;
      setOrders(list);
    };

    const loadAddresses = async () => {
      const { data, error } = await supabase
        .from('addresses')
        .select('*')
        .eq('user_id', uid)
        .limit(20);
      if (!active || error || !data) return;
      setAddresses(data.map((row) => mapAddressRow(row as Record<string, unknown>)));
    };

    const loadFeedback = async () => {
      const { data, error } = await supabase
        .from('feedback')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(30);
      if (!active || error || !data) return;
      setFeedbackList(data.map((row) => mapFeedbackRow(row as Record<string, unknown>)));
    };

    const loadReferrals = async () => {
      try {
        const [cfgRes, refRes] = await Promise.all([
          supabase.from('referral_settings').select('*').eq('id', 'default').maybeSingle(),
          supabase
            .from('referrals')
            .select('*')
            .or(`referrer_id.eq.${uid},referee_id.eq.${uid}`)
            .order('created_at', { ascending: false })
            .limit(100),
        ]);
        if (!active) return;
        if (
          (cfgRes.error && isSchemaMissingError(cfgRes.error)) ||
          (refRes.error && isSchemaMissingError(refRes.error))
        ) {
          setReferralAvailable(false);
          return;
        }
        setReferralAvailable(true);
        if (!cfgRes.error && cfgRes.data) {
          setReferralSettings(mapReferralSettingsRow(cfgRes.data as Record<string, unknown>));
        }
        if (!refRes.error && refRes.data) {
          setReferrals(refRes.data.map((row) => mapReferralRow(row as Record<string, unknown>)));
        }
      } catch {
        if (active) setReferralAvailable(false);
      }
    };

    const claimMissingPoints = async () => {
      try {
        const { data: credited, error } = await supabase.rpc('claim_my_missing_order_points');
        if (!error && Number(credited ?? 0) > 0) {
          await Promise.all([refreshProfile(), loadOrders(false)]);
        }
      } catch {
        // Silently ignore if SQL migration has not been run yet
      }
    };

    const refreshAll = async () => {
      await Promise.all([
        loadProducts(),
        loadSettings(false),
        loadOrders(false),
        loadAddresses(),
        loadFeedback(),
        loadReferrals(),
      ]);
      await claimMissingPoints();
    };
    refreshAllRef.current = refreshAll;
    refreshAll();

    const channel = supabase
      .channel(`customer-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
        loadProducts();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, () => {
        loadSettings(true);
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${uid}` },
        () => {
          loadOrders(true);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'addresses', filter: `user_id=eq.${uid}` },
        () => {
          loadAddresses();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'feedback', filter: `user_id=eq.${uid}` },
        () => {
          loadFeedback();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${uid}` },
        () => {
          refreshProfile();
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referral_settings' }, () => {
        loadReferrals();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'referrals' }, () => {
        loadReferrals();
        refreshProfile();
      })
      .subscribe();

    const handleWakeSync = () => {
      if (document.visibilityState === 'visible') {
        loadOrders(true);
        loadAddresses();
        loadSettings(false);
        loadReferrals();
        refreshProfile();
      }
    };
    window.addEventListener('online', handleWakeSync);
    document.addEventListener('visibilitychange', handleWakeSync);

    return () => {
      active = false;
      refreshAllRef.current = null;
      window.removeEventListener('online', handleWakeSync);
      document.removeEventListener('visibilitychange', handleWakeSync);
      supabase.removeChannel(channel);
    };
  }, [authReady, uid, reloadTick]);

  const handlePullRefresh = async () => {
    if (!authReady || !uid) return;
    if (refreshAllRef.current) {
      await refreshAllRef.current();
    } else {
      setReloadTick((v) => v + 1);
    }
    showToast(
      tr(
        'রিফ্রেশ হয়েছে — নতুন দাম ও তথ্য আপডেট করা হয়েছে।',
        'Refreshed — latest prices & data updated.'
      ),
      'success'
    );
  };

  const marketCounts = useMemo(() => {
    const counts: Record<MarketKey, number> = {
      veg: 0,
      fish: 0,
      meat: 0,
      fruit: 0,
      ready_to_cook: 0,
    };
    products.forEach((p) => {
      if (!p.isHidden) {
        counts[getProductMarket(p)] += 1;
      }
    });
    return counts;
  }, [products]);

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => !p.isHidden)
      .filter((p) => (activeMarket ? getProductMarket(p) === activeMarket : true))
      .filter((p) =>
        activeMarket === 'veg' && category !== 'all' ? p.category === category : true
      )
      .filter((p) => {
        if (!q) return true;
        const mk = getProductMarket(p);
        return matchesMultilingualSearch(
          search,
          p,
          mk,
          getEnglishProductName(p.id, p.name),
          getEnglishMarketLabel(mk)
        );
      });
  }, [products, activeMarket, category, search]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((c) => map.set(c.productId, c.qty));
    return map;
  }, [cart]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const visibleCombos = useMemo(() => {
    const list = combos.filter((c) => c.isVisible);
    return [...list].sort((a, b) => {
      if (a.slug === 'discount' && b.slug !== 'discount') return -1;
      if (b.slug === 'discount' && a.slug !== 'discount') return 1;
      return 0;
    });
  }, [combos]);

  const cartSummary = useMemo(() => {
    let total = 0;
    cart.forEach((item) => {
      const live = productMap.get(item.productId);
      const unitPrice = live ? getProductDiscount(live, settings, discOpts).finalPrice : item.price;
      total += unitPrice * item.qty;
    });
    const roundedTotal = roundMoney(total);
    const spendUnit = Math.max(1, Math.floor(Number(settings.loyaltyEarnSpendUnit) || 100));
    const earnRate = Math.max(0, Math.floor(Number(settings.loyaltyEarnPoints) || 0));
    const earnedPoints =
      earnRate > 0 && roundedTotal > 0 ? Math.floor(roundedTotal / spendUnit) * earnRate : 0;
    return {
      count: cart.length,
      total: roundedTotal,
      earnedPoints,
    };
  }, [cart, productMap, settings, discOpts]);

  const setItemInCart = (product: Product, qty: number) => {
    const effectivePrice = getProductDiscount(product, settings, discOpts).finalPrice;
    if (qty <= 0) {
      setCart((prev) => prev.filter((c) => c.productId !== product.id));
      return;
    }
    setCart((prev) => {
      const exists = prev.find((c) => c.productId === product.id);
      if (exists) {
        return prev.map((c) =>
          c.productId === product.id
            ? { ...c, qty, price: effectivePrice, name: product.name, imageUrl: product.imageUrl }
            : c
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          unit: product.unit,
          qty,
          price: effectivePrice,
          imageUrl: product.imageUrl,
          iconKey: product.iconKey,
        },
      ];
    });
  };

  const handleAddComboToCart = (combo: ComboPackage) => {
    const pricing = getComboPricing(combo, productMap, settings, discOpts);
    const availableItems = pricing.resolvedItems.filter(
      (it) => it.product.isAvailable && it.product.stockQty !== 0
    );
    if (availableItems.length === 0) {
      showToast(
        tr('এই কম্বোর পণ্যগুলো এখন স্টকে নেই।', 'Items in this combo are currently unavailable.'),
        'error'
      );
      return;
    }
    setCart((prev) => {
      const next = [...prev];
      for (const it of availableItems) {
        const effPrice = getProductDiscount(it.product, settings, discOpts).finalPrice;
        const idx = next.findIndex((c) => c.productId === it.product.id);
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            qty: Number((next[idx].qty + it.qty).toFixed(2)),
            price: effPrice,
            name: it.product.name,
            imageUrl: it.product.imageUrl,
          };
        } else {
          next.push({
            productId: it.product.id,
            name: it.product.name,
            unit: it.product.unit,
            qty: it.qty,
            price: effPrice,
            imageUrl: it.product.imageUrl,
            iconKey: it.product.iconKey,
          });
        }
      }
      return next;
    });
    setSelectedCombo(null);
    showToast(
      tr(
        `${combo.nameBn} কার্টে যোগ হয়েছে! (${num(availableItems.length)}টি পণ্য)`,
        `${combo.nameEn} added to cart! (${num(availableItems.length)} items)`
      ),
      'success'
    );
  };

  const quickAdjust = (product: Product, delta: number) => {
    const available = product.isAvailable && product.stockQty !== 0;
    if (!available) return;
    const current = cartQtyMap.get(product.id) || 0;
    const step = product.unit === 'kg' ? 0.5 : 1;
    const next = current === 0 && delta > 0 ? Math.max(product.minOrder, step) : Number((current + delta * step).toFixed(2));
    if (product.stockQty >= 0 && next > product.stockQty) {
      showToast(
        tr(`মজুত আছে মাত্র ${qty(product.stockQty, product.unit)}`, `Only ${qty(product.stockQty, product.unit)} in stock`),
        'error'
      );
      return;
    }
    if (next <= 0) {
      setItemInCart(product, 0);
    } else {
      setItemInCart(product, next);
    }
  };

  const syncCartPrices = () => {
    setCart((prev) =>
      prev.map((item) => {
        const live = productMap.get(item.productId);
        return live
          ? {
              ...item,
              price: getProductDiscount(live, settings, discOpts).finalPrice,
              name: live.name,
              imageUrl: live.imageUrl,
            }
          : item;
      })
    );
    showToast(tr('নতুন দাম অনুযায়ী কার্ট আপডেট হয়েছে।', 'Cart updated with latest prices.'), 'success');
  };

  const handleReorder = (order: Order) => {
    const nextCart: CartItem[] = [];
    let skipped = 0;

    order.items.forEach((item) => {
      const live = productMap.get(item.productId);
      if (live && !live.isHidden && live.isAvailable && live.stockQty !== 0) {
        nextCart.push({
          productId: live.id,
          name: live.name,
          unit: live.unit,
          qty: item.qty,
          price: getProductDiscount(live, settings, discOpts).finalPrice,
          imageUrl: live.imageUrl,
          iconKey: live.iconKey,
        });
      } else {
        skipped++;
      }
    });

    if (nextCart.length === 0) {
      showToast(tr('এই অর্ডারের পণ্যগুলো এখন স্টকে নেই।', 'Items from this order are currently out of stock.'), 'error');
      return;
    }
    setCart(nextCart);
    setTab('cart');
    showToast(
      skipped > 0
        ? tr(
            `কার্টে যোগ হয়েছে (${num(skipped)}টি পণ্য আজ নেই)`,
            `Added to cart (${num(skipped)} unavailable today)`
          )
        : tr('আগের অর্ডারের পণ্য কার্টে যোগ হয়েছে!', 'Previous order items added to cart!'),
      'success'
    );
  };

  const pendingOrdersCount = orders.filter((o) =>
    ['pending', 'accepted', 'on_the_way'].includes(o.status)
  ).length;

  const hasUnreadPromo = hasPromoContent && promo.version > seenPromoVersion;
  const promoTheme = getPromoThemeClasses(promo.theme || 'green');

  const handleOpenNotifications = () => {
    setShowNotifSheet(true);
    if (promo.version > 0) {
      markPromoSeen(promo.version);
    }
  };

  const handleRequestNotifPermission = async () => {
    if (!('Notification' in window)) {
      showToast(
        tr(
          'আপনার ব্রাউজারে পুশ নোটিফিকেশন সমর্থিত নয়, তবে অ্যাপের ভেতরে নোটিফিকেশন পাবেন।',
          'Push notifications are not supported in your browser, but you will still see in-app alerts.'
        ),
        'info'
      );
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      showToast(
        tr('নতুন অফার ও অর্ডার আপডেটের নোটিফিকেশন চালু হয়েছে!', 'Offer & order update notifications enabled!'),
        'success'
      );
    } else {
      showToast(tr('ব্রাউজার নোটিফিকেশন বন্ধ রাখা হয়েছে।', 'Browser notifications remain turned off.'), 'info');
    }
  };

  const canSeeReferral =
    referralAvailable && referralSettings.isVisibleToCustomers && !profile?.referralHidden;

  useEffect(() => {
    if (tab === 'refer' && !canSeeReferral) {
      setTab('shop');
    }
  }, [tab, canSeeReferral]);

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {/* Top Sticky Bar — compact single row, brand + language toggle + persistent phone & WhatsApp */}
      <header className="sticky top-0 z-30 bg-[#075E54] text-white h-14 px-2 sm:px-6 flex items-center justify-between gap-1 sm:gap-4 shadow-sm">
        <button
          type="button"
          onClick={() => switchMainTab('shop')}
          className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1 max-w-[36%] sm:max-w-none"
        >
          <ShoppingBasket className="w-5 h-5 sm:w-6 sm:h-6 text-[#DCF8C6] shrink-0" />
          <span className="text-[14px] sm:text-xl font-bold tracking-tight truncate">{shopNameText(settings.shopName)}</span>
        </button>

        {/* Desktop inline navigation (Profile button stays in top-right corner on all sizes) */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-white/90">
          <button
            type="button"
            onClick={() => switchMainTab('shop')}
            className={`whitespace-nowrap shrink-0 py-1 ${tab === 'shop' ? 'text-white border-b-2 border-[#DCF8C6] font-bold' : 'hover:text-white'}`}
          >
            {tr('বাজার', 'Market')}
          </button>
          <button
            type="button"
            onClick={() => switchMainTab('cart')}
            className={`whitespace-nowrap shrink-0 py-1 ${tab === 'cart' ? 'text-white border-b-2 border-[#DCF8C6] font-bold' : 'hover:text-white'}`}
          >
            {tr('কার্ট', 'Cart')} {cartSummary.count > 0 ? `(${num(cartSummary.count)})` : ''}
          </button>
          <button
            type="button"
            onClick={() => switchMainTab('orders')}
            className={`whitespace-nowrap shrink-0 py-1 ${tab === 'orders' ? 'text-white border-b-2 border-[#DCF8C6] font-bold' : 'hover:text-white'}`}
          >
            {tr('আমার অর্ডার', 'My Orders')} {pendingOrdersCount > 0 ? `(${num(pendingOrdersCount)})` : ''}
          </button>
        </nav>

        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <LanguageToggle variant="header" className="mr-0.5" />
          <a
            href={buildWhatsAppLink(
              settings.whatsapp,
              tr('আসসালামু আলাইকুম, বাজার অর্ডার করতে চাই।', 'Assalamu Alaikum, I would like to place an order.')
            )}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={tr('হোয়াটসঅ্যাপে মেসেজ করুন', 'Message on WhatsApp')}
            className="w-7 h-7 sm:w-10 sm:h-10 rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors shrink-0"
          >
            <MessageCircle className="w-4 h-4 sm:w-5 sm:h-5" />
          </a>
          <button
            type="button"
            onClick={() =>
              setCallTarget({
                name: shopNameText(settings.shopName),
                roleLabel: tr('দোকান', 'Shop'),
                phone: settings.phone,
                whatsapp: settings.whatsapp,
                message: tr('আসসালামু আলাইকুম, বাজার অর্ডার সম্পর্কে কথা বলতে চাই।', 'Assalamu Alaikum, I would like to talk about an order.'),
              })
            }
            aria-label={tr('দোকানে কল করুন', 'Call shop')}
            className="w-7 h-7 sm:w-10 sm:h-10 rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors shrink-0"
          >
            <Phone className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          <button
            type="button"
            onClick={handleOpenNotifications}
            aria-label={tr('নোটিফিকেশন দেখুন', 'View notifications')}
            className="relative w-7 h-7 sm:w-10 sm:h-10 rounded-xl hover:bg-white/10 flex items-center justify-center transition-colors shrink-0"
          >
            <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
            {hasUnreadPromo && (
              <span className="absolute top-1 right-1 sm:top-1.5 sm:right-1.5 w-2 h-2 rounded-full bg-amber-300 ring-2 ring-[#075E54]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowPointsModal(true)}
            aria-label={tr('আমার পয়েন্ট দেখুন', 'View my points')}
            title={tr(
              `আমার পয়েন্ট: ${num(Math.max(0, Math.floor(Number(profile?.loyaltyPoints ?? 0))))}`,
              `My points: ${num(Math.max(0, Math.floor(Number(profile?.loyaltyPoints ?? 0))))}`
            )}
            className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 hover:from-violet-600 hover:to-fuchsia-600 border border-white/40 text-white shadow-md shadow-purple-950/30 flex items-center gap-1 sm:gap-1.5 transition-all active:scale-95 shrink-0"
          >
            <Coins className="w-4 h-4 shrink-0 text-yellow-300" />
            <span className="text-[13px] sm:text-sm font-extrabold tabular-nums leading-none">
              {num(Math.max(0, Math.floor(Number(profile?.loyaltyPoints ?? 0))))}
            </span>
          </button>
          <button
            type="button"
            onClick={() => switchMainTab('profile')}
            aria-label={tr('প্রোফাইল ও ঠিকানা', 'Profile & addresses')}
            title={tr('প্রোফাইল', 'Profile')}
            className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl overflow-hidden flex items-center justify-center transition-colors shrink-0 ${
              tab === 'profile'
                ? 'bg-white/25 ring-2 ring-[#DCF8C6] text-[#DCF8C6]'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            {profile?.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.name || tr('প্রোফাইল', 'Profile')}
                className="w-full h-full object-cover"
              />
            ) : (
              <UserIcon className="w-[17px] h-[17px] sm:w-5 sm:h-5" />
            )}
          </button>
        </div>
      </header>

      {/* Global Discount Schedule Countdown Banner (visible on ALL pages) */}
      {settings.discountEnabled &&
        areaDiscountAllowed &&
        (scheduleState.phase === 'scheduled' ||
          (scheduleState.phase === 'active' && scheduleState.endMs !== null)) && (
          <div
            className={`px-4 py-2 text-center text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm ${
              scheduleState.phase === 'scheduled'
                ? 'bg-amber-500 text-white'
                : 'bg-rose-600 text-white'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span className="tabular-nums">
              {scheduleState.phase === 'scheduled'
                ? tr(
                    `ডিসকাউন্ট চালু হতে বাকি: ${scheduleState.formattedClock}`,
                    `Discount starts in: ${scheduleState.formattedClock}`
                  )
                : tr(
                    `ডিসকাউন্ট শেষ হতে বাকি: ${scheduleState.formattedClock}`,
                    `Discount ends in: ${scheduleState.formattedClock}`
                  )}
            </span>
          </div>
        )}

      {/* Schema missing notice */}
      {schemaMissing && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-center text-sm font-medium">
          {tr(
            'ডাটাবেস টেবিল এখনও তৈরি হয়নি — আপনার Supabase SQL Editor-এ supabase_schema.sql ফাইলটি একবার Run করুন।',
            'Database tables are not created yet — please run supabase_schema.sql once in your Supabase SQL Editor.'
          )}
        </div>
      )}

      {/* Main Content Container with Pull-to-Refresh */}
      <PullToRefresh
        onRefresh={handlePullRefresh}
        disabled={Boolean(pickerProduct || selectedCombo || feedbackModal || showPointsModal || showNotifSheet || (showPromoModal && hasPromoContent))}
        pullText={tr('রিফ্রেশ করতে নিচে টানুন', 'Pull down to refresh')}
        releaseText={tr('ছেড়ে দিন রিফ্রেশ করতে', 'Release to refresh')}
        refreshingText={tr('আপডেট হচ্ছে...', 'Refreshing...')}
      >
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4">
        {tab === 'shop' && showPriceTable && (
          <TodayPriceTable
            products={products}
            lastPriceUpdateAt={settings.lastPriceUpdateAt}
            onBack={handleGoBack}
          />
        )}

        {tab === 'shop' && !showPriceTable && (
          <div className={`space-y-4 ${cartSummary.count > 0 ? 'pb-36' : 'pb-24'} lg:pb-12 animate-fade-in`}>
            {/* Admin Daily Advertisement / Offer Banner */}
            {hasPromoContent && (
              <div
                className={`rounded-3xl border overflow-hidden shadow-sm ${promoTheme.cardClass}`}
              >
                {promo.imageUrl && (
                  <div className="relative h-36 sm:h-44 w-full bg-black/15 overflow-hidden">
                    <img
                      src={promo.imageUrl}
                      alt={promo.title || tr('আজকের অফার', "Today's offer")}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                  </div>
                )}
                <div className="p-4 sm:p-5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${promoTheme.badgeClass}`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {promo.badge || tr('আজকের অফার', "Today's Offer")}
                    </span>
                    {promo.publishedAt && (
                      <span className="text-[11px] text-white/80">
                        {time(promo.publishedAt)}
                      </span>
                    )}
                  </div>
                  {promo.title && (
                    <h2 className="text-lg sm:text-xl font-bold leading-snug">
                      {promo.title}
                    </h2>
                  )}
                  {promo.message && (
                    <p className="text-sm text-white/90 leading-relaxed whitespace-pre-line">
                      {promo.message}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Top Global Search Bar — always right at the top above all markets */}
            {!activeMarket && (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-5 h-5 text-[#54656F] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={tr(
                      'বাংলা / English / Banglish-এ খুঁজুন (যেমন: আলু, alu, potato)...',
                      'Search in Bangla, English or Banglish (e.g. alu, আলু, potato)...'
                    )}
                    className="w-full min-h-[50px] pl-12 pr-11 rounded-2xl bg-white border border-slate-200 shadow-sm text-base focus:border-[#128C7E] focus:outline-none"
                  />
                  {search.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label={tr('সার্চ মুছুন', 'Clear search')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-xl text-[#54656F] hover:bg-slate-100 flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {search.trim().length > 0 && (
                  <div className="flex items-center justify-between gap-2 px-1">
                    <p className="text-xs font-semibold text-[#54656F] tabular-nums">
                      {tr(
                        `সব বাজার থেকে ${num(visibleProducts.length)}টি পণ্য পাওয়া গেছে`,
                        `${num(visibleProducts.length)} item${visibleProducts.length === 1 ? '' : 's'} found across all markets`
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="text-xs font-bold text-[#075E54] hover:underline whitespace-nowrap shrink-0"
                    >
                      {tr('সব বাজার দেখুন', 'Show all markets')}
                    </button>
                  </div>
                )}

                {/* Closed-Shop Pre-order Warning Banner — directly below search bar */}
                {!settings.isOpen && (
                  <div className="rounded-2xl bg-red-600 text-white px-4 py-3 shadow-sm flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-yellow-200" />
                    <p className="text-xs sm:text-sm font-bold leading-relaxed">
                      {settings.shopClosedNotice || DEFAULT_SHOP_CLOSED_NOTICE}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Market Hub (5 Sections) OR Dedicated Market View */}
            {!activeMarket ? (
              search.trim().length === 0 && (
              <div className="space-y-4">
                {/* Combo Packages Section — compact horizontal scrollable bar with left/right arrows */}
                {visibleCombos.length > 0 && (
                  <section className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <h2 className="text-sm sm:text-base font-bold text-[#111B21] flex items-center gap-1.5">
                        <Package className="w-4 h-4 text-[#075E54]" />
                        {tr('কম্বো প্যাকেজ', 'Combo Packages')}
                      </h2>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#E8F5E9] text-[#075E54]">
                        {tr(`${num(visibleCombos.length)}টি প্যাকেজ`, `${num(visibleCombos.length)} packs`)}
                      </span>
                    </div>

                    <ScrollableTabBar fadeColor="#F6F8F7" showHint={visibleCombos.length > 1}>
                      {visibleCombos.map((combo) => {
                        const pricing = getComboPricing(combo, productMap, settings, discOpts);
                        const slugTheme: Record<ComboSlug, { box: string; iconBg: string; icon: React.ComponentType<{ className?: string }> }> = {
                          discount: {
                            box: 'bg-gradient-to-r from-rose-50 to-amber-50/80 border-rose-300 hover:border-rose-400',
                            iconBg: 'bg-rose-600 text-white',
                            icon: Percent,
                          },
                          family: {
                            box: 'bg-white border-emerald-200 hover:border-emerald-400',
                            iconBg: 'bg-emerald-600 text-white',
                            icon: Users,
                          },
                          bachelor: {
                            box: 'bg-white border-sky-200 hover:border-sky-400',
                            iconBg: 'bg-sky-600 text-white',
                            icon: UserIcon,
                          },
                          ready_to_cook: {
                            box: 'bg-white border-teal-200 hover:border-teal-400',
                            iconBg: 'bg-teal-700 text-white',
                            icon: ChefHat,
                          },
                        };
                        const th = slugTheme[combo.slug] || slugTheme.family;
                        const Icon = th.icon;
                        return (
                          <button
                            key={combo.id}
                            type="button"
                            onClick={() => setSelectedCombo(combo)}
                            className={`min-h-[50px] px-3 py-1.5 rounded-2xl border shadow-sm transition-all active:scale-[0.98] inline-flex items-center gap-2 shrink-0 whitespace-nowrap ${th.box}`}
                          >
                            <span className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${th.iconBg}`}>
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            <span className="text-[13px] sm:text-sm font-bold text-[#111B21] leading-tight">
                              {tr(combo.nameBn, combo.nameEn)}
                            </span>
                            {pricing.hasDiscount ? (
                              <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-bold tabular-nums leading-none shrink-0">
                                {tr(`${taka(pricing.savings)} ছাড়`, `-${taka(pricing.savings)}`)}
                              </span>
                            ) : pricing.validCount > 0 ? (
                              <span className="text-[11px] font-bold text-[#075E54] tabular-nums leading-none shrink-0">
                                {taka(pricing.finalTotal)}
                              </span>
                            ) : null}
                            <ArrowRight className="w-3.5 h-3.5 text-[#54656F] shrink-0" />
                          </button>
                        );
                      })}
                    </ScrollableTabBar>
                  </section>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div>
                    <h1 className="text-2xl font-bold text-[#111B21]">
                      {tr('আজকের তাজা বাজার', "Today's Fresh Market")}
                    </h1>
                    <p className="text-xs text-[#54656F]">
                      {tr('শেষ আপডেট', 'Last updated')}: {time(settings.lastPriceUpdateAt)}
                      <span aria-hidden="true"> · </span>
                      {tr(
                        `${taka(settings.freeDeliveryMinOrder)}+ অর্ডারে ফ্রি ডেলিভারি`,
                        `Free delivery on ${taka(settings.freeDeliveryMinOrder)}+`
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openPriceTable}
                    className="min-h-[42px] px-4 rounded-xl bg-white border border-slate-200 hover:border-[#128C7E] text-[#075E54] text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Table2 className="w-4 h-4" />
                    {tr('আজকের দাম', "Today's Prices")}
                  </button>
                </div>

                {/* 5 Main Market Cards (4 regular in 2x2 + featured full-width Ready to Cook) */}
                <div className="grid grid-cols-2 gap-3.5 sm:gap-4">
                  {MARKETS.map((m) => {
                    const isFeatured = m.key === 'ready_to_cook';
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => openMarket(m.key)}
                        className={`group text-left rounded-3xl border overflow-hidden transition-all active:scale-[0.98] shadow-sm hover:shadow-md ${m.cardBg} ${m.cardBorder} ${
                          isFeatured
                            ? 'col-span-2 flex flex-row items-stretch min-h-[128px] sm:min-h-[148px]'
                            : 'flex flex-col justify-between'
                        }`}
                      >
                        <div
                          className={`relative overflow-hidden bg-slate-100 shrink-0 ${
                            isFeatured
                              ? 'w-[44%] sm:w-[40%]'
                              : 'w-full aspect-[4/3]'
                          }`}
                        >
                          <MarketArtwork
                            market={m.key}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />
                          <span
                            className={`absolute top-2.5 right-2.5 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-white/95 shadow-sm tabular-nums whitespace-nowrap ${m.accentText}`}
                          >
                            {marketCounts[m.key] > 0
                              ? tr(`${num(marketCounts[m.key])}টি`, `${num(marketCounts[m.key])} items`)
                              : tr('শীঘ্রই', 'Soon')}
                          </span>
                        </div>
                        <div
                          className={`p-3 sm:p-5 flex flex-col gap-1.5 flex-1 min-w-0 ${
                            isFeatured ? 'justify-center' : 'justify-between'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <h2 className={`font-bold leading-snug break-words ${isFeatured ? 'text-base sm:text-2xl' : 'text-[15px] sm:text-xl'} ${m.accentText}`}>
                              {marketLabel(m.key)}
                            </h2>
                            <p className={`text-[11px] sm:text-xs text-[#111B21]/75 leading-snug break-words ${isFeatured ? 'sm:text-sm' : 'line-clamp-2'}`}>
                              {marketSubtitle(m.key)}
                            </p>
                          </div>
                          <div className={`text-xs sm:text-sm font-bold flex items-center gap-1 pt-0.5 ${m.accentText}`}>
                            {tr('প্রবেশ করুন', 'Explore')}
                            <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Review & Complaint Actions */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setFeedbackModal({ type: 'review', order: null })}
                    className="min-h-[50px] px-2.5 sm:px-3.5 rounded-2xl bg-white border border-slate-200 hover:border-[#128C7E] text-[#075E54] font-bold text-[13px] sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm transition-colors text-center leading-tight"
                  >
                    <Star className="w-4 h-4 fill-amber-400 text-amber-500 shrink-0" />
                    <span>{tr('রিভিউ দিন', 'Write Review')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedbackModal({ type: 'complaint', order: null })}
                    className="min-h-[50px] px-2.5 sm:px-3.5 rounded-2xl bg-white border border-slate-200 hover:border-rose-400 text-rose-700 font-bold text-[13px] sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 shadow-sm transition-colors text-center leading-tight"
                  >
                    <MessageSquareWarning className="w-4 h-4 shrink-0" />
                    <span>{tr('অভিযোগ জানান', 'Complaint')}</span>
                  </button>
                </div>

                {/* Terms & Policies Footer */}
                <footer className="pt-3 pb-2 text-center text-[11px] text-[#54656F] space-y-1.5">
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-semibold text-[#075E54]">
                    <button type="button" onClick={() => setPolicyModalKey('terms')} className="hover:underline inline-flex items-center gap-1">
                      <FileText className="w-3 h-3" />
                      {tr('শর্তাবলী', 'Terms')}
                    </button>
                    <span className="text-slate-300">·</span>
                    <button type="button" onClick={() => setPolicyModalKey('privacy')} className="hover:underline">
                      {tr('প্রাইভেসি পলিসি', 'Privacy Policy')}
                    </button>
                    <span className="text-slate-300">·</span>
                    <button type="button" onClick={() => setPolicyModalKey('refund')} className="hover:underline">
                      {tr('রিটার্ন/রিফান্ড', 'Refund Policy')}
                    </button>
                    <span className="text-slate-300">·</span>
                    <button type="button" onClick={() => setPolicyModalKey('delivery')} className="hover:underline">
                      {tr('ডেলিভারি পলিসি', 'Delivery Policy')}
                    </button>
                  </div>
                </footer>
              </div>
              )
            ) : (
              <div className="space-y-4">
                {/* Active Market Header */}
                <div className={`rounded-3xl p-3.5 sm:p-5 flex items-center justify-between gap-2.5 sm:gap-3 shadow-sm ${MARKET_MAP[activeMarket].headerBg}`}>
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={handleGoBack}
                      aria-label={tr('সব বাজারে ফিরে যান', 'Back to all markets')}
                      className="min-w-[40px] min-h-[40px] rounded-2xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div className="min-w-0">
                      <h1 className="text-lg sm:text-2xl font-bold leading-snug break-words">
                        {marketLabel(activeMarket)}
                      </h1>
                      <p className="text-[11px] sm:text-xs text-white/85 leading-snug">
                        {marketSubtitle(activeMarket)} · {tr(`${num(marketCounts[activeMarket])}টি পণ্য`, `${num(marketCounts[activeMarket])} items`)}
                      </p>
                    </div>
                  </div>
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden bg-white/20 ring-2 ring-white/40 shadow-sm shrink-0">
                    <MarketArtwork market={activeMarket} className="w-full h-full object-cover" />
                  </div>
                </div>

                {/* Quick Market Switcher Pills with swipe arrows & hint */}
                <ScrollableTabBar>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMarket(null);
                      setCategory('all');
                      setSearch('');
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 text-[#111B21] text-sm font-semibold whitespace-nowrap shrink-0"
                  >
                    {tr('সব বাজার', 'All Markets')}
                  </button>
                  {MARKETS.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => {
                        setActiveMarket(m.key);
                        setCategory('all');
                        setSearch('');
                      }}
                      className={`min-h-[40px] px-4 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 transition-colors ${
                        activeMarket === m.key
                          ? m.chipBg
                          : 'bg-white text-[#54656F] border border-slate-200'
                      }`}
                    >
                      {marketLabel(m.key)}
                    </button>
                  ))}
                </ScrollableTabBar>

                {/* Search bar scoped to selected market */}
                <div className="relative">
                  <Search className="w-5 h-5 text-[#54656F] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={tr(
                      `${marketShort(activeMarket)} খুঁজুন (বাংলা / English / Banglish)...`,
                      `Search ${marketShort(activeMarket).toLowerCase()} (Bangla / English / Banglish)...`
                    )}
                    className="w-full min-h-[48px] pl-12 pr-4 rounded-2xl bg-white border border-slate-200 text-base focus:border-[#128C7E]"
                  />
                </div>

                {/* Vegetable sub-categories only inside সবজি বাজার */}
                {activeMarket === 'veg' && (
                  <ScrollableTabBar>
                    {(['all', 'leafy', 'fruit', 'root', 'spice'] as const).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`min-h-[40px] px-4 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          category === cat
                            ? 'bg-[#075E54] text-white'
                            : 'bg-white text-[#54656F] border border-slate-200 hover:text-[#111B21]'
                        }`}
                      >
                        {catLabel(cat)}
                      </button>
                    ))}
                  </ScrollableTabBar>
                )}
              </div>
            )}

            {/* Product Grid (shown when inside a market OR when user searches globally on home) */}
            {(activeMarket !== null || search.trim().length > 0) && (loadingProducts ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="bg-white rounded-3xl border border-slate-200 p-3 space-y-3 animate-pulse">
                    <div className="aspect-[4/3] rounded-2xl bg-slate-200" />
                    <div className="h-4 bg-slate-200 rounded w-2/3" />
                    <div className="h-4 bg-slate-200 rounded w-1/2" />
                    <div className="h-10 bg-slate-100 rounded-xl" />
                  </div>
                ))}
              </div>
            ) : productsError ? (
              <div className="bg-red-50 rounded-3xl border border-red-200 p-8 text-center space-y-3">
                <p className="text-lg font-bold text-red-900">
                  {tr('পণ্য তালিকা লোড করা যায়নি', 'Could not load products')}
                </p>
                <p className="text-sm text-red-800">{productsError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setLoadingProducts(true);
                    setReloadTick((v) => v + 1);
                  }}
                  className="min-h-[44px] px-6 rounded-2xl bg-[#075E54] text-white font-semibold text-sm"
                >
                  {tr('আবার লোড করুন', 'Reload')}
                </button>
              </div>
            ) : visibleProducts.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 text-center space-y-3">
                <p className="text-lg font-bold text-[#111B21]">
                  {activeMarket
                    ? tr(`${marketLabel(activeMarket)} — কোনো পণ্য পাওয়া যায়নি`, `${marketLabel(activeMarket)} — No items found`)
                    : tr('কোনো পণ্য পাওয়া যায়নি', 'No items found')}
                </p>
                <p className="text-sm text-[#54656F] max-w-sm mx-auto">
                  {activeMarket && marketCounts[activeMarket] === 0
                    ? marketEmptyHint(activeMarket)
                    : tr('অন্য নাম লিখে খুঁজে দেখুন অথবা সব বাজারে ফিরে যান।', 'Try a different search term or go back to all markets.')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setCallTarget({
                        name: shopNameText(settings.shopName),
                        roleLabel: tr('দোকান', 'Shop'),
                        phone: settings.phone,
                        whatsapp: settings.whatsapp,
                        message: tr('আসসালামু আলাইকুম, পণ্য সম্পর্কে জানতে চাই।', 'Assalamu Alaikum, I would like to ask about available products.'),
                      })
                    }
                    className="min-h-[42px] px-5 rounded-2xl bg-[#075E54] text-white font-semibold text-sm inline-flex items-center gap-1.5"
                  >
                    <Phone className="w-4 h-4" />
                    {tr('দোকানে কল করুন', 'Call Shop')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoadingProducts(true);
                      setReloadTick((v) => v + 1);
                    }}
                    className="min-h-[42px] px-5 rounded-2xl bg-[#E8F5E9] text-[#075E54] font-semibold text-sm"
                  >
                    {tr('আবার চেক করুন', 'Check Again')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
                {visibleProducts.map((product) => {
                  const available = product.isAvailable && product.stockQty !== 0;
                  const qtyInCart = cartQtyMap.get(product.id) || 0;
                  const displayName = productName(product.id, product.name);
                  const disc = getProductDiscount(product, settings, discOpts);

                  return (
                    <article
                      key={product.id}
                      className={`bg-white rounded-3xl border overflow-hidden flex flex-col transition-shadow ${
                        available
                          ? 'border-slate-200 hover:shadow-sm'
                          : 'border-slate-200/70 bg-slate-50 opacity-80'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!available}
                        onClick={() => setPickerProduct({ product, initialQty: qtyInCart || undefined })}
                        className="relative aspect-[4/3] w-full overflow-hidden text-left disabled:cursor-not-allowed"
                      >
                        <VegVisual
                          imageUrl={product.imageUrl}
                          iconKey={product.iconKey}
                          name={displayName}
                          grayscale={!available}
                          className="w-full h-full"
                        />
                        {disc.hasDiscount && available && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[11px] font-extrabold shadow-sm tabular-nums">
                            {tr(disc.labelBn, disc.labelEn)}
                          </span>
                        )}
                        {!available && (
                          <div className="absolute inset-0 bg-slate-900/45 flex items-center justify-center">
                            <span className="text-white text-sm font-bold px-3 py-1 bg-slate-900/70 rounded-lg">
                              {tr('আজ নেই', 'Sold out')}
                            </span>
                          </div>
                        )}
                      </button>

                      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
                        <div className="min-w-0">
                          {!activeMarket && (
                            <p className={`text-[11px] font-semibold mb-0.5 leading-tight ${MARKET_MAP[getProductMarket(product)].accentText}`}>
                              {marketLabel(getProductMarket(product))}
                            </p>
                          )}
                          <h2 className="text-[15px] sm:text-lg font-bold text-[#111B21] leading-snug line-clamp-2 break-words">
                            {displayName}
                          </h2>
                          {disc.hasDiscount ? (
                            <div className="flex flex-wrap items-baseline gap-x-1.5 mt-0.5 tabular-nums">
                              <span className="text-xs text-slate-400 line-through">
                                {taka(disc.originalPrice)}
                              </span>
                              <span className="text-sm sm:text-base font-extrabold text-[#075E54]">
                                {taka(disc.finalPrice)}
                                <span className="text-xs font-medium text-[#54656F]">
                                  /{unitLabel(product.unit)}
                                </span>
                              </span>
                            </div>
                          ) : (
                            <p className="text-sm sm:text-base font-bold text-[#075E54] tabular-nums mt-0.5">
                              {taka(product.price)}
                              <span className="text-xs font-medium text-[#54656F]">
                                /{unitLabel(product.unit)}
                              </span>
                            </p>
                          )}
                          {(() => {
                            const itemPts = estimateProductPoints(settings, disc.finalPrice);
                            if (itemPts <= 0) return null;
                            return (
                              <div className="mt-1.5 inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full bg-gradient-to-r from-violet-50 to-fuchsia-50 border border-purple-200/90 text-[10.5px] sm:text-[11px] font-bold text-purple-800 leading-tight">
                                <Coins className="w-3 h-3 text-fuchsia-600 shrink-0" />
                                <span className="truncate tabular-nums">
                                  {tr(
                                    `কিনলে +${num(itemPts)} পয়েন্ট পাবেন`,
                                    `Earn +${num(itemPts)} pts`
                                  )}
                                </span>
                              </div>
                            );
                          })()}
                        </div>

                        {!available ? (
                          <button
                            type="button"
                            disabled
                            className="w-full min-h-[44px] rounded-2xl bg-slate-200 text-slate-500 text-sm font-semibold cursor-not-allowed"
                          >
                            {tr('আজ নেই', 'Sold out')}
                          </button>
                        ) : qtyInCart > 0 ? (
                          <div className="flex items-center justify-between gap-1 bg-[#E8F5E9] rounded-2xl p-1 border border-[#128C7E]/25">
                            <button
                              type="button"
                              onClick={() => quickAdjust(product, -1)}
                              aria-label={tr('পরিমাণ কমান', 'Decrease quantity')}
                              className="w-10 h-10 rounded-xl bg-white text-[#075E54] flex items-center justify-center shadow-sm active:scale-95"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPickerProduct({ product, initialQty: qtyInCart })}
                              className="text-sm font-bold text-[#075E54] tabular-nums px-1 whitespace-nowrap"
                            >
                              {qty(qtyInCart, product.unit)}
                            </button>
                            <button
                              type="button"
                              onClick={() => quickAdjust(product, 1)}
                              aria-label={tr('পরিমাণ বাড়ান', 'Increase quantity')}
                              className="w-10 h-10 rounded-xl bg-[#075E54] text-white flex items-center justify-center shadow-sm active:scale-95"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPickerProduct({ product })}
                            className="w-full min-h-[44px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white text-sm font-bold flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
                          >
                            <Plus className="w-4 h-4" />
                            {tr('যোগ করুন', 'Add')}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {tab === 'cart' && (
          <CartCheckoutView
            cart={cart}
            products={products}
            settings={settings}
            addresses={addresses}
            shopOpen={settings.isOpen}
            nowMs={nowMs}
            onSettingsChange={setSettings}
            onUpdateQty={(productId, qty) => {
              const p = products.find((x) => x.id === productId);
              if (p) setItemInCart(p, qty);
              else setCart((prev) => prev.map((c) => (c.productId === productId ? { ...c, qty } : c)));
            }}
            onRemoveItem={(productId) => setCart((prev) => prev.filter((c) => c.productId !== productId))}
            onSyncCartPrices={syncCartPrices}
            onClearCart={() => setCart([])}
            onOpenQtyPicker={(product, currentQty) => setPickerProduct({ product, initialQty: currentQty })}
            onGoToShop={() => setTab('shop')}
            onGoToOrders={() => setTab('orders')}
            onOrderPlaced={(newOrder) =>
              setOrders((prev) => [newOrder, ...prev.filter((x) => x.id !== newOrder.id)])
            }
            onAddressAdded={(addr) =>
              setAddresses((prev) => [addr, ...prev.filter((a) => a.id !== addr.id)])
            }
            onBack={handleGoBack}
            onToast={showToast}
          />
        )}

        {tab === 'orders' && (
          <CustomerOrdersView
            orders={orders}
            settings={settings}
            feedbackList={feedbackList}
            onReorder={handleReorder}
            onOpenFeedback={(type, order) => setFeedbackModal({ type, order })}
            onBack={handleGoBack}
            onToast={showToast}
          />
        )}

        {tab === 'refer' && canSeeReferral && (
          <CustomerReferView
            profile={profile}
            settings={settings}
            referralSettings={referralSettings}
            referrals={referrals}
            onBack={handleGoBack}
            onToast={showToast}
          />
        )}

        {tab === 'profile' && (
          <CustomerProfileView
            addresses={addresses}
            settings={settings}
            feedbackList={feedbackList}
            activeSection={profileSection}
            onSectionChange={openProfileSection}
            onAddressesChange={setAddresses}
            onSettingsChange={setSettings}
            showReferralCard={canSeeReferral}
            onOpenRefer={() => openReferPage('profile')}
            onOpenFeedback={(type) => setFeedbackModal({ type, order: null })}
            onBack={handleGoBack}
            onToast={showToast}
          />
        )}
      </main>
      </PullToRefresh>

      {/* Floating Cart Bar (only on shop tab when cart has items) */}
      {tab === 'shop' && !showPriceTable && cartSummary.count > 0 && (
        <div className="fixed bottom-[72px] lg:bottom-6 left-3 right-3 sm:left-4 sm:right-4 z-30 flex justify-center pointer-events-none">
          <button
            type="button"
            onClick={() => switchMainTab('cart')}
            className="pointer-events-auto w-full max-w-lg min-h-[52px] px-4 sm:px-5 py-2.5 rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white shadow-lg flex items-center justify-between gap-2 sm:gap-3 transition-transform active:scale-[0.99]"
          >
            <span className="text-[13px] sm:text-base font-bold tabular-nums leading-tight text-left min-w-0 flex flex-wrap items-center gap-x-1.5">
              <span>
                {tr(
                  `${num(cartSummary.count)}টি আইটেম · ${taka(cartSummary.total)}`,
                  `${num(cartSummary.count)} item${cartSummary.count > 1 ? 's' : ''} · ${taka(cartSummary.total)}`
                )}
              </span>
              {cartSummary.earnedPoints > 0 && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-purple-500/90 text-white text-[10px] sm:text-[11px] font-extrabold leading-none">
                  <Coins className="w-2.5 h-2.5 text-yellow-300 shrink-0" />
                  +{num(cartSummary.earnedPoints)}
                </span>
              )}
            </span>
            <span className="text-xs sm:text-sm font-bold text-[#DCF8C6] flex items-center gap-1 whitespace-nowrap shrink-0">
              {tr('কার্ট দেখুন', 'View Cart')}
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* Bottom Navigation Bar (3 tabs: Market, Cart, Orders) */}
      <nav
        aria-label={tr('প্রধান মেনু', 'Main navigation')}
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 h-16 pb-safe"
      >
        {[
          { key: 'shop' as const, label: tr('বাজার', 'Market'), icon: ShoppingBasket, badge: 0 },
          { key: 'cart' as const, label: tr('কার্ট', 'Cart'), icon: ShoppingCart, badge: cartSummary.count },
          { key: 'orders' as const, label: tr('অর্ডার', 'Orders'), icon: ClipboardList, badge: pendingOrdersCount },
        ].map(({ key, label, icon: Icon, badge }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => switchMainTab(key)}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition-colors ${
                active ? 'text-[#075E54]' : 'text-[#54656F]'
              }`}
            >
              <span className="relative">
                <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                {badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {num(badge)}
                  </span>
                )}
              </span>
              <span className={`text-[11px] leading-tight text-center ${active ? 'font-bold' : 'font-medium'}`}>
                {label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Quantity Picker Sheet */}
      {pickerProduct && (
        <QtyPickerSheet
          product={pickerProduct.product}
          settings={settings}
          userId={uid}
          nowMs={nowMs}
          initialQty={pickerProduct.initialQty}
          onConfirm={(pickedQty) => {
            setItemInCart(pickerProduct.product, pickedQty);
            const display = productName(pickerProduct.product.id, pickerProduct.product.name);
            setPickerProduct(null);
            showToast(
              tr(
                `${display} (${qty(pickedQty, pickerProduct.product.unit)}) কার্টে যোগ হয়েছে।`,
                `${display} (${qty(pickedQty, pickerProduct.product.unit)}) added to cart.`
              ),
              'success'
            );
          }}
          onRemove={() => {
            const display = productName(pickerProduct.product.id, pickerProduct.product.name);
            setItemInCart(pickerProduct.product, 0);
            setPickerProduct(null);
            showToast(
              tr(`${display} কার্ট থেকে বাদ দেওয়া হয়েছে।`, `${display} removed from cart.`),
              'info'
            );
          }}
          onClose={handleGoBack}
        />
      )}

      {/* Welcome / New Offer Popup Modal */}
      {showPromoModal && hasPromoContent && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 overflow-y-auto overscroll-contain animate-fade-in"
          onClick={handleGoBack}
        >
          <div
            className="w-full max-w-sm bg-white rounded-3xl overflow-hidden shadow-2xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`relative ${promoTheme.cardClass}`}>
              <button
                type="button"
                aria-label={tr('বন্ধ করুন', 'Close')}
                onClick={handleGoBack}
                className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-black/35 hover:bg-black/50 text-white flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
              {promo.imageUrl && (
                <div className="h-44 w-full bg-black/20 overflow-hidden">
                  <img
                    src={promo.imageUrl}
                    alt={promo.title || tr('আজকের অফার', "Today's offer")}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-5 space-y-2">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${promoTheme.badgeClass}`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {promo.badge || tr('আজকের অফার', "Today's Offer")}
                </span>
                {promo.title && (
                  <h3 className="text-xl font-bold leading-snug">{promo.title}</h3>
                )}
                {promo.message && (
                  <p className="text-sm text-white/95 leading-relaxed whitespace-pre-line">
                    {promo.message}
                  </p>
                )}
              </div>
            </div>
            <div className="p-4 bg-white">
              <button
                type="button"
                onClick={() => {
                  setShowPromoModal(false);
                  setTab('shop');
                  setShowPriceTable(false);
                  if (promo.version > 0) markPromoSeen(promo.version);
                }}
                className="w-full min-h-[48px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold transition-colors"
              >
                {promo.ctaLabel?.trim() || tr('ঠিক আছে, বাজার দেখুন', 'Got it, browse market')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customer Notification Center Sheet */}
      {showNotifSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain"
          onClick={handleGoBack}
        >
          <div
            className="w-full sm:max-w-md max-h-[82vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h3 className="text-lg font-bold text-[#111B21] flex items-center gap-2">
                <Bell className="w-5 h-5 text-[#075E54]" />
                {tr('নোটিফিকেশন ও অফার', 'Notifications & Offers')}
              </h3>
              <button
                type="button"
                onClick={handleGoBack}
                aria-label={tr('বন্ধ করুন', 'Close')}
                className="w-9 h-9 rounded-xl bg-slate-100 text-[#111B21] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto overscroll-contain touch-pan-y space-y-4">
              {/* Quick Order Notification ON/OFF Toggle */}
              <div className="p-3.5 rounded-2xl bg-[#F6F8F7] border border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {orderNotifEnabled ? (
                    <Bell className="w-4 h-4 text-[#075E54] shrink-0" />
                  ) : (
                    <BellOff className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-[#111B21]">
                    {tr('অর্ডার কনফার্মেশন নোটিফিকেশন', 'Order Confirmation Alerts')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !orderNotifEnabled;
                    setOrderNotifEnabled(next);
                    setCustomerNotifEnabled(next);
                    if (next && notifPermission === 'default') void handleRequestNotifPermission();
                  }}
                  className={`min-h-[34px] px-3 rounded-xl text-xs font-extrabold whitespace-nowrap ${
                    orderNotifEnabled ? 'bg-[#075E54] text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {orderNotifEnabled ? tr('চালু', 'ON') : tr('বন্ধ', 'OFF')}
                </button>
              </div>

              {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={handleRequestNotifPermission}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#E8F5E9] hover:bg-[#DCF8C6] border border-[#128C7E]/30 text-[#075E54] text-sm font-bold flex items-center justify-center gap-2"
                >
                  <BellRing className="w-4 h-4" />
                  {tr('নতুন অফারের নোটিফিকেশন চালু করুন', 'Enable offer notifications')}
                </button>
              )}

              {/* Offers list */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold text-[#54656F]">{tr('দোকানের বিজ্ঞাপন ও অফার', 'Shop Ads & Offers')}</p>
                {promo.history && promo.history.length > 0 ? (
                  promo.history.map((item) => (
                    <div
                      key={`${item.version}-${item.publishedAt}`}
                      className="p-3.5 rounded-2xl bg-[#F6F8F7] border border-slate-200 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#075E54] flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          {item.badge}
                        </span>
                        <span className="text-[#54656F]">{time(item.publishedAt)}</span>
                      </div>
                      {item.title && <p className="text-sm font-bold text-[#111B21]">{item.title}</p>}
                      {item.message && <p className="text-xs text-[#54656F] leading-snug">{item.message}</p>}
                    </div>
                  ))
                ) : hasPromoContent ? (
                  <div className="p-3.5 rounded-2xl bg-[#F6F8F7] border border-slate-200 space-y-1">
                    <p className="text-xs font-bold text-[#075E54]">{promo.badge}</p>
                    <p className="text-sm font-bold text-[#111B21]">{promo.title}</p>
                    <p className="text-xs text-[#54656F]">{promo.message}</p>
                  </div>
                ) : (
                  <p className="text-sm text-[#54656F] bg-[#F6F8F7] rounded-2xl p-4 text-center">
                    {tr('এখন কোনো নতুন অফার নেই।', 'No new offers right now.')}
                  </p>
                )}
              </div>

              {/* Recent order updates */}
              {orders.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-[#54656F]">{tr('সাম্প্রতিক অর্ডার আপডেট', 'Recent Order Updates')}</p>
                  {orders.slice(0, 3).map((ord) => (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => {
                        setShowNotifSheet(false);
                        setTab('orders');
                      }}
                      className="w-full text-left p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-[#128C7E] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#111B21] tabular-nums">
                          {tr('অর্ডার', 'Order')} {ord.orderNumber}
                        </p>
                        <p className="text-xs text-[#075E54] font-semibold">
                          {tr('অবস্থা', 'Status')}: {statusLabel(ord.status)}
                        </p>
                      </div>
                      <span className="text-xs text-[#54656F] tabular-nums shrink-0">
                        {taka(ord.total)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Customer Review / Complaint Modal */}
      {feedbackModal && (
        <FeedbackModal
          initialType={feedbackModal.type}
          initialOrder={feedbackModal.order}
          orders={orders}
          onClose={handleGoBack}
          onSubmitted={(created) =>
            setFeedbackList((prev) => [created, ...prev.filter((x) => x.id !== created.id)])
          }
          onToast={showToast}
        />
      )}
      {/* Header Loyalty Points Wallet Modal */}
      {showPointsModal && (
        <LoyaltyPointsModal
          userId={uid}
          loyaltyPoints={profile?.loyaltyPoints ?? 0}
          settings={settings}
          showReferButton={canSeeReferral}
          onOpenRefer={() => {
            setShowPointsModal(false);
            openReferPage(tab);
          }}
          onClose={handleGoBack}
        />
      )}
      {policyModalKey && (
        <PoliciesModal
          policies={settings.policies}
          initialKey={policyModalKey}
          onClose={() => setPolicyModalKey(null)}
        />
      )}
      {/* Combo Details Modal */}
      {selectedCombo && (() => {
        const pricing = getComboPricing(selectedCombo, productMap, settings, discOpts);
        return (
          <div
            className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain"
            onClick={() => setSelectedCombo(null)}
          >
            <div
              className="w-full sm:max-w-md max-h-[85vh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[#111B21] flex items-center gap-2">
                    <Package className="w-5 h-5 text-[#075E54] shrink-0" />
                    {tr(selectedCombo.nameBn, selectedCombo.nameEn)}
                  </h3>
                  <p className="text-xs text-[#54656F] line-clamp-1">
                    {tr(selectedCombo.subtitleBn, selectedCombo.subtitleEn)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCombo(null)}
                  className="w-9 h-9 rounded-xl bg-slate-100 text-[#111B21] flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-3">
                {pricing.resolvedItems.length === 0 ? (
                  <p className="text-sm text-[#54656F] text-center py-6 bg-[#F6F8F7] rounded-2xl">
                    {tr(
                      'এই কম্বো প্যাকেজে এখনও কোনো পণ্য সাজানো হয়নি। শীঘ্রই আসছে!',
                      'Products for this combo package will be added soon!'
                    )}
                  </p>
                ) : (
                  <>
                    <p className="text-xs font-bold text-[#54656F]">
                      {tr('কম্বোতে যা যা থাকছে:', 'Included in this combo:')}
                    </p>
                    <div className="space-y-2">
                      {pricing.resolvedItems.map((it) => (
                        <div
                          key={it.product.id}
                          className="p-3 rounded-2xl bg-[#F6F8F7] border border-slate-200 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <VegVisual
                              imageUrl={it.product.imageUrl}
                              iconKey={it.product.iconKey}
                              name={productName(it.product.id, it.product.name)}
                              className="w-10 h-10 rounded-xl shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#111B21] truncate">
                                {productName(it.product.id, it.product.name)}
                              </p>
                              <p className="text-[11px] text-[#54656F] tabular-nums">
                                {qty(it.qty, it.product.unit)}
                              </p>
                            </div>
                          </div>
                          <span className="text-sm font-bold text-[#075E54] tabular-nums shrink-0">
                            {taka(it.lineEffective)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="p-4 rounded-2xl bg-[#E8F5E9] border border-[#128C7E]/25 flex items-center justify-between gap-3 tabular-nums">
                      <div>
                        <p className="text-xs text-[#075E54] font-semibold">
                          {tr('মোট কম্বো দাম', 'Combo Total')}
                        </p>
                        {pricing.hasDiscount && (
                          <p className="text-xs text-rose-700 font-bold">
                            {tr(
                              `সাশ্রয় ${taka(pricing.savings)}`,
                              `You save ${taka(pricing.savings)}`
                            )}
                          </p>
                        )}
                      </div>
                      <div className="text-right">
                        {pricing.hasDiscount && (
                          <p className="text-xs text-slate-500 line-through">
                            {taka(pricing.regularTotal)}
                          </p>
                        )}
                        <p className="text-xl font-extrabold text-[#075E54]">
                          {taka(pricing.finalTotal)}
                        </p>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="p-4 border-t border-slate-100 bg-white shrink-0">
                <button
                  type="button"
                  disabled={pricing.resolvedItems.length === 0}
                  onClick={() => handleAddComboToCart(selectedCombo)}
                  className="w-full min-h-[50px] rounded-2xl bg-[#075E54] hover:bg-[#064e46] text-white font-bold flex items-center justify-center gap-2 disabled:opacity-45"
                >
                  <ShoppingCart className="w-5 h-5" />
                  {tr('কম্বো কার্টে যোগ করুন', 'Add Combo to Cart')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Call Options Dialog (Phone vs WhatsApp) */}
      {callTarget && <CallOptionsModal target={callTarget} onClose={handleGoBack} />}
    </div>
  );
};
