/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Navbar, AppTab, DashboardSection } from './components/Navbar';
import { StorefrontView } from './components/StorefrontView';
import { Footer } from './components/Footer';
import type { WishlistToggleInput } from './components/GalleryView';
import type { CreateCommissionPayload } from './components/CustomAtelier';

const GalleryView = lazy(() =>
  import('./components/GalleryView').then((m) => ({ default: m.GalleryView }))
);
const StoryView = lazy(() =>
  import('./components/StoryView').then((m) => ({ default: m.StoryView }))
);
const CustomAtelier = lazy(() =>
  import('./components/CustomAtelier').then((m) => ({ default: m.CustomAtelier }))
);
const ProvenanceView = lazy(() =>
  import('./components/ProvenanceView').then((m) => ({ default: m.ProvenanceView }))
);
const GiftCardsView = lazy(() =>
  import('./components/GiftCardsView').then((m) => ({ default: m.GiftCardsView }))
);
const OrderLookupView = lazy(() =>
  import('./components/OrderLookupView').then((m) => ({ default: m.OrderLookupView }))
);
const PoliciesView = lazy(() =>
  import('./components/PoliciesView').then((m) => ({ default: m.PoliciesView }))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer }))
);
const CheckoutModal = lazy(() =>
  import('./components/CheckoutModal').then((m) => ({ default: m.CheckoutModal }))
);

import { DEFAULT_CUSTOM_PRICING, DEFAULT_SITE_SETTINGS } from './utils/defaults';
import {
  CartItem,
  Courier,
  CourierRate,
  CustomCommission,
  CustomInspirationTemplate,
  CustomPricingConfig,
  DiscountRule,
  GalleryItem,
  GiftCard,
  GiftCardValidationResult,
  Order,
  PageSeoMetadata,
  PaymentMethod,
  PolicySectionKey,
  Product,
  SiteSettings,
  UserProfile,
  WishlistItem,
} from './types';
import { priceCart } from './utils/pricing';
import { apiFetch, setSessionToken } from './utils/api';
import { applySiteSeoToHead } from './utils/seo';
import { useOrderCompleteEmailHook } from './utils/orderComplete';

interface BootstrapResponse {
  user: UserProfile | null;
  settings: SiteSettings;
  products: Product[];
  galleryItems: GalleryItem[];
  couriers: Courier[];
  rates: CourierRate[];
  discounts: DiscountRule[];
  customPricing: CustomPricingConfig;
  orders: Order[];
  commissions: CustomCommission[];
  wishlist: WishlistItem[];
  giftCards?: GiftCard[];
  pageSeoMetadata?: PageSeoMetadata[];
}

const PUBLIC_TABS: AppTab[] = [
  'store',
  'gallery',
  'story',
  'custom',
  'provenance',
  'gift-cards',
  'orders',
  'policies',
];

const POLICY_SECTIONS: PolicySectionKey[] = [
  'terms',
  'privacy',
  'shipping',
  'custom',
  'authenticity',
];

interface BrowserModelContextTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (input: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface NavigatorWithModelContext extends Navigator {
  modelContext?: {
    registerTool?: (tool: BrowserModelContextTool) => void;
    unregisterTool?: (name: string) => void;
  };
}

function getInitialUrlParams(): {
  tab: AppTab;
  productId: string | null;
  pieceId: string | null;
  certCode: string | null;
  policySection: PolicySectionKey;
  searchQuery: string;
  variety: string;
  motif: string;
  addProductId: string | null;
  addQty: number;
  itemsParam: string | null;
  agentCartId: string | null;
  promoCode: string | null;
  serviceId: string | null;
  openCart: boolean;
  openCheckout: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      tab: 'store',
      productId: null,
      pieceId: null,
      certCode: null,
      policySection: 'terms',
      searchQuery: '',
      variety: 'All',
      motif: 'All',
      addProductId: null,
      addQty: 1,
      itemsParam: null,
      agentCartId: null,
      promoCode: null,
      serviceId: null,
      openCart: false,
      openCheckout: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawTab = params.get('tab') as AppTab | null;
  const productId = params.get('product');
  const pieceId = params.get('piece');
  const rawCert = params.get('cert') || params.get('code');
  const certCode = rawCert ? rawCert.trim().toUpperCase() : null;
  const rawDoc = params.get('doc') as PolicySectionKey | null;
  let tab: AppTab = rawTab && PUBLIC_TABS.includes(rawTab) ? rawTab : 'store';
  if (!rawTab && pieceId) tab = 'gallery';
  if (!rawTab && certCode) tab = 'provenance';
  const policySection: PolicySectionKey =
    rawDoc && POLICY_SECTIONS.includes(rawDoc) ? rawDoc : 'terms';

  const searchQuery = params.get('q')?.trim() || '';
  const variety = params.get('variety')?.trim() || 'All';
  const motif = params.get('motif')?.trim() || 'All';
  const addProductId = params.get('add')?.trim() || null;
  const parsedQty = Number(params.get('qty') || '1');
  const addQty = Number.isFinite(parsedQty) && parsedQty >= 1 ? Math.floor(parsedQty) : 1;
  const itemsParam = params.get('items')?.trim() || null;
  const agentCartId = params.get('agentCart')?.trim() || null;
  const promoCode = params.get('promo')?.trim().toUpperCase() || null;
  const serviceId = params.get('service')?.trim() || null;
  const cartFlag = params.get('cart');
  const checkoutFlag = params.get('checkout');
  const openCart = cartFlag === '1' || cartFlag === 'true';
  const openCheckout = checkoutFlag === '1' || checkoutFlag === 'true';

  if (!rawTab && (addProductId || itemsParam || agentCartId || searchQuery || openCart || openCheckout)) {
    tab = 'store';
  }

  return {
    tab,
    productId,
    pieceId,
    certCode,
    policySection,
    searchQuery,
    variety,
    motif,
    addProductId,
    addQty,
    itemsParam,
    agentCartId,
    promoCode,
    serviceId,
    openCart,
    openCheckout,
  };
}

export default function App() {
  const [initialUrl] = useState(() => getInitialUrlParams());
  const [currentTab, setCurrentTab] = useState<AppTab>(initialUrl.tab);
  const [policySection, setPolicySection] = useState<PolicySectionKey>(initialUrl.policySection);
  const [initialProductId, setInitialProductId] = useState<string | null>(initialUrl.productId);
  const [initialSearchQuery] = useState<string>(initialUrl.searchQuery);
  const [initialVariety] = useState<string>(initialUrl.variety);
  const [initialMotif] = useState<string>(initialUrl.motif);
  const [activeStoreProduct, setActiveStoreProduct] = useState<Product | null>(null);
  const [initialPieceId, setInitialPieceId] = useState<string | null>(initialUrl.pieceId);
  const [initialProvenanceCode, setInitialProvenanceCode] = useState<string | null>(
    initialUrl.certCode
  );
  const [dashboardSection, setDashboardSection] = useState<DashboardSection>('client-orders');
  const agentHydratedRef = useRef<boolean>(false);

  // Bootstrap status
  const [bootstrapStatus, setBootstrapStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  // Auth & User State
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'signup'>('login');
  const [authPromptNote, setAuthPromptNote] = useState<string | null>(null);
  const [pendingWishlistItem, setPendingWishlistItem] = useState<WishlistToggleInput | null>(null);
  const [openWishlistAfterAuth, setOpenWishlistAfterAuth] = useState<boolean>(false);
  const [wishlistToast, setWishlistToast] = useState<string | null>(null);

  // Core Atelier Data State (hydrated exclusively from SQLite via /api/bootstrap)
  const [products, setProducts] = useState<Product[]>([]);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [inspirationTemplate, setInspirationTemplate] = useState<CustomInspirationTemplate | null>(null);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [rates, setRates] = useState<CourierRate[]>([]);
  const [discounts, setDiscounts] = useState<DiscountRule[]>([]);
  const [customPricing, setCustomPricing] = useState<CustomPricingConfig>(DEFAULT_CUSTOM_PRICING);
  const [orders, setOrders] = useState<Order[]>([]);
  const [commissions, setCommissions] = useState<CustomCommission[]>([]);
  const [giftCards, setGiftCards] = useState<GiftCard[]>([]);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const settingsRef = useRef<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const latestSettingsReqIdRef = useRef<number>(0);
  const expectedPersistedSeoTitleRef = useRef<{ requestId: number; seoTitle: string } | null>(null);
  const [pageSeoMetadata, setPageSeoMetadata] = useState<PageSeoMetadata[]>([]);
  const pageSeoMetadataRef = useRef<PageSeoMetadata[]>([]);
  const expectedRootPageSeoRef = useRef<{ seoTitle: string; metaDescription: string } | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
    const expected = expectedPersistedSeoTitleRef.current;
    if (expected && expected.requestId === latestSettingsReqIdRef.current) {
      const committedMatches = settings.seoTitle === expected.seoTitle;
      console.info('[Settings] Client SiteSettings state committed after /api/settings', {
        requestId: expected.requestId,
        expectedSeoTitle: expected.seoTitle,
        actualClientSeoTitle: settings.seoTitle,
        matchesExpected: committedMatches,
      });
      if (!committedMatches) {
        console.error('[Settings] Client SiteSettings state failed to reflect new SEO title!', {
          expectedSeoTitle: expected.seoTitle,
          actualClientSeoTitle: settings.seoTitle,
        });
      }
      expectedPersistedSeoTitleRef.current = null;
    }
  }, [settings]);

  useEffect(() => {
    pageSeoMetadataRef.current = pageSeoMetadata;
    const expectedRoot = expectedRootPageSeoRef.current;
    if (expectedRoot) {
      const committedRoot = pageSeoMetadata.find((entry) => entry.pageKey === '/');
      const matchesRoot =
        Boolean(committedRoot) && committedRoot?.seoTitle === expectedRoot.seoTitle;
      console.info('[PageSEO] Local pageSeoMetadata state committed:', {
        totalEntries: pageSeoMetadata.length,
        hasRootEntry: Boolean(committedRoot),
        expectedRootSeoTitle: expectedRoot.seoTitle,
        committedRootSeoTitle: committedRoot?.seoTitle ?? null,
        matchesExpected: matchesRoot,
      });
      if (!matchesRoot) {
        console.error('[PageSEO] Local pageSeoMetadata state did not reflect expected pageKey "/" entry!', {
          expectedRoot,
          committedRoot: committedRoot ?? null,
        });
      }
      expectedRootPageSeoRef.current = null;
    }
  }, [pageSeoMetadata]);

  // Cart & Commerce State
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
  const [selectedServiceId, setSelectedServiceId] = useState<string>('nzpost-sig');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<PaymentMethod>('STRIPE');
  const [discountCode, setDiscountCode] = useState<string>('');
  const [appliedGiftCard, setAppliedGiftCard] = useState<{
    code: string;
    remainingBalanceCents: number;
  } | null>(null);
  const [giftCardError, setGiftCardError] = useState<string | null>(null);
  const [validatingGiftCard, setValidatingGiftCard] = useState<boolean>(false);
  const {
    confirmationEmailLog,
    sendingConfirmationEmail,
    runOrderCompleteHook,
    resetConfirmationEmailLog,
  } = useOrderCompleteEmailHook();

  const showWishlistNotice = useCallback((message: string) => {
    setWishlistToast(message);
    setTimeout(() => {
      setWishlistToast((current) => (current === message ? null : current));
    }, 3200);
  }, []);

  const loadBootstrap = useCallback(async (syncDashboardSection = true) => {
    try {
      setBootstrapError(null);
      const data = await apiFetch<BootstrapResponse>('/api/bootstrap');
      const hydratedSettings: SiteSettings = {
        ...DEFAULT_SITE_SETTINGS,
        ...data.settings,
      };
      latestSettingsReqIdRef.current += 1;
      settingsRef.current = hydratedSettings;
      setSettings(hydratedSettings);
      setProducts(data.products);
      setGalleryItems(data.galleryItems || []);
      setCouriers(data.couriers);
      setRates(data.rates);
      setDiscounts(data.discounts);
      setCustomPricing(data.customPricing);
      const initialPageSeo = Array.isArray(data.pageSeoMetadata) ? data.pageSeoMetadata : [];
      pageSeoMetadataRef.current = initialPageSeo;
      setPageSeoMetadata(initialPageSeo);
      setCurrentUser(data.user);

      const activeServices = data.couriers
        .filter((c) => c.isActive)
        .flatMap((c) => c.services.filter((s) => s.isActive));
      if (activeServices.length > 0) {
        setSelectedServiceId((prev) =>
          activeServices.some((s) => s.id === prev) ? prev : activeServices[0].id
        );
      }

      if (data.user) {
        setOrders(data.orders);
        setCommissions(data.commissions);
        setWishlist(data.wishlist || []);
        setGiftCards(data.giftCards || []);
        if (syncDashboardSection) {
          setDashboardSection(
            data.user.role === 'ADMIN' ? 'admin-kpis' : 'client-orders'
          );
        }
      } else {
        setOrders([]);
        setCommissions([]);
        setWishlist([]);
        setGiftCards([]);
      }
      setBootstrapStatus('ready');
    } catch (err) {
      setBootstrapError(
        err instanceof Error ? err.message : 'Unable to connect to the atelier database.'
      );
      setBootstrapStatus('error');
    }
  }, []);

  // Load initial state & authenticated user from Express + SQLite
  useEffect(() => {
    void loadBootstrap(true);
  }, [loadBootstrap]);

  // Dynamic Favicon, Document Title, SEO Meta Tags & Rich Schema.org Product/Action JSON-LD
  useEffect(() => {
    applySiteSeoToHead(
      settings,
      pageSeoMetadata,
      products,
      activeStoreProduct?.id || initialProductId
    );
  }, [settings, pageSeoMetadata, products, activeStoreProduct, initialProductId, currentTab]);

  // Hydrate AI Search / Agent Deep-Link Cart & Checkout Params once SQLite bootstrap finishes
  useEffect(() => {
    if (bootstrapStatus !== 'ready' || agentHydratedRef.current) return;
    const {
      agentCartId,
      addProductId,
      addQty,
      itemsParam,
      promoCode,
      serviceId,
      openCart,
      openCheckout,
    } = initialUrl;

    const hasAgentCommerceAction = Boolean(
      agentCartId || addProductId || itemsParam || openCart || openCheckout
    );
    if (!hasAgentCommerceAction) return;
    agentHydratedRef.current = true;

    const cleanUrlQueryParams = () => {
      if (typeof window === 'undefined') return;
      const nextParams = new URLSearchParams(window.location.search);
      ['add', 'qty', 'items', 'agentCart', 'cart', 'checkout'].forEach((k) =>
        nextParams.delete(k)
      );
      const nextSearch = nextParams.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    };

    if (agentCartId) {
      void (async () => {
        try {
          const data = await apiFetch<{
            agentCart: {
              discountCode: string;
              selectedServiceId: string;
              paymentMethod: PaymentMethod;
            };
            cartItems: { product: Product; quantity: number }[];
            unavailableItems: { productId: string; reason: string }[];
          }>(`/api/agent/cart/${encodeURIComponent(agentCartId)}`);

          if (data.cartItems && data.cartItems.length > 0) {
            const expiry = Date.now() + 15 * 60 * 1000;
            setCartItems(
              data.cartItems.map((ci) => ({
                product: ci.product,
                quantity: ci.quantity,
                reservationExpiresAt: expiry,
              }))
            );
            if (data.agentCart.discountCode) {
              setDiscountCode(data.agentCart.discountCode);
            }
            if (data.agentCart.selectedServiceId) {
              setSelectedServiceId(data.agentCart.selectedServiceId);
            }
            if (data.agentCart.paymentMethod) {
              setSelectedPaymentMethod(data.agentCart.paymentMethod);
            }
            if (openCheckout) {
              setIsCartOpen(false);
              setIsCheckoutOpen(true);
            } else {
              setIsCartOpen(true);
            }
            showWishlistNotice(
              `Loaded curated selection (${data.cartItems.length} piece${data.cartItems.length === 1 ? '' : 's'}) ready for checkout.`
            );
          } else if (data.unavailableItems?.[0]) {
            showWishlistNotice(data.unavailableItems[0].reason);
          }
        } catch (err) {
          showWishlistNotice(
            err instanceof Error ? err.message : 'Unable to load the requested agent cart session.'
          );
        } finally {
          cleanUrlQueryParams();
        }
      })();
      return;
    }

    const requestedPairs: { productId: string; quantity: number }[] = [];
    if (addProductId) {
      requestedPairs.push({ productId: addProductId, quantity: addQty });
    }
    if (itemsParam) {
      for (const token of itemsParam.split(',')) {
        const [rawId, rawCount] = token.split(':');
        const pid = rawId?.trim();
        if (!pid) continue;
        const q = Number(rawCount || '1');
        requestedPairs.push({
          productId: pid,
          quantity: Number.isFinite(q) && q >= 1 ? Math.floor(q) : 1,
        });
      }
    }

    if (requestedPairs.length > 0 && products.length > 0) {
      const nextItems: CartItem[] = [];
      const expiry = Date.now() + 15 * 60 * 1000;

      for (const reqLine of requestedPairs) {
        const match = products.find(
          (p) =>
            p.published &&
            (p.id === reqLine.productId ||
              p.sku.toLowerCase() === reqLine.productId.toLowerCase() ||
              p.slug.toLowerCase() === reqLine.productId.toLowerCase())
        );
        if (!match) continue;
        if (!match.isMadeToOrder && match.quantity <= 0) continue;

        const existing = nextItems.find((i) => i.product.id === match.id);
        if (existing) {
          if (match.isUniquePiece) continue;
          const combined = existing.quantity + reqLine.quantity;
          existing.quantity = match.isMadeToOrder
            ? combined
            : Math.min(combined, match.quantity);
        } else {
          const initialQty = match.isUniquePiece
            ? 1
            : match.isMadeToOrder
            ? reqLine.quantity
            : Math.min(reqLine.quantity, match.quantity);
          nextItems.push({
            product: match,
            quantity: initialQty,
            reservationExpiresAt: expiry,
          });
        }
      }

      if (nextItems.length > 0) {
        setCartItems(nextItems);
        if (promoCode) setDiscountCode(promoCode);
        if (serviceId) setSelectedServiceId(serviceId);
        if (openCheckout) {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        } else {
          setIsCartOpen(true);
        }
        showWishlistNotice(
          `Added ${nextItems.length} piece${nextItems.length === 1 ? '' : 's'} to your cart.`
        );
      } else {
        showWishlistNotice('The requested piece is currently unavailable or sold out.');
      }
    } else if (openCheckout) {
      setIsCheckoutOpen(true);
    } else if (openCart) {
      setIsCartOpen(true);
    }

    cleanUrlQueryParams();
  }, [bootstrapStatus, products, initialUrl, showWishlistNotice]);

  // Keep selected payment method valid if admin disables one mode
  useEffect(() => {
    const stripeOn = settings.stripeEnabled ?? true;
    const paypalOn = settings.paypalEnabled ?? true;
    const cashOn = settings.cashOnPickupEnabled ?? true;
    const isCurrentValid =
      (selectedPaymentMethod === 'STRIPE' && stripeOn) ||
      (selectedPaymentMethod === 'PAYPAL' && paypalOn) ||
      (selectedPaymentMethod === 'CASH_ON_PICKUP' && cashOn);
    if (!isCurrentValid) {
      if (stripeOn) setSelectedPaymentMethod('STRIPE');
      else if (paypalOn) setSelectedPaymentMethod('PAYPAL');
      else if (cashOn) setSelectedPaymentMethod('CASH_ON_PICKUP');
    }
  }, [
    settings.stripeEnabled,
    settings.paypalEnabled,
    settings.cashOnPickupEnabled,
    selectedPaymentMethod,
  ]);

  // Auth Handlers
  const handleAuthSuccess = async (payload: {
    user: UserProfile;
    token: string;
    orders: Order[];
    commissions: CustomCommission[];
    wishlist?: WishlistItem[];
    giftCards?: GiftCard[];
  }) => {
    setCurrentUser(payload.user);
    setOrders(payload.orders);
    setCommissions(payload.commissions);
    let nextWishlist = payload.wishlist || [];
    setWishlist(nextWishlist);
    if (payload.giftCards) {
      setGiftCards(payload.giftCards);
    }

    const queuedWishlist = pendingWishlistItem;
    const goToWishlist = openWishlistAfterAuth;

    setPendingWishlistItem(null);
    setOpenWishlistAfterAuth(false);
    setAuthPromptNote(null);
    setAuthInitialMode('login');

    if (queuedWishlist) {
      try {
        const res = await apiFetch<{ wishlist: WishlistItem[]; added?: boolean }>('/api/wishlist', {
          method: 'POST',
          body: JSON.stringify(queuedWishlist),
        });
        nextWishlist = res.wishlist;
        setWishlist(res.wishlist);
        showWishlistNotice(`Saved "${queuedWishlist.title}" to your wishlist.`);
      } catch {
        // Ignore if saving pending wishlist failed
      }
    }

    if (goToWishlist) {
      setDashboardSection('client-wishlist');
      setCurrentTab('dashboard');
    } else if (!queuedWishlist) {
      setDashboardSection(payload.user.role === 'ADMIN' ? 'admin-kpis' : 'client-orders');
      setCurrentTab('dashboard');
    }

    void loadBootstrap(false);
  };

  const handleCloseAuth = () => {
    setIsAuthOpen(false);
    setPendingWishlistItem(null);
    setOpenWishlistAfterAuth(false);
    setAuthPromptNote(null);
    setAuthInitialMode('login');
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    setSessionToken(null);
    setCurrentUser(null);
    setOrders([]);
    setCommissions([]);
    setWishlist([]);
    setGiftCards([]);
    setPendingWishlistItem(null);
    setOpenWishlistAfterAuth(false);
    if (currentTab === 'dashboard') {
      setCurrentTab('store');
    }
    void loadBootstrap(false);
  };

  const handleOpenDashboard = (section?: DashboardSection) => {
    if (!currentUser) {
      setIsAuthOpen(true);
      return;
    }
    if (section) {
      setDashboardSection(section);
    } else {
      setDashboardSection(currentUser.role === 'ADMIN' ? 'admin-kpis' : 'client-orders');
    }
    setCurrentTab('dashboard');
  };

  const handleNavigate = (tab: AppTab, nextPolicySection?: PolicySectionKey) => {
    if (tab === 'dashboard') {
      if (!currentUser) {
        setIsAuthOpen(true);
        return;
      }
      setCurrentTab('dashboard');
      return;
    }
    if (tab === 'orders') {
      if (currentUser) {
        setDashboardSection('client-tracking');
        setCurrentTab('dashboard');
      } else {
        setCurrentTab('orders');
      }
      return;
    }
    if (tab === 'policies') {
      if (nextPolicySection) {
        setPolicySection(nextPolicySection);
      }
      setCurrentTab('policies');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setCurrentTab(tab);
  };

  const handleUpdateProfile = async (firstName: string, lastName: string) => {
    const res = await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ firstName, lastName }),
    });
    setCurrentUser(res.user);
  };

  // Cart Handlers
  const handleAddToCart = (product: Product) => {
    if (!product.isMadeToOrder && product.quantity <= 0) {
      return;
    }
    setCartItems((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (product.isUniquePiece) {
          return prev;
        }
        if (!product.isMadeToOrder && existing.quantity >= product.quantity) {
          return prev;
        }
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [
        ...prev,
        {
          product,
          quantity: 1,
          reservationExpiresAt: Date.now() + 15 * 60 * 1000,
        },
      ];
    });
  };

  const handleRemoveCartItem = (productId: string) => {
    setCartItems((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleUpdateCartQuantity = (productId: string, quantity: number) => {
    const safeRequested = Math.max(1, Math.floor(quantity));
    setCartItems((prev) =>
      prev.map((item) => {
        if (item.product.id !== productId) return item;
        const maxQty = item.product.isMadeToOrder
          ? safeRequested
          : Math.max(1, item.product.quantity);
        return {
          ...item,
          quantity: Math.min(safeRequested, maxQty),
        };
      })
    );
  };

  // WebMCP / Browser AI Agent Tool Registration (when supported by the host browser)
  const webMcpStateRef = useRef({
    products,
    cartItems,
    handleAddToCart,
  });
  webMcpStateRef.current = {
    products,
    cartItems,
    handleAddToCart,
  };

  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const navWithContext = navigator as NavigatorWithModelContext;
    const modelContext = navWithContext.modelContext;
    if (!modelContext?.registerTool) return;

    const toolNames = ['search_taonga', 'add_to_cart', 'open_checkout'];
    try {
      modelContext.registerTool({
        name: 'search_taonga',
        description:
          'Search in-stock New Zealand Pounamu (greenstone) pieces by keyword, material variety, design motif, or maximum NZD price.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Keyword such as Toki, Koru, Kawakawa, or river name' },
            material: { type: 'string', description: 'Stone variety such as Kawakawa, Kahurangi, Inanga, or Tangiwai' },
            maxPriceNzd: { type: 'number', description: 'Optional maximum price in NZD' },
          },
        },
        execute: (input) => {
          const q = typeof input.query === 'string' ? input.query.trim().toLowerCase() : '';
          const mat = typeof input.material === 'string' ? input.material.trim().toLowerCase() : '';
          const maxPriceCents =
            typeof input.maxPriceNzd === 'number' && Number.isFinite(input.maxPriceNzd)
              ? Math.round(input.maxPriceNzd * 100)
              : undefined;

          const matches = webMcpStateRef.current.products
            .filter((p) => {
              if (!p.published || (!p.isMadeToOrder && p.quantity <= 0)) return false;
              if (mat && !p.material.toLowerCase().includes(mat)) return false;
              if (typeof maxPriceCents === 'number' && p.priceCents > maxPriceCents) return false;
              if (q) {
                const hay = `${p.title} ${p.material} ${p.designType} ${p.originRiver} ${p.description}`.toLowerCase();
                if (!hay.includes(q)) return false;
              }
              return true;
            })
            .map((p) => ({
              id: p.id,
              sku: p.sku,
              title: p.title,
              material: p.material,
              designType: p.designType,
              priceNzd: Number((p.priceCents / 100).toFixed(2)),
              isUniquePiece: p.isUniquePiece,
              availableQuantity: p.isMadeToOrder ? null : p.quantity,
              authenticityCode: p.authenticityCode,
            }));
          return { count: matches.length, products: matches };
        },
      });

      modelContext.registerTool({
        name: 'add_to_cart',
        description: 'Add a Pounamu product to the customer cart by productId and optionally open the cart drawer.',
        inputSchema: {
          type: 'object',
          required: ['productId'],
          properties: {
            productId: { type: 'string' },
            quantity: { type: 'integer', minimum: 1, default: 1 },
            openCart: { type: 'boolean', default: true },
          },
        },
        execute: (input) => {
          const pid = typeof input.productId === 'string' ? input.productId.trim() : '';
          const qty =
            typeof input.quantity === 'number' && Number.isFinite(input.quantity) && input.quantity >= 1
              ? Math.floor(input.quantity)
              : 1;
          const product = webMcpStateRef.current.products.find(
            (p) => p.id === pid && p.published
          );
          if (!product) {
            return { ok: false, error: `Product "${pid}" not found.` };
          }
          if (!product.isMadeToOrder && product.quantity <= 0) {
            return { ok: false, error: `"${product.title}" is sold out.` };
          }
          const addCount = product.isUniquePiece ? 1 : qty;
          for (let i = 0; i < addCount; i++) {
            webMcpStateRef.current.handleAddToCart(product);
          }
          if (input.openCart !== false) {
            setIsCartOpen(true);
          }
          return { ok: true, addedProductId: product.id, title: product.title };
        },
      });

      modelContext.registerTool({
        name: 'open_checkout',
        description: 'Open the secure Stripe, PayPal, or Studio Pickup checkout modal so the user can review shipping and pay.',
        inputSchema: {
          type: 'object',
          properties: {
            productId: {
              type: 'string',
              description: 'Optional productId to add immediately before opening checkout',
            },
          },
        },
        execute: (input) => {
          const pid = typeof input.productId === 'string' ? input.productId.trim() : '';
          if (pid) {
            const product = webMcpStateRef.current.products.find(
              (p) => p.id === pid && p.published && (p.isMadeToOrder || p.quantity > 0)
            );
            if (!product) {
              return { ok: false, error: `Product "${pid}" is unavailable.` };
            }
            webMcpStateRef.current.handleAddToCart(product);
          } else if (webMcpStateRef.current.cartItems.length === 0) {
            return { ok: false, error: 'Cart is empty. Add a product first or pass productId.' };
          }
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
          return { ok: true, status: 'checkout_modal_opened' };
        },
      });
    } catch {
      // Ignore if host browser restricts modelContext registration
    }

    return () => {
      if (modelContext?.unregisterTool) {
        toolNames.forEach((name) => {
          try {
            modelContext.unregisterTool?.(name);
          } catch {
            // Ignore cleanup errors
          }
        });
      }
    };
  }, []);

  // Authoritative Pricing calculation from SQLite couriers, rates & discounts
  const allServices = couriers
    .filter((c) => c.isActive)
    .flatMap((c) => c.services.filter((s) => s.isActive));

  const priceSummary = priceCart({
    items: cartItems,
    selectedServiceId,
    services: allServices,
    rates,
    discountCode,
    discounts,
    giftCardCode: appliedGiftCard?.code,
    giftCardBalanceCents: appliedGiftCard?.remainingBalanceCents ?? 0,
    paymentMethod: selectedPaymentMethod,
  });

  const handleApplyGiftCard = async (rawCode: string) => {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) {
      setAppliedGiftCard(null);
      setGiftCardError(null);
      return;
    }
    setValidatingGiftCard(true);
    setGiftCardError(null);
    try {
      const res = await apiFetch<GiftCardValidationResult>(
        `/api/gift-cards/validate?code=${encodeURIComponent(cleanCode)}`
      );
      if (res.valid && (res.remainingBalanceCents ?? 0) > 0) {
        setAppliedGiftCard({
          code: res.code,
          remainingBalanceCents: res.remainingBalanceCents ?? 0,
        });
        setGiftCardError(null);
      } else {
        setAppliedGiftCard(null);
        setGiftCardError(res.error || 'Gift card is not valid or has $0 balance.');
      }
    } catch (err) {
      setAppliedGiftCard(null);
      setGiftCardError(err instanceof Error ? err.message : 'Unable to validate gift card.');
    } finally {
      setValidatingGiftCard(false);
    }
  };

  const handleClearGiftCard = () => {
    setAppliedGiftCard(null);
    setGiftCardError(null);
  };

  const selectedService = allServices.find((s) => s.id === selectedServiceId) || allServices[0];
  const selectedCourier = couriers.find((c) => c.id === selectedService?.courierId);

  // Admin Courier & Rate Updaters (persisted to SQLite)
  const handleUpdateCourier = async (updatedCourier: Courier) => {
    const res = await apiFetch<{ couriers: Courier[] }>(`/api/couriers/${updatedCourier.id}`, {
      method: 'PUT',
      body: JSON.stringify(updatedCourier),
    });
    setCouriers(res.couriers);
    const activeServices = res.couriers
      .filter((c) => c.isActive)
      .flatMap((c) => c.services.filter((s) => s.isActive));
    if (activeServices.length > 0 && !activeServices.some((s) => s.id === selectedServiceId)) {
      setSelectedServiceId(activeServices[0].id);
    }
  };

  const handleUpdateRate = (rateId: string, newPriceCents: number) => {
    setRates((prev) =>
      prev.map((r) => (r.id === rateId ? { ...r, priceCents: newPriceCents } : r))
    );
    void apiFetch<{ rates: CourierRate[] }>(`/api/rates/${rateId}`, {
      method: 'PATCH',
      body: JSON.stringify({ priceCents: newPriceCents }),
    }).then((res) => setRates(res.rates));
  };

  const handleBulkRaiseRates = (percent: number) => {
    setRates((prev) =>
      prev.map((r) => ({
        ...r,
        priceCents: Math.round(r.priceCents * (1 + percent / 100)),
      }))
    );
    void apiFetch<{ rates: CourierRate[] }>('/api/rates/bulk-raise', {
      method: 'POST',
      body: JSON.stringify({ percent }),
    }).then((res) => setRates(res.rates));
  };

  // Admin Discount CRUD
  const handleSaveDiscount = async (rule: DiscountRule) => {
    const res = await apiFetch<{ discounts: DiscountRule[] }>('/api/discounts', {
      method: 'POST',
      body: JSON.stringify(rule),
    });
    setDiscounts(res.discounts);
  };

  const handleDeleteDiscount = async (code: string) => {
    const res = await apiFetch<{ discounts: DiscountRule[] }>(
      `/api/discounts/${encodeURIComponent(code)}`,
      { method: 'DELETE' }
    );
    setDiscounts(res.discounts);
  };

  // Admin Gift Card CRUD
  const handleCreateAdminGiftCard = async (payload: {
    amountCents: number;
    recipientName: string;
    recipientEmail: string;
    purchaserName?: string;
    purchaserEmail?: string;
    message?: string;
    code?: string;
    sendEmail?: boolean;
  }): Promise<GiftCard> => {
    const res = await apiFetch<{ giftCard: GiftCard; giftCards?: GiftCard[] }>(
      '/api/admin/gift-cards',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if (res.giftCards) {
      setGiftCards(res.giftCards);
    } else {
      setGiftCards((prev) => [res.giftCard, ...prev]);
    }
    return res.giftCard;
  };

  const handleUpdateAdminGiftCard = async (
    id: string,
    patch: {
      purchaseStatus?: GiftCard['purchaseStatus'];
      isActive?: boolean;
      remainingBalanceCents?: number;
      recipientName?: string;
      recipientEmail?: string;
      activateAndEmail?: boolean;
    }
  ): Promise<GiftCard> => {
    const res = await apiFetch<{ giftCard: GiftCard; giftCards?: GiftCard[] }>(
      `/api/admin/gift-cards/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    if (res.giftCards) {
      setGiftCards(res.giftCards);
    } else {
      setGiftCards((prev) => prev.map((g) => (g.id === res.giftCard.id ? res.giftCard : g)));
    }
    return res.giftCard;
  };

  const handleDeleteAdminGiftCard = async (id: string): Promise<void> => {
    const res = await apiFetch<{ giftCards: GiftCard[] }>(
      `/api/admin/gift-cards/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    setGiftCards(res.giftCards);
  };

  // Order Completion handler (synced from server Stripe confirmation / webhook)
  const handleOrderComplete = (confirmedOrder: Order, updatedProducts?: Product[]) => {
    setOrders((prev) => [confirmedOrder, ...prev.filter((o) => o.id !== confirmedOrder.id)]);
    if (updatedProducts && updatedProducts.length > 0) {
      setProducts(updatedProducts);
    } else {
      setProducts((prev) =>
        prev.map((p) => {
          const boughtItem = confirmedOrder.items.find((item) => item.productId === p.id);
          if (boughtItem && !p.isMadeToOrder) {
            return {
              ...p,
              quantity: Math.max(0, p.quantity - boughtItem.quantity),
            };
          }
          return p;
        })
      );
    }
    setCartItems([]);
    setAppliedGiftCard(null);
    setGiftCardError(null);
    // Automated OrderComplete hook: sends order confirmation email to customer's registered profile email
    void runOrderCompleteHook(confirmedOrder);
    void loadBootstrap(false);
  };

  const handleUpdateOrder = async (updated: Order): Promise<Order> => {
    const res = await apiFetch<{ order: Order }>(`/api/orders/${updated.id}`, {
      method: 'PATCH',
      body: JSON.stringify(updated),
    });
    const saved = res.order || updated;
    setOrders((prev) => prev.map((o) => (o.id === saved.id ? saved : o)));
    return saved;
  };

  // Admin Product CRUD
  const handleAddProduct = async (newProd: Product) => {
    const res = await apiFetch<{ product: Product }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(newProd),
    });
    setProducts((prev) => [res.product, ...prev]);
  };

  const handleUpdateProduct = async (updatedProd: Product) => {
    const res = await apiFetch<{ product: Product }>(`/api/products/${updatedProd.id}`, {
      method: 'PUT',
      body: JSON.stringify(updatedProd),
    });
    setProducts((prev) => prev.map((p) => (p.id === res.product.id ? res.product : p)));
    setCartItems((prev) =>
      prev.map((item) =>
        item.product.id === res.product.id ? { ...item, product: res.product } : item
      )
    );
  };

  const handleDeleteProduct = async (productId: string) => {
    await apiFetch<{ ok: boolean }>(`/api/products/${productId}`, {
      method: 'DELETE',
    });
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    setCartItems((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleImportProducts = async (
    importedProducts: Product[],
    mode: 'upsert' | 'create_only'
  ): Promise<{
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    products: Product[];
  }> => {
    const res = await apiFetch<{
      createdCount: number;
      updatedCount: number;
      skippedCount: number;
      products: Product[];
    }>('/api/products/import', {
      method: 'POST',
      body: JSON.stringify({ products: importedProducts, mode }),
    });
    setProducts(res.products);
    return res;
  };

  // Admin Custom Configurator Pricing
  const handleUpdateCustomPricing = async (config: CustomPricingConfig) => {
    const res = await apiFetch<{ customPricing: CustomPricingConfig }>('/api/custom-pricing', {
      method: 'PUT',
      body: JSON.stringify(config),
    });
    setCustomPricing(res.customPricing);
  };

  // Admin Site Settings
  const handleUpdateSettings = async (nextSettings: SiteSettings): Promise<SiteSettings> => {
    const requestId = ++latestSettingsReqIdRef.current;
    const previousSettings = settingsRef.current;
    const mergedCandidate: SiteSettings = {
      ...previousSettings,
      ...nextSettings,
    };

    // 1. Verify structure of the outgoing settings payload
    const requiredKeys: (keyof SiteSettings)[] = [
      'siteName',
      'tagline',
      'workshopAddress',
      'contactEmail',
      'primaryColor',
      'accentColor',
      'seoTitle',
      'seoDescription',
      'ogTitle',
      'ogDescription',
      'twitterCardType',
      'allowSearchIndexing',
    ];
    const missingOrEmptyKeys = requiredKeys.filter((key) => {
      const val = mergedCandidate[key];
      if (typeof val === 'boolean') return false;
      return val === undefined || val === null || String(val).trim() === '';
    });
    const payloadShapeSummary = {
      keyCount: Object.keys(mergedCandidate).length,
      hasSeoTitle: typeof mergedCandidate.seoTitle === 'string',
      seoTitle: mergedCandidate.seoTitle,
      ogTitle: mergedCandidate.ogTitle,
      ogSiteName: mergedCandidate.ogSiteName,
      canonicalUrl: mergedCandidate.canonicalUrl,
      twitterCardType: mergedCandidate.twitterCardType,
      allowSearchIndexing: mergedCandidate.allowSearchIndexing,
      logoUrlKind: mergedCandidate.logoUrl?.startsWith('data:')
        ? `data-uri(${mergedCandidate.logoUrl.length} chars)`
        : mergedCandidate.logoUrl || 'none',
      ogImageUrlKind: mergedCandidate.ogImageUrl?.startsWith('data:')
        ? `data-uri(${mergedCandidate.ogImageUrl.length} chars)`
        : mergedCandidate.ogImageUrl || 'none',
      missingOrEmptyKeys,
    };
    console.info('[Settings] Outgoing /api/settings payload structure check:', {
      requestId,
      ...payloadShapeSummary,
    });
    if (missingOrEmptyKeys.length > 0) {
      console.warn('[Settings] Outgoing payload has missing/empty required keys:', {
        requestId,
        missingOrEmptyKeys,
      });
    }

    // 2. Compare SiteSettings state BEFORE the update vs intended update
    const intendedChangedFields: Record<string, { before: unknown; after: unknown }> = {};
    for (const key of Object.keys(mergedCandidate) as (keyof SiteSettings)[]) {
      if (JSON.stringify(previousSettings[key]) !== JSON.stringify(mergedCandidate[key])) {
        intendedChangedFields[key] = {
          before: previousSettings[key],
          after: mergedCandidate[key],
        };
      }
    }
    console.info('[Settings] SiteSettings diff (before -> intended):', {
      requestId,
      changedKeys: Object.keys(intendedChangedFields),
      seoTitleBefore: previousSettings.seoTitle,
      seoTitleIntended: mergedCandidate.seoTitle,
      changes: intendedChangedFields,
    });

    settingsRef.current = mergedCandidate;
    setSettings(mergedCandidate);

    try {
      const res = await apiFetch<{
        settings: SiteSettings;
        pageSeoMetadata?: PageSeoMetadata[];
      }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(mergedCandidate),
      });

      // 3. Verify server returned the expected SiteSettings object
      if (
        !res ||
        typeof res !== 'object' ||
        !res.settings ||
        typeof res.settings !== 'object' ||
        typeof res.settings.seoTitle !== 'string' ||
        typeof res.settings.siteName !== 'string'
      ) {
        console.error('[Settings] Unexpected /api/settings response structure from server:', {
          requestId,
          rawResponse: res,
        });
        throw new Error('Server returned an unexpected settings payload from /api/settings.');
      }

      const persistedSettings: SiteSettings = {
        ...DEFAULT_SITE_SETTINGS,
        ...res.settings,
      };
      const expectedSeoTitle = (mergedCandidate.seoTitle || '').trim();
      const serverSeoTitleMatches = persistedSettings.seoTitle === expectedSeoTitle;
      const rootPageOverride = Array.isArray(res.pageSeoMetadata)
        ? res.pageSeoMetadata.find((entry) => entry.pageKey === '/')
        : undefined;

      // Compare SiteSettings BEFORE vs AFTER server persistence
      const persistedChangedFields: Record<string, { before: unknown; after: unknown }> = {};
      for (const key of Object.keys(persistedSettings) as (keyof SiteSettings)[]) {
        if (JSON.stringify(previousSettings[key]) !== JSON.stringify(persistedSettings[key])) {
          persistedChangedFields[key] = {
            before: previousSettings[key],
            after: persistedSettings[key],
          };
        }
      }

      console.info('[Settings] /api/settings server verification & before/after comparison:', {
        requestId,
        serverReturnedExpectedStructure: true,
        expectedSeoTitle,
        serverReturnedSeoTitle: persistedSettings.seoTitle,
        seoTitlePersistedCorrectly: serverSeoTitleMatches,
        rootPageOverrideSeoTitle: rootPageOverride?.seoTitle ?? '(none)',
        beforeSeoTitle: previousSettings.seoTitle,
        afterSeoTitle: persistedSettings.seoTitle,
        persistedChangedKeys: Object.keys(persistedChangedFields),
      });

      if (!serverSeoTitleMatches) {
        console.error('[Settings] Server response seoTitle mismatch!', {
          requestId,
          expectedSeoTitle,
          serverReturnedSeoTitle: persistedSettings.seoTitle,
        });
      }

      // 4. Update client-side state & schedule post-render verification
      if (requestId === latestSettingsReqIdRef.current) {
        expectedPersistedSeoTitleRef.current = {
          requestId,
          seoTitle: persistedSettings.seoTitle,
        };
        settingsRef.current = persistedSettings;
        setSettings(persistedSettings);
        if (Array.isArray(res.pageSeoMetadata)) {
          setPageSeoMetadata(res.pageSeoMetadata);
        }
      } else {
        console.info('[Settings] Skipped stale /api/settings state update', {
          requestId,
          latestRequestId: latestSettingsReqIdRef.current,
        });
      }

      return persistedSettings;
    } catch (err) {
      const errorStatus =
        err && typeof err === 'object' && 'status' in err
          ? (err as { status?: number }).status
          : undefined;
      const fieldErrors =
        err && typeof err === 'object' && 'fieldErrors' in err
          ? (err as { fieldErrors?: Record<string, string> }).fieldErrors
          : undefined;

      console.error('[Settings] Failed to persist SiteSettings to /api/settings', {
        requestId,
        status: errorStatus,
        message: err instanceof Error ? err.message : String(err),
        fieldErrors,
        attemptedSeoTitle: mergedCandidate.seoTitle,
        rollingBackToSeoTitle: previousSettings.seoTitle,
      });

      if (requestId === latestSettingsReqIdRef.current) {
        expectedPersistedSeoTitleRef.current = null;
        settingsRef.current = previousSettings;
        setSettings(previousSettings);
      }
      throw err;
    }
  };

  const handlePageSeoChange = (
    nextList: PageSeoMetadata[],
    updatedSettings?: SiteSettings
  ) => {
    // 1. Inspect exact structure of incoming PageSeoMetadata[] array
    const isArray = Array.isArray(nextList);
    const inspectedEntries = isArray
      ? nextList.map((entry, index) => ({
          index,
          isValidObject: Boolean(entry && typeof entry === 'object'),
          keys: entry && typeof entry === 'object' ? Object.keys(entry) : [],
          pageKey: entry?.pageKey,
          seoTitle: entry?.seoTitle,
          seoTitleType: typeof entry?.seoTitle,
          metaDescriptionLength:
            typeof entry?.metaDescription === 'string' ? entry.metaDescription.length : null,
          keywordsType: typeof entry?.keywords,
          updatedAt: entry?.updatedAt,
        }))
      : [];

    console.info('[PageSEO] handlePageSeoChange inspecting PageSeoMetadata[] structure:', {
      isArray,
      entryCount: inspectedEntries.length,
      pageKeys: inspectedEntries.map((item) => item.pageKey),
      entries: inspectedEntries,
      hasUpdatedSettings: Boolean(updatedSettings),
    });

    if (!isArray) {
      console.error('[PageSEO] Expected PageSeoMetadata[] array, received:', nextList);
      return;
    }

    const normalizedList: PageSeoMetadata[] = nextList.filter(
      (entry): entry is PageSeoMetadata =>
        Boolean(
          entry &&
            typeof entry === 'object' &&
            typeof entry.pageKey === 'string' &&
            typeof entry.seoTitle === 'string'
        )
    );

    if (normalizedList.length !== nextList.length) {
      console.warn('[PageSEO] Filtered malformed entries from PageSeoMetadata[]:', {
        receivedCount: nextList.length,
        validCount: normalizedList.length,
      });
    }

    // 2. Extract and verify pageKey: "/" entry before/after comparison
    const previousRootEntry = pageSeoMetadataRef.current.find((entry) => entry.pageKey === '/');
    const nextRootEntry = normalizedList.find((entry) => entry.pageKey === '/');

    console.info('[PageSEO] Extracting pageKey "/" entry:', {
      foundInNextList: Boolean(nextRootEntry),
      previousRootEntry: previousRootEntry
        ? {
            pageKey: previousRootEntry.pageKey,
            seoTitle: previousRootEntry.seoTitle,
            metaDescription: previousRootEntry.metaDescription,
            updatedAt: previousRootEntry.updatedAt,
          }
        : null,
      nextRootEntry: nextRootEntry
        ? {
            pageKey: nextRootEntry.pageKey,
            seoTitle: nextRootEntry.seoTitle,
            metaDescription: nextRootEntry.metaDescription,
            updatedAt: nextRootEntry.updatedAt,
          }
        : null,
      updatedSettingsSeoTitle: updatedSettings?.seoTitle ?? '(not provided)',
      currentSettingsSeoTitle: settingsRef.current.seoTitle,
    });

    if (
      nextRootEntry &&
      updatedSettings &&
      nextRootEntry.seoTitle.trim() !== (updatedSettings.seoTitle || '').trim()
    ) {
      console.warn('[PageSEO] pageKey "/" seoTitle differs from updatedSettings.seoTitle:', {
        rootEntrySeoTitle: nextRootEntry.seoTitle,
        updatedSettingsSeoTitle: updatedSettings.seoTitle,
      });
    }

    // 3. Update local pageSeoMetadata state (and SiteSettings if synced)
    expectedRootPageSeoRef.current = nextRootEntry
      ? {
          seoTitle: nextRootEntry.seoTitle,
          metaDescription: nextRootEntry.metaDescription,
        }
      : null;
    pageSeoMetadataRef.current = normalizedList;
    setPageSeoMetadata(normalizedList);

    if (updatedSettings) {
      const normalized: SiteSettings = {
        ...DEFAULT_SITE_SETTINGS,
        ...updatedSettings,
      };
      latestSettingsReqIdRef.current += 1;
      settingsRef.current = normalized;
      setSettings(normalized);
    }
  };

  // Commission handlers (persisted to SQLite)
  const handleAddCommission = async (
    payload: CreateCommissionPayload
  ): Promise<CustomCommission> => {
    const res = await apiFetch<{ commission: CustomCommission }>('/api/commissions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setCommissions((prev) => [res.commission, ...prev.filter((c) => c.id !== res.commission.id)]);
    return res.commission;
  };

  const handleSendMessage = async (
    commissionId: string,
    text: string,
    sender: 'customer' | 'carver'
  ): Promise<void> => {
    const targetCommission = commissions.find((c) => c.id === commissionId);
    const res = await apiFetch<{ commission: CustomCommission }>(
      `/api/commissions/${commissionId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          text,
          sender,
          customerEmail: targetCommission?.customerEmail,
        }),
      }
    );
    setCommissions((prev) =>
      prev.map((comm) => (comm.id === res.commission.id ? res.commission : comm))
    );
  };

  const handleUpdateCommission = async (
    commissionId: string,
    patch: {
      status?: CustomCommission['status'];
      quoteAmountCents?: number;
      depositAmountCents?: number;
      leadTimeWeeks?: number;
    }
  ): Promise<void> => {
    const res = await apiFetch<{ commission: CustomCommission }>(
      `/api/commissions/${commissionId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    setCommissions((prev) =>
      prev.map((comm) => (comm.id === res.commission.id ? res.commission : comm))
    );
  };

  const handleAcceptCommissionQuote = async (
    commissionId: string,
    email: string
  ): Promise<void> => {
    const res = await apiFetch<{ commission: CustomCommission }>(
      `/api/commissions/${commissionId}/accept`,
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    );
    setCommissions((prev) =>
      prev.map((comm) => (comm.id === res.commission.id ? res.commission : comm))
    );
  };

  const handleLookupCommission = async (
    ref: string,
    email: string
  ): Promise<CustomCommission | null> => {
    const res = await apiFetch<{ commission: CustomCommission | null }>(
      `/api/commissions/lookup?ref=${encodeURIComponent(ref)}&email=${encodeURIComponent(email)}`
    );
    if (res.commission) {
      const found = res.commission;
      setCommissions((prev) => [found, ...prev.filter((c) => c.id !== found.id)]);
    }
    return res.commission;
  };

  // Wishlist Handlers (Authenticated SQLite persistence + Guest Join & Auth prompt)
  const handleToggleWishlist = async (input: WishlistToggleInput) => {
    if (!currentUser) {
      setPendingWishlistItem(input);
      setOpenWishlistAfterAuth(false);
      setAuthInitialMode('signup');
      setAuthPromptNote(
        `Join or sign in to save "${input.title}" to your personal wishlist so you can revisit it anytime or request a custom carving.`
      );
      setIsAuthOpen(true);
      return;
    }

    try {
      const res = await apiFetch<{ wishlist: WishlistItem[]; added: boolean }>(
        '/api/wishlist/toggle',
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      );
      setWishlist(res.wishlist);
      showWishlistNotice(
        res.added
          ? `Saved "${input.title}" to your wishlist.`
          : `Removed "${input.title}" from your wishlist.`
      );
    } catch {
      // Ignore transient errors
    }
  };

  const handleRemoveFromWishlist = async (itemId: string) => {
    const res = await apiFetch<{ wishlist: WishlistItem[] }>(
      `/api/wishlist/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' }
    );
    setWishlist(res.wishlist);
    showWishlistNotice('Removed piece from your wishlist.');
  };

  const handleOpenWishlistOrAuth = () => {
    if (currentUser) {
      setDashboardSection('client-wishlist');
      setCurrentTab('dashboard');
    } else {
      setPendingWishlistItem(null);
      setOpenWishlistAfterAuth(true);
      setAuthInitialMode('signup');
      setAuthPromptNote(
        'Create a free studio account or sign in to curate a personal wishlist of past archive pieces and available carvings.'
      );
      setIsAuthOpen(true);
    }
  };

  const handleChooseForCustom = (template: CustomInspirationTemplate) => {
    setInspirationTemplate(template);
    setCurrentTab('custom');
  };

  // Admin Gallery Archive CRUD
  const handleAddGalleryItem = async (item: Partial<GalleryItem>) => {
    const res = await apiFetch<{ galleryItems: GalleryItem[] }>('/api/gallery', {
      method: 'POST',
      body: JSON.stringify(item),
    });
    setGalleryItems(res.galleryItems);
  };

  const handleDeleteGalleryItem = async (id: string) => {
    const res = await apiFetch<{ galleryItems: GalleryItem[] }>(
      `/api/gallery/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    setGalleryItems(res.galleryItems);
  };

  if (bootstrapStatus === 'loading') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF9F6] text-[#18231C] p-6">
        <div className="w-10 h-10 border-2 border-[#1B3B2B] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-display text-sm tracking-widest uppercase text-[#526058]">
          Loading {settings.siteName}…
        </p>
      </div>
    );
  }

  if (bootstrapStatus === 'error') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF9F6] text-[#18231C] p-6 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#1B3B2B]">
          Unable to Connect to Studio Database
        </h1>
        <p className="font-serif-body text-sm text-[#526058] max-w-md">
          {bootstrapError || 'Please verify the Express server and SQLite database are running.'}
        </p>
        <button
          onClick={() => void loadBootstrap(true)}
          className="px-5 py-2.5 rounded-xl bg-[#1B3B2B] text-white text-xs font-sans-ui font-bold uppercase tracking-wider hover:bg-[#12241B] cursor-pointer"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#18231C]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-[#1B382B] focus:text-white focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      {wishlistToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-6 z-50 bg-[#12241B]/95 backdrop-blur-md text-white px-5 py-3 rounded-2xl shadow-2xl border border-white/20 text-xs font-sans-ui flex items-center gap-3"
        >
          <span>{wishlistToast}</span>
          {currentUser && currentTab !== 'dashboard' && (
            <button
              type="button"
              onClick={() => {
                setDashboardSection('client-wishlist');
                setCurrentTab('dashboard');
                setWishlistToast(null);
              }}
              className="underline text-[#C29B38] font-semibold cursor-pointer"
            >
              View Wishlist
            </button>
          )}
        </div>
      )}

      {/* Top Navbar */}
      <Navbar
        currentTab={currentTab}
        setCurrentTab={handleNavigate}
        cartCount={cartItems.reduce((acc, i) => acc + i.quantity, 0)}
        wishlistCount={currentUser ? wishlist.length : 0}
        openCart={() => setIsCartOpen(true)}
        settings={settings}
        currentUser={currentUser}
        onOpenAuth={() => {
          setPendingWishlistItem(null);
          setOpenWishlistAfterAuth(false);
          setAuthPromptNote(null);
          setAuthInitialMode('login');
          setIsAuthOpen(true);
        }}
        onOpenDashboard={handleOpenDashboard}
        onLogout={handleLogout}
      />

      {/* Main View Router */}
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <Suspense
          fallback={
            <div className="min-h-[45vh] flex items-center justify-center p-12 text-xs text-[#526058] font-sans-ui">
              Loading section…
            </div>
          }
        >
        {currentTab === 'store' && (
          <StorefrontView
            products={products}
            cartItems={cartItems}
            wishlist={wishlist}
            currentUser={currentUser}
            initialProductId={initialProductId}
            initialSearchQuery={initialSearchQuery}
            initialVariety={initialVariety}
            initialMotif={initialMotif}
            onClearInitialProduct={() => setInitialProductId(null)}
            onActiveProductChange={setActiveStoreProduct}
            onAddToCart={handleAddToCart}
            onToggleWishlist={handleToggleWishlist}
            onOpenCustom={() => setCurrentTab('custom')}
            onOpenGallery={() => setCurrentTab('gallery')}
            onOpenGiftCards={() => setCurrentTab('gift-cards')}
            onOpenStory={() => setCurrentTab('story')}
          />
        )}

        {currentTab === 'gallery' && (
          <GalleryView
            products={products}
            galleryItems={galleryItems}
            wishlist={wishlist}
            currentUser={currentUser}
            initialPieceId={initialPieceId}
            onClearInitialPiece={() => setInitialPieceId(null)}
            onToggleWishlist={handleToggleWishlist}
            onOpenWishlistOrAuth={handleOpenWishlistOrAuth}
            onChooseForCustom={handleChooseForCustom}
          />
        )}

        {currentTab === 'story' && (
          <StoryView
            onStartCustom={() => setCurrentTab('custom')}
            onBrowseCollection={() => setCurrentTab('store')}
          />
        )}

        {currentTab === 'custom' && (
          <CustomAtelier
            commissions={commissions}
            customPricing={customPricing}
            currentUser={currentUser}
            isAdmin={currentUser?.role === 'ADMIN'}
            inspirationTemplate={inspirationTemplate}
            onClearInspiration={() => setInspirationTemplate(null)}
            onAddCommission={handleAddCommission}
            onSendMessage={handleSendMessage}
            onAcceptQuote={handleAcceptCommissionQuote}
            onLookupCommission={handleLookupCommission}
          />
        )}

        {currentTab === 'provenance' && (
          <ProvenanceView
            products={products}
            settings={settings}
            initialCode={initialProvenanceCode}
            onClearInitialCode={() => setInitialProvenanceCode(null)}
          />
        )}

        {currentTab === 'gift-cards' && (
          <GiftCardsView
            settings={settings}
            currentUser={currentUser}
            onGiftCardCreated={(gc) => {
              setGiftCards((prev) => [gc, ...prev.filter((x) => x.id !== gc.id)]);
            }}
            onApplyGiftCardToCart={async (code) => {
              await handleApplyGiftCard(code);
              if (cartItems.length > 0) {
                setIsCartOpen(true);
              } else {
                showWishlistNotice(`Gift card ${code} applied — add a taonga piece to redeem at checkout.`);
              }
            }}
            onOpenStore={() => setCurrentTab('store')}
            onOpenPaymentSettings={() => handleOpenDashboard('admin-payments')}
          />
        )}

        {currentTab === 'orders' && (
          <OrderLookupView orders={orders} settings={settings} couriers={couriers} />
        )}

        {currentTab === 'policies' && (
          <PoliciesView
            settings={settings}
            initialSection={policySection}
            isAdmin={currentUser?.role === 'ADMIN'}
            onBackToStore={() => handleNavigate('store')}
            onOpenAdminSettings={() => handleOpenDashboard('admin-settings')}
          />
        )}

        {currentTab === 'dashboard' && currentUser && (
          <DashboardView
            user={currentUser}
            activeSection={dashboardSection}
            onSelectSection={setDashboardSection}
            orders={orders}
            products={products}
            galleryItems={galleryItems}
            wishlist={wishlist}
            giftCards={giftCards}
            couriers={couriers}
            rates={rates}
            discounts={discounts}
            customPricing={customPricing}
            commissions={commissions}
            settings={settings}
            pageSeoMetadata={pageSeoMetadata}
            onUpdateOrder={handleUpdateOrder}
            onUpdateRate={handleUpdateRate}
            onBulkRaiseRates={handleBulkRaiseRates}
            onUpdateCourier={handleUpdateCourier}
            onSaveDiscount={handleSaveDiscount}
            onDeleteDiscount={handleDeleteDiscount}
            onCreateAdminGiftCard={handleCreateAdminGiftCard}
            onUpdateAdminGiftCard={handleUpdateAdminGiftCard}
            onDeleteAdminGiftCard={handleDeleteAdminGiftCard}
            onAddProduct={handleAddProduct}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
            onImportProducts={handleImportProducts}
            onAddGalleryItem={handleAddGalleryItem}
            onDeleteGalleryItem={handleDeleteGalleryItem}
            onAddToCartFromWishlist={handleAddToCart}
            onRemoveFromWishlist={handleRemoveFromWishlist}
            onChooseInspirationFromWishlist={handleChooseForCustom}
            onUpdateCustomPricing={handleUpdateCustomPricing}
            onUpdateCommission={handleUpdateCommission}
            onSendCommissionMessage={handleSendMessage}
            onAcceptCommissionQuote={handleAcceptCommissionQuote}
            onUpdateSettings={handleUpdateSettings}
            onPageSeoChange={handlePageSeoChange}
            onUpdateProfile={handleUpdateProfile}
            onBrowseStore={() => setCurrentTab('store')}
            onBrowseGallery={() => setCurrentTab('gallery')}
            onOpenGiftCards={() => setCurrentTab('gift-cards')}
            onStartCustom={() => setCurrentTab('custom')}
            onOpenPolicies={(section) => handleNavigate('policies', section || 'terms')}
            onLogout={handleLogout}
          />
        )}
        </Suspense>
      </main>

      {/* Lazy-Loaded Modals & Drawers */}
      <Suspense fallback={null}>
        {isAuthOpen && (
          <AuthModal
            isOpen={isAuthOpen}
            initialMode={authInitialMode}
            authPromptNote={authPromptNote}
            settings={settings}
            onClose={handleCloseAuth}
            onAuthSuccess={handleAuthSuccess}
          />
        )}

        {isCartOpen && (
          <CartDrawer
            isOpen={isCartOpen}
            onClose={() => setIsCartOpen(false)}
            items={cartItems}
            onRemoveItem={handleRemoveCartItem}
            onUpdateQuantity={handleUpdateCartQuantity}
            couriers={couriers}
            rates={rates}
            discounts={discounts}
            selectedServiceId={selectedServiceId}
            onSelectService={setSelectedServiceId}
            paymentMethod={selectedPaymentMethod}
            onSelectPaymentMethod={setSelectedPaymentMethod}
            settings={settings}
            discountCode={discountCode}
            onApplyDiscount={setDiscountCode}
            giftCardCode={appliedGiftCard?.code || ''}
            giftCardBalanceCents={appliedGiftCard?.remainingBalanceCents ?? 0}
            giftCardError={giftCardError}
            isValidatingGiftCard={validatingGiftCard}
            onApplyGiftCard={handleApplyGiftCard}
            onClearGiftCard={handleClearGiftCard}
            onOpenGiftCards={() => setCurrentTab('gift-cards')}
            onProceedToCheckout={() => {
              setIsCartOpen(false);
              setIsCheckoutOpen(true);
            }}
          />
        )}

        {isCheckoutOpen && (
          <CheckoutModal
            isOpen={isCheckoutOpen}
            onClose={() => {
              setIsCheckoutOpen(false);
              resetConfirmationEmailLog();
            }}
            items={cartItems}
            subtotalCents={priceSummary.subtotalCents}
            discountCents={priceSummary.discountCents}
            shippingCents={priceSummary.shippingCents}
            gstCents={priceSummary.gstCents}
            totalCents={priceSummary.totalCents}
            selectedService={selectedService}
            courierName={selectedCourier?.name || 'NZ Post'}
            allServices={allServices}
            rates={rates}
            discounts={discounts}
            packageSize={priceSummary.packageSize}
            paymentMethod={selectedPaymentMethod}
            onSelectPaymentMethod={setSelectedPaymentMethod}
            discountCode={discountCode}
            giftCardCode={appliedGiftCard?.code || ''}
            giftCardBalanceCents={appliedGiftCard?.remainingBalanceCents ?? 0}
            giftCardError={giftCardError}
            isValidatingGiftCard={validatingGiftCard}
            onApplyGiftCard={handleApplyGiftCard}
            onClearGiftCard={handleClearGiftCard}
            currentUser={currentUser}
            confirmationEmailLog={confirmationEmailLog}
            sendingConfirmationEmail={sendingConfirmationEmail}
            onOrderComplete={handleOrderComplete}
            onOpenPaymentSettings={() => handleOpenDashboard('admin-payments')}
            settings={settings}
          />
        )}
      </Suspense>

      {/* Footer */}
      <Footer onNavigate={handleNavigate} settings={settings} />
    </div>
  );
}
