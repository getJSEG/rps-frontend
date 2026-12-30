"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import Turnstile, { type TurnstileHandle } from "../components/Turnstile";
import { loadStripe, type Stripe, type StripeElements, type StripePaymentElement } from "@stripe/stripe-js";
import {
  ordersAPI,
  cartAPI,
  addressesAPI,
  authAPI,
  shippingRatesAPI,
  fedexAPI,
  taxesAPI,
  couponsAPI,
  effectiveOrderShipping,
  mergedShippingFromCartItems,
  orderQualifiesForFreeShipping,
  cartShippableLinesAllFedexQuoted,
  fedexEstimatedDeliveryFromCart,
  fedexDeliveryEstimateWithProduction,
  maxProductionTimeBusinessDays,
  buildFedexPackagesFromShippableCartItems,
  shippingTierHint,
  type FedexRateQuote,
  type ShippingRates,
  type FreeShippingPolicy,
  type CartSummary,
  type TaxEstimateResponse,
} from "../../utils/api";
import { isAuthenticated } from "../../utils/roles";
import { couponOfferLabel } from "../../utils/couponLabel";
import { toUsStateCode } from "../../utils/usState";

interface Address {
  id: number;
  street_address: string;
  address_line2: string | null;
  city: string;
  state: string;
  postcode: string;
  country: string;
  is_default: boolean;
  address_type: string;
}

function normalizeAddress(raw: Record<string, unknown>): Address {
  return {
    id: Number(raw.id),
    street_address: String(raw.street_address ?? raw.streetAddress ?? ""),
    address_line2: raw.address_line2 != null || raw.addressLine2 != null ? String(raw.address_line2 ?? raw.addressLine2) : null,
    city: String(raw.city ?? ""),
    state: String(raw.state ?? ""),
    postcode: String(raw.postcode ?? ""),
    country: String(raw.country ?? "United States"),
    is_default: Boolean(raw.is_default ?? raw.isDefault),
    address_type: String(raw.address_type ?? raw.addressType ?? "billing"),
  };
}

interface CartItem {
  id: string;
  productName?: string;
  product_name?: string;
  quantity?: number;
  unitPrice?: number;
  unit_price?: number;
  subtotal?: number;
  shippingService?: string;
  shippingMode?: string;
  storePickupAddressId?: number;
  jobName?: string;
  job_name?: string;
  width?: number;
  height?: number;
  print_size_label?: string;
  selection_mode?: string;
  selectionMode?: string;
  graphic_scenario_enabled?: boolean;
  graphicScenarioEnabled?: boolean;
  fixed_price_shipping_only?: boolean;
  fixedPriceShippingOnly?: boolean;
  productionTime?: unknown;
  production_time?: unknown;
  pricing_snapshot?: {
    selection_mode?: string;
    selectionMode?: string;
    graphic_scenario_enabled?: boolean;
    graphicScenarioEnabled?: boolean;
    fixed_price_shipping_only?: boolean;
    fixedPriceShippingOnly?: boolean;
    productionTime?: unknown;
    production_time?: unknown;
  };
  jobs?: Array<{ jobName?: string; quantity?: number; unitPrice?: number; lineSubtotal?: number }>;
  [key: string]: unknown;
}

function checkoutItemLineSubtotal(item: CartItem): number {
  if (item.subtotal != null) return Number(item.subtotal);
  const jobs = item.jobs;
  if (Array.isArray(jobs) && jobs.length > 0) {
    const fallbackUnit = Number(item.unitPrice) || 0;
    return jobs.reduce((sum, line) => {
      if (line.lineSubtotal != null) return sum + Number(line.lineSubtotal);
      const up = Number(line.unitPrice) || fallbackUnit;
      return sum + up * (Number(line.quantity) || 0);
    }, 0);
  }
  return (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
}

function isGraphicScenarioCheckoutItem(item: CartItem): boolean {
  const selectionMode = String(
    item.selection_mode ??
      item.selectionMode ??
      item.pricing_snapshot?.selection_mode ??
      item.pricing_snapshot?.selectionMode ??
      ""
  ).trim();
  if (selectionMode === "graphic_only" || selectionMode === "graphic_frame") {
    return true;
  }
  return (
    item.graphic_scenario_enabled === true ||
    item.graphicScenarioEnabled === true ||
    item.pricing_snapshot?.graphic_scenario_enabled === true ||
    item.pricing_snapshot?.graphicScenarioEnabled === true
  );
}

function hidesCustomerSizeCheckoutItem(item: CartItem): boolean {
  return (
    isGraphicScenarioCheckoutItem(item) ||
    item.fixed_price_shipping_only === true ||
    item.fixedPriceShippingOnly === true ||
    item.pricing_snapshot?.fixed_price_shipping_only === true ||
    item.pricing_snapshot?.fixedPriceShippingOnly === true
  );
}

interface StripeElementsRef {
  elements: StripeElements;
  paymentElement: StripePaymentElement;
}

async function fetchCartItemsFromApi(): Promise<CartItem[]> {
  try {
    const res = await cartAPI.get();
    const raw = Array.isArray(res?.cartItems) ? (res.cartItems as Record<string, unknown>[]) : [];
    return raw.map((it) => {
      const productName = String(it.productName ?? it.product_name ?? it.name ?? "");
      const unitPriceRaw = (it as any).unitPrice ?? (it as any).unit_price ?? (it as any).price ?? undefined;
      const subtotalRaw = (it as any).subtotal ?? (it as any).lineSubtotal ?? (it as any).line_subtotal ?? undefined;
      const quantityRaw = (it as any).quantity ?? (it as any).qty ?? undefined;
      const jobsRaw = Array.isArray((it as any).jobs)
        ? ((it as any).jobs as Record<string, unknown>[]).map((j) => ({
            jobName: String((j as any).jobName ?? (j as any).job_name ?? ""),
            quantity: Number((j as any).quantity ?? (j as any).qty ?? 0),
            unitPrice: Number((j as any).unitPrice ?? (j as any).unit_price ?? (j as any).price ?? 0),
            lineSubtotal: (j as any).lineSubtotal ?? (j as any).line_subtotal ?? undefined,
            ...(j as Record<string, unknown>),
          }))
        : (it as any).jobs;

      return {
        ...(it as CartItem),
        productName,
        product_name: productName,
        unitPrice: unitPriceRaw != null ? Number(unitPriceRaw as any) : undefined,
        unit_price: unitPriceRaw != null ? Number(unitPriceRaw as any) : undefined,
        subtotal: subtotalRaw != null ? Number(subtotalRaw as any) : undefined,
        quantity: quantityRaw != null ? Number(quantityRaw as any) : undefined,
        jobs: jobsRaw as CartItem['jobs'],
        selection_mode:
          (it as any).selection_mode ?? (it as any).selectionMode ?? (it as any).pricing_snapshot?.selection_mode ?? (it as any).pricing_snapshot?.selectionMode ?? undefined,
        selectionMode:
          (it as any).selectionMode ?? (it as any).selection_mode ?? (it as any).pricing_snapshot?.selectionMode ?? (it as any).pricing_snapshot?.selection_mode ?? undefined,
        pricing_snapshot: (it as any).pricing_snapshot ?? (it as any).pricingSnapshot ?? undefined,
      } as CartItem;
    });
  } catch {
    return [];
  }
}

/** Cart lines + optional server summary (single place for mount + refresh). */
async function fetchCartItemsAndSummary(): Promise<{ items: CartItem[]; summary: CartSummary | null }> {
  const items = await fetchCartItemsFromApi();
  try {
    const summary = await cartAPI.getSummary();
    return { items, summary: (summary ?? null) as CartSummary | null };
  } catch {
    return { items, summary: null };
  }
}

const US_STATE_CODES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
];

function roundMoney2(n: number): number {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x * 100) / 100;
}

type GuestAddressForm = {
  streetAddress: string;
  addressLine2: string;
  city: string;
  state: string;
  postcode: string;
  country: string;
};

const EMPTY_GUEST_ADDRESS: GuestAddressForm = {
  streetAddress: "",
  addressLine2: "",
  city: "",
  state: "",
  postcode: "",
  country: "United States",
};

function guestAddressComplete(form: GuestAddressForm): boolean {
  return (
    !!form.streetAddress.trim() &&
    !!form.city.trim() &&
    !!form.state.trim() &&
    !!form.postcode.trim()
  );
}

function guestAddressPayload(form: GuestAddressForm) {
  return {
    streetAddress: form.streetAddress.trim(),
    addressLine2: form.addressLine2.trim() || undefined,
    city: form.city.trim(),
    state: form.state.trim(),
    postcode: form.postcode.trim(),
    country: form.country.trim() || "United States",
  };
}

function GuestAddressLines({ form }: { form: GuestAddressForm }) {
  return (
    <>
      <p>{form.streetAddress.trim()}</p>
      {form.addressLine2.trim() ? <p>{form.addressLine2.trim()}</p> : null}
      <p>
        {form.city.trim()}, {form.state.trim()} {form.postcode.trim()}
      </p>
      <p>{form.country.trim() || "United States"}</p>
    </>
  );
}

function GuestAddressFields({
  form,
  onChange,
  autoCompletePrefix,
}: {
  form: GuestAddressForm;
  onChange: (name: keyof GuestAddressForm, value: string) => void;
  autoCompletePrefix?: string;
}) {
  const prefix = autoCompletePrefix ? `${autoCompletePrefix} ` : "";
  const inputClass = "w-full px-3 py-2 border border-gray-300 rounded-md text-sm";
  return (
    <>
      <input
        type="text"
        placeholder="Street address *"
        value={form.streetAddress}
        onChange={(e) => onChange("streetAddress", e.target.value)}
        className={inputClass}
        autoComplete={`${prefix}street-address`.trim()}
      />
      <input
        type="text"
        placeholder="Apartment, suite, etc. (optional)"
        value={form.addressLine2}
        onChange={(e) => onChange("addressLine2", e.target.value)}
        className={inputClass}
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          placeholder="City *"
          value={form.city}
          onChange={(e) => onChange("city", e.target.value)}
          className={inputClass}
          autoComplete={`${prefix}address-level2`.trim()}
        />
        <select
          value={toUsStateCode(form.state) || form.state}
          onChange={(e) => onChange("state", e.target.value)}
          className={inputClass}
          autoComplete={`${prefix}address-level1`.trim()}
        >
          <option value="">State *</option>
          {US_STATE_CODES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <input
        type="text"
        placeholder="ZIP / Postcode *"
        value={form.postcode}
        onChange={(e) => onChange("postcode", e.target.value)}
        className={inputClass}
        autoComplete={`${prefix}postal-code`.trim()}
      />
      <input
        type="text"
        placeholder="Country"
        value={form.country}
        onChange={(e) => onChange("country", e.target.value)}
        className={inputClass}
        autoComplete={`${prefix}country-name`.trim()}
      />
    </>
  );
}

export default function CheckoutPage() {
  const router = useRouter();
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [orderSummary, setOrderSummary] = useState<CartSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<number | null>(null);
  const [guestTrackingToken, setGuestTrackingToken] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // Guest checkout only: Cloudflare Turnstile token (signed-in users passed it at login).
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paymentElementRef = useRef<HTMLDivElement>(null);
  const elementsRef = useRef<StripeElementsRef | null>(null);
  const stripeRef = useRef<Stripe | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressLoading, setAddressLoading] = useState(false);
  const [profile, setProfile] = useState<{ fullName?: string; telephone?: string } | null>(null);
  const [showAddBilling, setShowAddBilling] = useState(false);
  const [billingForm, setBillingForm] = useState<GuestAddressForm>(EMPTY_GUEST_ADDRESS);
  const [guestBillingToForm, setGuestBillingToForm] = useState<GuestAddressForm>(EMPTY_GUEST_ADDRESS);
  const [billingSameAsShipping, setBillingSameAsShipping] = useState(false);
  const [guestEmail, setGuestEmail] = useState("");
  const [guestFullName, setGuestFullName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  /** After guest clicks Save address, FedEx uses this snapshot and summary UI is shown. */
  const [guestBillingSaved, setGuestBillingSaved] = useState(false);
  const [guestSaveError, setGuestSaveError] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);
  const [shippingRates, setShippingRates] = useState<ShippingRates | null>(null);
  const [freeShippingPolicy, setFreeShippingPolicy] = useState<FreeShippingPolicy>({
    freeShippingEnabled: false,
    freeShippingThreshold: 0,
  });
  const [fedexRates, setFedexRates] = useState<FedexRateQuote[]>([]);
  const [fedexRatesLoading, setFedexRatesLoading] = useState(false);
  const [fedexRatesError, setFedexRatesError] = useState<string | null>(null);
  const [selectedFedexServiceType, setSelectedFedexServiceType] = useState("");
  const [fedexServiceMenuOpen, setFedexServiceMenuOpen] = useState(false);
  const [guestTaxEstimate, setGuestTaxEstimate] = useState<TaxEstimateResponse | null>(null);
  const [guestTaxLoading, setGuestTaxLoading] = useState(false);
  const [guestTaxError, setGuestTaxError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
    discountType: string;
    discountValue: number;
    freeShipping?: boolean;
    /** Percent off shipping for shipping coupons (100 = free shipping); 0 for product coupons. */
    shippingDiscountPercent?: number;
  } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponApplying, setCouponApplying] = useState(false);
  const lastFedexQuoteKeyRef = useRef("");
  const fedexRatesRunRef = useRef(0);
  /** Stable fingerprint so cart reload with same contents does not retrigger FedEx. */
  const cartFedexFingerprint = useMemo(
    () =>
      JSON.stringify(
        (cartItems as Array<Record<string, unknown>>).map((item) => ({
          id: item.id ?? item.cart_item_id,
          quantity: item.quantity,
          jobs: item.jobs,
          width: item.width ?? item.width_inches,
          height: item.height ?? item.height_inches,
          shipping_length: item.shipping_length ?? item.shippingLength,
          shipping_width: item.shipping_width ?? item.shippingWidth,
          shipping_height: item.shipping_height ?? item.shippingHeight,
          shipping_weight: item.shipping_weight ?? item.shippingWeight,
          hardware_template_id: item.hardware_template_id ?? item.hardwareTemplateId,
          hardware_shipping: item.hardware_shipping ?? item.hardwareShipping,
          shipping_box_rules: item.shipping_box_rules ?? item.shippingBoxRules,
          weight_per_sqft: item.weight_per_sqft ?? item.weightPerSqft,
          fixed_price_shipping_only: item.fixed_price_shipping_only ?? item.fixedPriceShippingOnly,
          pricing_snapshot: item.pricing_snapshot,
        }))
      ),
    [cartItems]
  );
  const loadCartFromApi = useCallback(async () => {
    const { items, summary } = await fetchCartItemsAndSummary();
    setCartItems(items);
    setOrderSummary(summary);
  }, []);

  const globalDefault = addresses.find((a) => a.is_default) ?? null;
  const billingAddress =
    globalDefault?.address_type === "billing"
      ? globalDefault
      : addresses.find((a) => a.address_type === "billing") ?? globalDefault ?? null;
  const shippingAddress =
    globalDefault?.address_type === "shipping"
      ? globalDefault
      : addresses.find((a) => a.address_type === "shipping") ?? globalDefault ?? billingAddress;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { items, summary } = await fetchCartItemsAndSummary();
      if (!cancelled) {
        setCartItems(items);
        setOrderSummary(summary);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onCartUpdated = () => {
      void loadCartFromApi();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadCartFromApi();
    };
    const onPageShow = (e: Event) => {
      if ("persisted" in e && (e as PageTransitionEvent).persisted) void loadCartFromApi();
    };
    window.addEventListener("cartUpdated", onCartUpdated);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("cartUpdated", onCartUpdated);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [loadCartFromApi]);

  useEffect(() => {
    let c = false;
    (async () => {
      try {
        const res = await shippingRatesAPI.get();
        if (!c && res?.rates) setShippingRates(res.rates);
        if (!c) {
          setFreeShippingPolicy({
            freeShippingEnabled: !!res?.freeShippingEnabled,
            freeShippingThreshold: Math.max(0, Number(res?.freeShippingThreshold) || 0),
          });
        }
      } catch {
        /* defaults used */
      }
    })();
    return () => {
      c = true;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated()) return;
    let cancelled = false;
    setAddressLoading(true);
    (async () => {
      try {
        const [addrRes, profileRes] = await Promise.all([
          addressesAPI.getAll() as Promise<{ addresses?: unknown[] }>,
          authAPI.getProfile().catch(() => null),
        ]);
        if (cancelled) return;
        const rawList = Array.isArray(addrRes?.addresses) ? addrRes.addresses : [];
        setAddresses(rawList.map((item) => normalizeAddress((item as Record<string, unknown>) || {})));
        if (profileRes && typeof profileRes === "object" && profileRes !== null) {
          const p = profileRes as { fullName?: string; full_name?: string; telephone?: string };
          setProfile({ fullName: p.fullName ?? p.full_name, telephone: p.telephone });
        }
      } catch {
        if (!cancelled) setAddresses([]);
      } finally {
        if (!cancelled) setAddressLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleBillingFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setBillingForm((prev) => ({ ...prev, [name]: value }));
  };

  const updateGuestShippingField = (name: keyof GuestAddressForm, value: string) => {
    setBillingForm((prev) => {
      const next = { ...prev, [name]: value };
      if (billingSameAsShipping) setGuestBillingToForm(next);
      return next;
    });
  };

  const updateGuestBillingToField = (name: keyof GuestAddressForm, value: string) => {
    setGuestBillingToForm((prev) => ({ ...prev, [name]: value }));
  };

  const onBillingSameAsShippingChange = (checked: boolean) => {
    setBillingSameAsShipping(checked);
    if (checked) setGuestBillingToForm({ ...billingForm });
  };

  const handleAddBillingAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billingForm.streetAddress.trim() || !billingForm.city.trim() || !billingForm.state.trim() || !billingForm.postcode.trim()) return;
    setSavingAddress(true);
    try {
      const res = await addressesAPI.create({
        streetAddress: billingForm.streetAddress.trim(),
        addressLine2: billingForm.addressLine2.trim() || undefined,
        city: billingForm.city.trim(),
        state: billingForm.state.trim(),
        postcode: billingForm.postcode.trim(),
        country: billingForm.country || "United States",
        addressType: "billing",
        isDefault: true,
      }) as { address?: Record<string, unknown> };
      if (res?.address) {
        setAddresses((prev) => [normalizeAddress(res.address!), ...prev]);
        setShowAddBilling(false);
        setBillingForm({ streetAddress: "", addressLine2: "", city: "", state: "", postcode: "", country: "United States" });
      }
    } finally {
      setSavingAddress(false);
    }
  };

  const saveGuestBilling = () => {
    setGuestSaveError(null);
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim());
    const addrOk = guestAddressComplete(billingForm);
    if (!emailOk || !addrOk) {
      setGuestSaveError("Enter a valid email and full address (street, city, state, ZIP) before saving.");
      return;
    }
    if (!billingSameAsShipping && !guestAddressComplete(guestBillingToForm)) {
      setGuestSaveError("Enter a valid billing address (street, city, state, ZIP), or check Same as shipping address.");
      return;
    }
    if (billingSameAsShipping) {
      setGuestBillingToForm({ ...billingForm });
    }
    setGuestBillingSaved(true);
  };

  const editGuestBilling = () => {
    setGuestBillingSaved(false);
    setGuestSaveError(null);
    setGuestTaxEstimate(null);
    setGuestTaxError(null);
    setGuestTaxLoading(false);
  };

  const stripePublishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";

  // Mount Stripe Payment Element when clientSecret is set (use single Stripe instance for elements + confirmPayment)
  useEffect(() => {
    if (!clientSecret || !paymentElementRef.current || !stripePublishableKey) return;
    let mounted = true;
    (async () => {
      try {
        const stripe = await loadStripe(stripePublishableKey);
        if (!stripe || !mounted || !paymentElementRef.current) return;
        stripeRef.current = stripe;
        const elements = stripe.elements({ clientSecret, appearance: { theme: "stripe" } });
        const paymentElement = elements.create("payment");
        paymentElement.mount(paymentElementRef.current);
        elementsRef.current = { elements, paymentElement };
      } catch (e) {
        console.error("Stripe mount error:", e);
        setError("Failed to load payment form");
      }
    })();
    return () => {
      mounted = false;
      stripeRef.current = null;
      if (elementsRef.current) {
        try {
          elementsRef.current.paymentElement.unmount();
        } catch {}
        elementsRef.current = null;
      }
    };
  }, [clientSecret, stripePublishableKey]);

  const subtotal = cartItems.reduce((sum, i) => sum + checkoutItemLineSubtotal(i), 0);
  const couponDiscount = roundMoney2(appliedCoupon?.discountAmount || 0);
  const shippingMode =
    cartItems.length > 0 && cartItems.every((i) => String(i.shippingMode || "").toLowerCase() === "store_pickup")
      ? "store_pickup"
      : "blind_drop_ship";
  const storePickupOrder = shippingMode === "store_pickup";
  const loggedInCheckout = isAuthenticated();
  const productSubtotal = clientSecret && orderSummary
    ? Number(orderSummary.subtotal)
    : roundMoney2(Math.max(0, (orderSummary?.subtotal ?? subtotal) - couponDiscount));
  const displaySubtotal = roundMoney2(productSubtotal + couponDiscount);
  const shipping = effectiveOrderShipping(
    mergedShippingFromCartItems(cartItems, shippingRates, storePickupOrder),
    productSubtotal,
    freeShippingPolicy,
    storePickupOrder
  );
  const shownSubtotal = productSubtotal;
  const checkoutRequiresFedexQuote = !loggedInCheckout && shippingMode !== "store_pickup" && cartItems.length > 0;
  const loggedInMissingFedexQuote =
    loggedInCheckout &&
    shippingMode !== "store_pickup" &&
    cartItems.length > 0 &&
    !cartShippableLinesAllFedexQuoted(cartItems);
  const selectedFedexRate =
    fedexRates.find((r) => r.serviceType === selectedFedexServiceType) || null;
  /** Free-shipping orders ship with the FedEx service that costs the shop least; the customer does not choose. */
  const freeShippingApplies = orderQualifiesForFreeShipping(productSubtotal, freeShippingPolicy, storePickupOrder);
  useEffect(() => {
    if (!freeShippingApplies || fedexRates.length === 0) return;
    const shopCost = (r: (typeof fedexRates)[number]) => Number(r.originalCharge ?? r.totalCharge) || 0;
    const cheapest = [...fedexRates].sort((a, b) => shopCost(a) - shopCost(b))[0];
    if (cheapest && cheapest.serviceType !== selectedFedexServiceType) {
      setSelectedFedexServiceType(cheapest.serviceType);
      setFedexServiceMenuOpen(false);
    }
  }, [freeShippingApplies, fedexRates, selectedFedexServiceType]);
  const guestEmailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim());
  const guestAddressOk =
    !!billingForm.streetAddress.trim() &&
    !!billingForm.city.trim() &&
    !!billingForm.state.trim() &&
    !!billingForm.postcode.trim();
  const guestCheckoutReady = guestEmailOk && guestAddressOk;
  const couponShippingPercent = Number(appliedCoupon?.shippingDiscountPercent) || 0;
  /** Amount a shipping coupon takes off a shipping price (same rounding as the server). */
  const couponShippingDiscountFor = (price: number) =>
    Math.min(roundMoney2(price), roundMoney2(price * (couponShippingPercent / 100)));
  /** Shipping price of the chosen service, before a shipping coupon takes its discount off. */
  const shippingBeforeCoupon = (() => {
    if (clientSecret && orderSummary) {
      return roundMoney2(orderSummary.shipping + (Number(orderSummary.couponShippingDiscountAmount) || 0));
    }
    if (!checkoutRequiresFedexQuote) return shipping;
    if (orderQualifiesForFreeShipping(productSubtotal, freeShippingPolicy, storePickupOrder)) return 0;
    return selectedFedexRate ? Number(selectedFedexRate.totalCharge) || 0 : 0;
  })();
  const couponShippingDiscount = (() => {
    if (clientSecret && orderSummary) return Number(orderSummary.couponShippingDiscountAmount) || 0;
    if (!couponShippingPercent || storePickupOrder) return 0;
    return couponShippingDiscountFor(shippingBeforeCoupon);
  })();
  const shownShipping = roundMoney2(Math.max(0, shippingBeforeCoupon - couponShippingDiscount));
  const shippingAmountPendingFedex =
    checkoutRequiresFedexQuote && !selectedFedexRate;
  const showFreeShippingCheckout =
    !shippingAmountPendingFedex &&
    shippingBeforeCoupon === 0 &&
    freeShippingPolicy.freeShippingEnabled;
  const guestTaxExpected = checkoutRequiresFedexQuote && !clientSecret;
  const guestTaxActive = guestTaxExpected && guestBillingSaved;
  const guestTaxPending =
    guestTaxExpected &&
    (!guestBillingSaved ||
      shippingAmountPendingFedex ||
      guestTaxLoading ||
      (!guestTaxEstimate && !guestTaxError));
  const shownTaxPercentage = guestTaxActive
    ? Number(guestTaxEstimate?.taxPercentage ?? 0)
    : Number(orderSummary?.taxPercentage ?? 0);
  const shownTax = guestTaxActive
    ? Number(guestTaxEstimate?.tax ?? 0)
    : roundMoney2((shownSubtotal + shownShipping) * (shownTaxPercentage / 100));
  const shownTotal = roundMoney2(shownSubtotal + shownShipping + shownTax);
  const checkoutProductionTimeDays = maxProductionTimeBusinessDays(
    cartItems as unknown as Array<Record<string, unknown>>
  );
  const shownFedexEta = checkoutRequiresFedexQuote
    ? fedexDeliveryEstimateWithProduction(
        selectedFedexRate,
        checkoutProductionTimeDays
      )
    : fedexEstimatedDeliveryFromCart(cartItems);

  const canProceedToPayment = loggedInCheckout ? !!billingAddress : guestCheckoutReady && guestBillingSaved;

  const destinationForFedex =
    shippingMode === "store_pickup"
      ? null
      : isAuthenticated()
        ? shippingAddress || billingAddress || null
        : {
            postcode: billingForm.postcode,
            state: billingForm.state,
            city: billingForm.city,
            country: billingForm.country,
          };

  const fedexDestinationReady = Boolean(
    destinationForFedex &&
      String(destinationForFedex.postcode || "").trim() &&
      String(destinationForFedex.city || "").trim() &&
      String(destinationForFedex.country || "").trim()
  );
  const fedexDestinationReadyEffective = loggedInCheckout
    ? fedexDestinationReady
    : fedexDestinationReady && guestBillingSaved;

  const fedexBlockingReason =
    checkoutRequiresFedexQuote && fedexDestinationReadyEffective
      ? fedexRatesLoading
        ? "loading"
        : fedexRatesError
          ? "error"
          : fedexRates.length === 0
            ? "empty"
            : null
      : null;
  const needsFedexToProceed =
    loggedInMissingFedexQuote ||
    (checkoutRequiresFedexQuote &&
      (!fedexDestinationReadyEffective ||
        (fedexDestinationReadyEffective && fedexBlockingReason !== null)));

  const fedexDepShipStreet =
    destinationForFedex && "street_address" in destinationForFedex
      ? String(destinationForFedex.street_address || "")
      : "";
  const fedexDepShipLine2 =
    destinationForFedex && "street_address" in destinationForFedex
      ? String(destinationForFedex.address_line2 ?? "")
      : "";

  useEffect(() => {
    const myRun = ++fedexRatesRunRef.current;
    let abortController: AbortController | null = null;

    const invalidateRun = () => {
      if (fedexRatesRunRef.current === myRun) {
        fedexRatesRunRef.current += 1;
      }
      abortController?.abort();
    };

    const resetFedexQuoteState = () => {
      lastFedexQuoteKeyRef.current = "";
      setFedexRates([]);
      setSelectedFedexServiceType("");
      setFedexServiceMenuOpen(false);
      setFedexRatesError(null);
      setFedexRatesLoading(false);
    };

    if (shippingMode === "store_pickup") {
      resetFedexQuoteState();
      return invalidateRun;
    }
    if (loggedInCheckout) {
      resetFedexQuoteState();
      return invalidateRun;
    }
    if (!fedexDestinationReadyEffective || cartItems.length === 0) {
      resetFedexQuoteState();
      return invalidateRun;
    }

    const fedexStreetLines: string[] = [];
    if (destinationForFedex && "street_address" in destinationForFedex) {
      const s1 = String(destinationForFedex.street_address || "").trim();
      const s2 = String(destinationForFedex.address_line2 || "").trim();
      if (s1) fedexStreetLines.push(s1);
      if (s2) fedexStreetLines.push(s2);
    } else if (!loggedInCheckout) {
      const s1 = billingForm.streetAddress.trim();
      const s2 = billingForm.addressLine2.trim();
      if (s1) fedexStreetLines.push(s1);
      if (s2) fedexStreetLines.push(s2);
    }

    const destination = {
      postalCode: String(destinationForFedex?.postcode || "").trim(),
      countryCode:
        String(destinationForFedex?.country || "US").trim().toLowerCase() === "united states"
          ? "US"
          : String(destinationForFedex?.country || "US").trim().toUpperCase(),
      stateOrProvinceCode: toUsStateCode(destinationForFedex?.state) || undefined,
      city: String(destinationForFedex?.city || "").trim(),
      ...(fedexStreetLines.length > 0 ? { streetLines: fedexStreetLines } : {}),
    };

    let packages: Array<{ weight: number; length: number; width: number; height: number }>;
    try {
      packages = buildFedexPackagesFromShippableCartItems(
        cartItems as unknown as Array<Record<string, unknown>>
      );
    } catch (error) {
      setFedexRates([]);
      setSelectedFedexServiceType("");
      setFedexServiceMenuOpen(false);
      setFedexRatesError(error instanceof Error ? error.message : "Shipping box is not configured for this size. Please contact admin.");
      setFedexRatesLoading(false);
      lastFedexQuoteKeyRef.current = "";
      return invalidateRun;
    }
    const quoteKey = JSON.stringify({ destination, packages });
    // Already have rates for this exact destination+packages — clear any stuck loading and skip refetch.
    if (lastFedexQuoteKeyRef.current === quoteKey && fedexRates.length > 0) {
      setFedexRatesLoading(false);
      return invalidateRun;
    }

    abortController = new AbortController();
    void (async () => {
      try {
        setFedexRatesLoading(true);
        setFedexRatesError(null);
        const res = await fedexAPI.getRates(destination, packages, { signal: abortController!.signal });
        if (fedexRatesRunRef.current !== myRun) return;
        const raw = Array.isArray(res?.rates) ? res.rates : [];
        const list = [...raw].sort((a, b) => (Number(a.totalCharge) || 0) - (Number(b.totalCharge) || 0));
        setFedexRates(list);
        lastFedexQuoteKeyRef.current = quoteKey;
        if (list.length > 0) {
          setSelectedFedexServiceType((prev) => {
            if (prev && list.some((r) => r.serviceType === prev)) return prev;
            return list[0].serviceType;
          });
        } else {
          setSelectedFedexServiceType("");
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (fedexRatesRunRef.current !== myRun) return;
        lastFedexQuoteKeyRef.current = "";
        setFedexRates([]);
        setSelectedFedexServiceType("");
        setFedexServiceMenuOpen(false);
        setFedexRatesError(e instanceof Error ? e.message : "Could not load FedEx rates");
      } finally {
        if (fedexRatesRunRef.current === myRun && !abortController?.signal.aborted) {
          setFedexRatesLoading(false);
        }
      }
    })();

    return () => {
      invalidateRun();
      // If this run is superseded before a newer fetch sets loading true, clear stuck spinner.
      setFedexRatesLoading(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- omit destinationForFedex object: guest branch is a new object each render; primitives + fedexDep* cover changes
  }, [
    shippingMode,
    loggedInCheckout,
    fedexDestinationReadyEffective,
    guestBillingSaved,
    cartFedexFingerprint,
    cartItems.length,
    billingForm.streetAddress,
    billingForm.addressLine2,
    destinationForFedex?.postcode,
    destinationForFedex?.country,
    destinationForFedex?.state,
    destinationForFedex?.city,
    fedexDepShipStreet,
    fedexDepShipLine2,
  ]);

  useEffect(() => {
    if (!guestTaxActive) {
      setGuestTaxEstimate(null);
      setGuestTaxError(null);
      setGuestTaxLoading(false);
      return;
    }
    if (!selectedFedexRate) {
      setGuestTaxEstimate(null);
      setGuestTaxError(null);
      setGuestTaxLoading(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        setGuestTaxLoading(true);
        setGuestTaxError(null);
        const res = await taxesAPI.estimate({
          subtotal: shownSubtotal,
          shipping: shownShipping,
          postalCode: billingForm.postcode.trim(),
        });
        if (!cancelled) setGuestTaxEstimate(res);
      } catch (e) {
        if (cancelled) return;
        setGuestTaxEstimate(null);
        setGuestTaxError(e instanceof Error ? e.message : "Could not calculate tax");
      } finally {
        if (!cancelled) setGuestTaxLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    guestTaxActive,
    selectedFedexRate,
    shownSubtotal,
    shownShipping,
    billingForm.postcode,
  ]);

  const applyCoupon = async () => {
    if (clientSecret) return;
    const code = couponInput.trim();
    if (!code) {
      setCouponError("Enter a coupon code.");
      return;
    }
    setCouponApplying(true);
    setCouponError(null);
    try {
      const original = roundMoney2(orderSummary?.subtotal ?? subtotal);
      const res = await couponsAPI.preview({ code, subtotal: original, shippingMode });
      setAppliedCoupon({
        code: res.code,
        discountAmount: Number(res.discountAmount) || 0,
        discountType: String(res.discountType || ""),
        discountValue: Number(res.discountValue) || 0,
        freeShipping: res.freeShipping === true,
        shippingDiscountPercent: Math.min(100, Math.max(0, Number(res.shippingDiscountPercent) || 0)),
      });
      setCouponInput(res.code);
    } catch (e) {
      setAppliedCoupon(null);
      setCouponError(e instanceof Error ? e.message : "This coupon could not be applied.");
    } finally {
      setCouponApplying(false);
    }
  };

  const removeCoupon = () => {
    if (clientSecret) return;
    setAppliedCoupon(null);
    setCouponError(null);
    setCouponInput("");
  };

  const handlePlaceOrder = async () => {
    if (!canProceedToPayment) return;
    if (loggedInMissingFedexQuote) {
      setError("Shipping was not calculated for one or more cart items. Please remove and add the product again from the product detail page.");
      return;
    }
    if (needsFedexToProceed) {
      if (!fedexDestinationReadyEffective) {
        setError(
          loggedInCheckout
            ? "Enter a complete address with postal code and country so FedEx rates can load."
            : "Save your shipping address so FedEx rates can load."
        );
        return;
      }
      if (fedexRatesLoading) {
        setError("Please wait for FedEx shipping options to load.");
        return;
      }
      if (fedexRatesError) {
        setError("FedEx rates could not be loaded. Fix the issue or try again before placing your order.");
        return;
      }
      setError("No FedEx services are available for this address. Check your postal code and country.");
      return;
    }
    if (checkoutRequiresFedexQuote && fedexRates.length > 0 && !selectedFedexRate) {
      setError("Please select a FedEx shipping service.");
      return;
    }
    if (!loggedInCheckout && !turnstileToken) {
      setError("Please wait for the security check to finish.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      if (checkoutRequiresFedexQuote && selectedFedexRate) {
        const selectedFedexDeliveryEstimate = fedexDeliveryEstimateWithProduction(
          selectedFedexRate,
          checkoutProductionTimeDays
        );
        const updates = cartItems
          .filter((item) => String(item.shippingMode || "").toLowerCase() !== "store_pickup")
          .map((item) =>
            cartAPI.update(String(item.id), {
              ...item,
              shippingService: selectedFedexRate.serviceType,
              shippingRateServiceName: selectedFedexRate.serviceName,
              shippingRateAmount: Number(selectedFedexRate.totalCharge) || 0,
              shippingRateCurrency: selectedFedexRate.currency || "USD",
              shippingRateEstimatedDelivery: selectedFedexDeliveryEstimate,
            })
        );
        if (updates.length > 0) {
          await Promise.all(updates);
        }
      }

      const freshItems = await fetchCartItemsFromApi();
      const items = freshItems as unknown as Record<string, unknown>[];
      const shipAddrId = shippingAddress?.id ?? billingAddress?.id;
      const billAddrId = billingAddress?.id ?? shippingAddress?.id;
      const res = loggedInCheckout
        ? await ordersAPI.createPaymentIntent(
            items,
            undefined,
            shipAddrId != null && billAddrId != null
              ? { shippingAddressId: Number(shipAddrId), billingAddressId: Number(billAddrId) }
              : undefined,
            appliedCoupon?.code
          )
        : await ordersAPI.createPaymentIntent(
            items,
            {
            email: guestEmail.trim(),
            fullName: guestFullName.trim() || undefined,
            phone: guestPhone.trim() || undefined,
            shippingAddress: guestAddressPayload(billingForm),
            billingAddress: guestAddressPayload(billingSameAsShipping ? billingForm : guestBillingToForm),
          },
            undefined,
            appliedCoupon?.code,
            turnstileToken ?? undefined
          ) as {
            orderId: number;
            orderNumber?: string;
            clientSecret: string | null;
            stripePaymentSkipped?: boolean;
            guestTrackingToken?: string;
            subtotal?: number;
            shipping?: number;
            taxAmount?: number;
            taxName?: string | null;
            taxPercentage?: number;
            total?: number;
            couponCode?: string | null;
            couponDiscountAmount?: number;
            couponShippingDiscountAmount?: number;
          };
      if (
        Number.isFinite(Number(res.subtotal)) &&
        Number.isFinite(Number(res.shipping)) &&
        Number.isFinite(Number(res.taxAmount)) &&
        Number.isFinite(Number(res.taxPercentage)) &&
        Number.isFinite(Number(res.total))
      ) {
        setOrderSummary({
          subtotal: Number(res.subtotal),
          shipping: Number(res.shipping),
          taxAmount: Number(res.taxAmount),
          taxName: res.taxName ?? null,
          taxPercentage: Number(res.taxPercentage),
          total: Number(res.total),
          couponCode: res.couponCode ?? appliedCoupon?.code ?? null,
          couponDiscountAmount: Number(res.couponDiscountAmount ?? appliedCoupon?.discountAmount ?? 0),
          couponShippingDiscountAmount: Number(res.couponShippingDiscountAmount ?? 0),
        });
      }
      const guestToken = !loggedInCheckout ? String(res.guestTrackingToken || "").trim() : "";
      if (!loggedInCheckout && guestToken) setGuestTrackingToken(guestToken);
      if (res.stripePaymentSkipped) {
        try {
          await cartAPI.clear();
        } catch {}
        localStorage.removeItem("cart");
        window.dispatchEvent(new Event("cartUpdated"));
        if (!loggedInCheckout && guestToken) {
          router.push(
            `/upload?placed=1&order=${res.orderId}&guestToken=${encodeURIComponent(guestToken)}`
          );
        } else {
          router.push(`/upload?placed=1&order=${res.orderId}`);
        }
        return;
      }
      if (!res.clientSecret) {
        setError("No payment session returned from server.");
        return;
      }
      if (!stripePublishableKey) {
        setError("Stripe is not configured. Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in your .env (and STRIPE_SECRET_KEY on the backend).");
        return;
      }
      setClientSecret(res.clientSecret);
      setOrderId(res.orderId);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to create payment");
    } finally {
      setCreating(false);
      // A token works once; if the guest cancels payment or retries, they need a fresh one.
      if (!loggedInCheckout) turnstileRef.current?.reset();
    }
  };

  const cancelPayment = () => {
    setClientSecret(null);
    setOrderId(null);
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientSecret || orderId == null) return;
    const stripe = stripeRef.current;
    if (!stripe || !elementsRef.current) {
      setError("Payment form not ready");
      return;
    }
    setProcessing(true);
    setError(null);
    try {
      const { error: err } = await stripe.confirmPayment({
        elements: elementsRef.current.elements,
        confirmParams: {
          return_url:
            !loggedInCheckout && guestTrackingToken
              ? `${typeof window !== "undefined" ? window.location.origin : ""}/upload?placed=1&order=${orderId}&guestToken=${encodeURIComponent(guestTrackingToken)}`
              : `${typeof window !== "undefined" ? window.location.origin : ""}/upload?placed=1&order=${orderId}`,
        },
      });
      if (err) setError(err.message || "Payment failed");
      else {
        try {
          await cartAPI.clear();
        } catch {}
        localStorage.removeItem("cart");
        window.dispatchEvent(new Event("cartUpdated"));
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Payment failed");
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <>
        <Navbar />
        <div className="min-h-screen bg-gray-50 pt-24 pb-16 flex items-center justify-center">
          <p className="text-gray-600">Loading...</p>
        </div>
        <Footer />
      </>
    );
  }

  if (cartItems.length === 0 && !clientSecret) {
    return (
      <>
        <Navbar />
        <div className="min-h-screen bg-gray-50 pt-24 pb-16 flex flex-col items-center justify-center gap-4">
          <p className="text-gray-600">Your cart is empty.</p>
          <Link href="/cart" className="text-blue-600 hover:underline">Back to Cart</Link>
        </div>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Navbar />
      <div className="min-h-screen bg-gray-50 pt-24 pb-16">
        <div className="max-w-3xl mx-auto px-4 py-6">
          <div className="flex items-center justify-center gap-2 sm:gap-4">
            <div className="flex items-center">
              <span className="flex items-center justify-center w-8 h-8 rounded-full bg-green-500 text-white text-sm">✓</span>
              <span className="ml-2 text-sm font-medium text-gray-700">Shopping Cart</span>
            </div>
            <div className="flex-1 h-0.5 max-w-[80px] sm:max-w-[120px] bg-blue-400" />
            <div className="flex items-center">
              <span className="flex items-center justify-center w-8 h-8 rounded-full bg-blue-500 text-white text-sm font-medium">2</span>
              <span className="ml-2 text-sm font-medium text-blue-600">Checkout</span>
            </div>
            <div className="flex-1 h-0.5 max-w-[80px] sm:max-w-[120px] bg-gray-200" />
            <div className="flex items-center">
              <span className="flex items-center justify-center w-8 h-8 rounded-full bg-gray-300 text-gray-500 text-sm font-medium">3</span>
              <span className="ml-2 text-sm font-medium text-gray-400">Upload</span>
            </div>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-6">Checkout</h1>

          <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
            <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div>
                <h2 className="text-lg font-bold text-gray-900 mb-4">Payment method</h2>
                <div
                  className="flex items-start gap-3 rounded-lg border-2 border-blue-500 bg-blue-50/80 p-3"
                  role="status"
                  aria-label="Payment method"
                >
                  <input type="radio" name="payment" checked disabled className="mt-1" aria-checked="true" />
                  <div className="flex-1">
                    <span className="font-medium text-gray-900">Pay with card</span>
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-lg font-bold text-gray-900">
                      {isAuthenticated() ? "Billing Address" : "Shipping Address"}
                    </h2>
                    {isAuthenticated() && billingAddress ? (
                      <Link
                        href="/address-book"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-2.5 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 hover:text-gray-900"
                        aria-label="Change billing address"
                      >
                        <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                        Change
                      </Link>
                    ) : !isAuthenticated() && guestBillingSaved ? (
                      <button
                        type="button"
                        onClick={editGuestBilling}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-2.5 py-1.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 hover:text-gray-900"
                        aria-label="Edit shipping address"
                      >
                        <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                        Change
                      </button>
                    ) : null}
                  </div>
                  {addressLoading ? (
                    <p className="text-gray-500 text-sm">Loading addresses...</p>
                  ) : !isAuthenticated() ? (
                    guestBillingSaved ? (
                      <div className="space-y-4">
                        <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 text-gray-800 text-sm">
                          <div className="space-y-1 border-b border-gray-200 pb-3">
                            {guestFullName.trim() ? <p className="font-medium">{guestFullName.trim()}</p> : null}
                            {guestPhone.trim() ? <p>Tel: {guestPhone.trim()}</p> : null}
                            <p>{guestEmail.trim()}</p>
                          </div>
                          <div className="space-y-1 pt-3">
                            <GuestAddressLines form={billingForm} />
                          </div>
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900 mb-3">Billing Address</h2>
                          <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 text-gray-800 text-sm space-y-1">
                            {billingSameAsShipping ? (
                              <p className="text-gray-500 italic mb-1">Same as shipping address</p>
                            ) : null}
                            <GuestAddressLines form={billingSameAsShipping ? billingForm : guestBillingToForm} />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-3">
                        <p className="text-sm text-gray-600">
                        Continue as guest: Enter contact and address details to view available shipping services.
                        </p>
                        <input
                          type="email"
                          placeholder="Email *"
                          value={guestEmail}
                          onChange={(e) => setGuestEmail(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
                          autoComplete="email"
                        />
                        <input
                          type="text"
                          placeholder="Full name (optional)"
                          value={guestFullName}
                          onChange={(e) => setGuestFullName(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
                          autoComplete="name"
                        />
                        <input
                          type="tel"
                          placeholder="Phone (optional)"
                          value={guestPhone}
                          onChange={(e) => setGuestPhone(e.target.value)}
                          className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
                          autoComplete="tel"
                        />
                        <GuestAddressFields form={billingForm} onChange={updateGuestShippingField} />
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="checkbox"
                            id="billingSameAsShipping"
                            checked={billingSameAsShipping}
                            onChange={(e) => onBillingSameAsShippingChange(e.target.checked)}
                            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <label htmlFor="billingSameAsShipping" className="text-sm font-medium text-gray-700">
                            Same as shipping address
                          </label>
                        </div>
                        {!billingSameAsShipping ? (
                          <div className="space-y-3 border-t border-gray-200 pt-3">
                            <h3 className="text-sm font-bold text-gray-900">Billing Address</h3>
                            <GuestAddressFields
                              form={guestBillingToForm}
                              onChange={updateGuestBillingToField}
                              autoCompletePrefix="billing"
                            />
                          </div>
                        ) : null}
                        {guestSaveError ? <p className="text-sm text-red-600">{guestSaveError}</p> : null}
                        <button
                          type="button"
                          onClick={saveGuestBilling}
                          className="w-full rounded-md bg-blue-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
                        >
                          Save address
                        </button>
                      </div>
                    )
                  ) : billingAddress && !showAddBilling ? (
                    <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 text-gray-800 text-sm space-y-1">
                      {profile?.fullName && <p className="font-medium">{profile.fullName}</p>}
                      <p>{billingAddress.street_address}</p>
                      {billingAddress.address_line2 && <p>{billingAddress.address_line2}</p>}
                      <p>{billingAddress.city}, {billingAddress.state} {billingAddress.postcode}</p>
                      <p>{billingAddress.country}</p>
                      {profile?.telephone && <p>Tel: {profile.telephone}</p>}
                    </div>
                  ) : showAddBilling ? (
                    <form onSubmit={handleAddBillingAddress} className="p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-3">
                      <input type="text" name="streetAddress" placeholder="Street address *" value={billingForm.streetAddress} onChange={handleBillingFormChange} className="w-full px-3 py-2 text-gray-500 border border-gray-400 rounded-md text-sm" required />
                      <input type="text" name="addressLine2" placeholder="Apartment, suite, etc. (optional)" value={billingForm.addressLine2} onChange={handleBillingFormChange} className="w-full px-3 py-2 text-gray-500 border border-gray-400 rounded-md text-sm" />
                      <div className="grid grid-cols-2 gap-2">
                        <input type="text" name="city" placeholder="City *" value={billingForm.city} onChange={handleBillingFormChange} className="w-full px-3 py-2 text-gray-500 border border-gray-400 rounded-md text-sm" required />
                        <select name="state" value={toUsStateCode(billingForm.state) || billingForm.state} onChange={handleBillingFormChange} className="w-full px-3 py-2 text-gray-500 border border-gray-400 rounded-md text-sm" required>
                          <option value="">State</option>
                          {US_STATE_CODES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <input type="text" name="postcode" placeholder="Postcode *" value={billingForm.postcode} onChange={handleBillingFormChange} className="w-full px-3 py-2 text-gray-500 border border-gray-400 rounded-md text-sm" required />
                      <input type="text" name="country" placeholder="Country" value={billingForm.country} onChange={handleBillingFormChange} className="w-full px-3 py-2 text-gray-500 border border-gray-400 rounded-md text-sm" />
                      <div className="flex gap-2">
                        <button type="submit" disabled={savingAddress} className="px-4 py-2 bg-blue-500 text-white text-sm rounded-md hover:bg-blue-700 disabled:opacity-70">Save address</button>
                        <button type="button" onClick={() => setShowAddBilling(false)} className="px-4 py-2 border border-gray-400 text-gray-800 rounded-md text-sm hover:bg-gray-200">Cancel</button>
                      </div>
                    </form>
                  ) : (
                    <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                      <p className="text-gray-600 text-sm mb-2">No billing address saved. Add one to continue.</p>
                      <button type="button" onClick={() => setShowAddBilling(true)} className="text-sm text-blue-500 hover:underline">Add billing address</button>
                    </div>
                  )}
                </div>
                {shippingMode !== "store_pickup" && isAuthenticated() && (
                  <div>
                    <h2 className="text-lg font-bold text-gray-700 mb-3">Shipping Address</h2>
                    {addressLoading ? (
                      <p className="text-gray-500 text-sm">Loading...</p>
                    ) : !isAuthenticated() ? (
                      guestBillingSaved ? (
                        <>
                          <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 text-gray-800 text-sm space-y-1">
                            <p className="text-gray-500 italic mb-1">Same as billing</p>
                            <p>{billingForm.streetAddress.trim()}</p>
                            {billingForm.addressLine2.trim() ? <p>{billingForm.addressLine2.trim()}</p> : null}
                            <p>
                              {billingForm.city.trim()}, {billingForm.state.trim()} {billingForm.postcode.trim()}
                            </p>
                            <p>{billingForm.country.trim() || "United States"}</p>
                          </div>
                          <button
                            type="button"
                            onClick={editGuestBilling}
                            className="mt-2 text-sm text-gray-600 hover:text-gray-700"
                          >
                            Change
                          </button>
                        </>
                      ) : (
                        <p className="text-gray-500 text-sm">
                          Enter and save your billing address above. We ship to the same address.
                        </p>
                      )
                    ) : shippingAddress ? (
                      <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 text-gray-800 text-sm space-y-1">
                        {shippingAddress.id === billingAddress?.id && <p className="text-gray-500 italic mb-1">Same as billing</p>}
                        <p>{shippingAddress.street_address}</p>
                        {shippingAddress.address_line2 && <p>{shippingAddress.address_line2}</p>}
                        <p>{shippingAddress.city}, {shippingAddress.state} {shippingAddress.postcode}</p>
                        <p>{shippingAddress.country}</p>
                      </div>
                    ) : (
                      <p className="text-gray-500 text-sm">Same as billing (add a billing address above).</p>
                    )}
                    {isAuthenticated() && shippingAddress && (
                      <Link href="/address-book" className="text-sm text-gray-600 hover:text-gray-700 mt-1 inline-block">Change</Link>
                    )}
                  </div>
                )}
              </div>

              <div>
                <h2 className="text-lg font-bold text-gray-900 mb-4">Order Summary</h2>
                <div className="mb-4 space-y-3 border-b border-gray-200 pb-4">
                  {cartItems.map((item, idx) => {
                    const name = item.productName ?? item.product_name ?? "Product";
                    const hideCustomerSize = hidesCustomerSizeCheckoutItem(item);
                    const w = Number(item.width ?? 0);
                    const h = Number(item.height ?? 0);
                    const pl =
                      typeof item.print_size_label === "string" ? item.print_size_label.trim() : "";
                    const sizeLine =
                      pl || (w > 0 && h > 0) ? (pl || `${w}" × ${h}"`) : "—";
                    const lineSub = checkoutItemLineSubtotal(item);
                    return (
                      <div
                        key={String(item.id ?? idx)}
                        className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 pb-3 last:border-0 last:pb-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-gray-900">{name}</p>
                          {!hideCustomerSize && (
                            <p className="text-sm text-gray-600">
                              Size: <span className="tabular-nums text-gray-800">{sizeLine}</span>
                            </p>
                          )}
                        </div>
                        <p className="shrink-0 text-sm font-semibold tabular-nums text-gray-900">
                          ${lineSub.toFixed(2)}
                        </p>
                      </div>
                    );
                  })}
                </div>
                {!clientSecret ? (
                  <div className="mb-4">
                    {appliedCoupon ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm">
                        <p className="min-w-0 text-emerald-800">
                          <span className="font-medium">Coupon applied</span>
                          {" · "}
                          <span className="font-semibold font-mono">{appliedCoupon.code}</span>
                        </p>
                        <button
                          type="button"
                          onClick={removeCoupon}
                          className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <div className="flex overflow-hidden rounded-lg border border-gray-300 bg-white shadow-sm focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
                        <div className="relative min-w-0 flex-1">
                          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-400" aria-hidden>
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
                            </svg>
                          </span>
                          <input
                            type="text"
                            value={couponInput}
                            onChange={(e) => {
                              setCouponInput(e.target.value.toUpperCase());
                              setCouponError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void applyCoupon();
                              }
                            }}
                            placeholder="Coupon code"
                            className="w-full border-0 bg-transparent py-2.5 pl-10 pr-3 text-sm font-medium uppercase tracking-wide text-gray-900 placeholder:font-normal placeholder:tracking-normal placeholder:normal-case placeholder:text-gray-400 focus:outline-none focus:ring-0"
                            autoComplete="off"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void applyCoupon()}
                          disabled={couponApplying || !couponInput.trim()}
                          className="shrink-0 bg-blue-500 px-4 text-sm font-semibold text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:bg-blue-300"
                        >
                          {couponApplying ? "Applying…" : "Apply"}
                        </button>
                      </div>
                    )}
                    {couponError ? <p className="mt-1.5 text-xs text-rose-600">{couponError}</p> : null}
                  </div>
                ) : null}
                <div className="space-y-2 mb-4">
                  <div className="flex justify-between text-gray-700">
                    <span>Subtotal:</span>
                    <span>${displaySubtotal.toFixed(2)}</span>
                  </div>
                  {couponDiscount > 0 ? (
                    <div className="flex justify-between text-emerald-700">
                      <span>
                        Coupon
                        {appliedCoupon?.code ? (
                          <span className="font-semibold font-mono text-[13px]"> ({couponOfferLabel(appliedCoupon)})</span>
                        ) : null}
                        :
                      </span>
                      <span>-${couponDiscount.toFixed(2)}</span>
                    </div>
                  ) : null}
                  {checkoutRequiresFedexQuote && (
                    <div className="rounded-md border border-gray-200 bg-gray-50 p-3 text-sm">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="font-medium text-gray-700">
                          {freeShippingApplies ? "Shipping" : "Shipping Service"}
                        </span>
                        {fedexRatesLoading ? (
                          <span className="w-20 shrink-0" aria-hidden>
                            <span className="sr-only">Loading shipping services</span>
                            <span className="pdp-fedex-rates-indeterminate-track">
                              <span className="pdp-fedex-rates-indeterminate-bar" />
                            </span>
                          </span>
                        ) : null}
                      </div>
                      {fedexRatesError ? (
                        <p className="mb-2 text-xs text-rose-600">{fedexRatesError}</p>
                      ) : null}
                      {fedexRates.length > 0 && freeShippingApplies ? (
                        <p className="text-sm text-emerald-700">Your order qualifies for free shipping.</p>
                      ) : fedexRates.length > 0 ? (
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setFedexServiceMenuOpen((open) => !open)}
                            className="flex w-full items-center justify-between gap-3 rounded-md border border-gray-300 bg-white px-3 py-2 text-left text-sm text-gray-800 shadow-sm transition hover:border-gray-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                            aria-haspopup="listbox"
                            aria-expanded={fedexServiceMenuOpen}
                          >
                            <span className="min-w-0 truncate">
                              {selectedFedexRate?.serviceName || fedexRates[0]?.serviceName || "Select service"}
                            </span>
                            <svg className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${fedexServiceMenuOpen ? "rotate-180" : ""}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden>
                              <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                            </svg>
                          </button>
                          {fedexServiceMenuOpen ? (
                            <div className="absolute z-30 mt-2 max-h-64 w-full overflow-y-auto rounded-md border border-gray-200 bg-white p-1 shadow-lg" role="listbox">
                              {fedexRates.map((r) => {
                                const active = r.serviceType === selectedFedexServiceType;
                                return (
                                  <button
                                    key={r.serviceType}
                                    type="button"
                                    role="option"
                                    aria-selected={active}
                                    onClick={() => {
                                      setSelectedFedexServiceType(r.serviceType);
                                      setFedexServiceMenuOpen(false);
                                    }}
                                    className={`flex w-full items-center justify-between gap-3 rounded px-3 py-2 text-left text-sm transition ${
                                      active
                                        ? "bg-blue-50 text-blue-700"
                                        : "text-gray-700 hover:bg-gray-50 hover:text-gray-950"
                                    }`}
                                  >
                                    <span className="min-w-0">
                                      <span className="block truncate">{r.serviceName}</span>
                                      {shippingTierHint(r) ? (
                                        <span className="block truncate text-xs text-gray-500">{shippingTierHint(r)}</span>
                                      ) : null}
                                    </span>
                                    {couponShippingPercent > 0 ? (
                                      <span className="shrink-0 text-right text-xs font-medium tabular-nums">
                                        <span className="block text-gray-400 line-through">
                                          ${Number(r.totalCharge || 0).toFixed(2)}
                                        </span>
                                        <span className="block text-emerald-700">
                                          {couponShippingPercent >= 100
                                            ? "Free"
                                            : `$${roundMoney2(
                                                Number(r.totalCharge || 0) - couponShippingDiscountFor(Number(r.totalCharge || 0))
                                              ).toFixed(2)}`}
                                        </span>
                                      </span>
                                    ) : (
                                      // The admin's shipping discount is already in totalCharge; it is not shown to customers.
                                      <span className="shrink-0 text-right text-xs font-medium tabular-nums">
                                        <span className="block">${Number(r.totalCharge || 0).toFixed(2)}</span>
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-xs text-gray-500">
                          {fedexRatesLoading && fedexDestinationReadyEffective
                            ? "Loading shipping services..."
                            : "Enter a valid shipping address to view available services."}
                        </p>
                      )}
                      {shownFedexEta ? (
                        <div className="mt-4 border-t border-gray-200 pt-3 text-sm text-gray-800">
                          <span className="font-medium text-gray-700">Estimate Delivery:</span>{" "}
                          <span className="font-semibold text-gray-900">{shownFedexEta}</span>
                        </div>
                      ) : null}
                    </div>
                  )}
                  {shippingMode !== "store_pickup" && (
                    <div className="flex justify-between text-gray-700 items-baseline gap-2">
                      <span>Shipping:</span>
                      <span className="font-medium text-right">
                        {shippingAmountPendingFedex ? (
                          <span className="text-xs font-normal text-amber-700">Pending</span>
                        ) : showFreeShippingCheckout ? (
                          <span className="text-emerald-700">Free Shipping</span>
                        ) : (
                          <span className="text-gray-900">${shippingBeforeCoupon.toFixed(2)}</span>
                        )}
                      </span>
                    </div>
                  )}
                  {couponShippingDiscount > 0 && !shippingAmountPendingFedex ? (
                    <div className="flex justify-between text-emerald-700">
                      <span>
                        Coupon
                        {appliedCoupon?.code ? (
                          <span className="font-semibold font-mono text-[13px]"> ({couponOfferLabel(appliedCoupon)})</span>
                        ) : null}
                        :
                      </span>
                      <span>-${couponShippingDiscount.toFixed(2)}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between text-gray-700">
                    <span>Tax ({shownTaxPercentage.toFixed(2)}%):</span>
                    <span>
                      {guestTaxPending ? (
                        <span className="text-xs font-normal text-amber-700">Pending</span>
                      ) : (
                        `$${shownTax.toFixed(2)}`
                      )}
                    </span>
                  </div>
                  {guestTaxError ? <p className="text-xs text-rose-600">{guestTaxError}</p> : null}
                </div>
                <div className="border-t border-gray-300 pt-3 mb-4">
                  <div className="flex justify-between text-xl font-bold text-gray-700">
                    <span>Total:</span>
                    <span>${shownTotal.toFixed(2)}</span>
                  </div>
                </div>

                {clientSecret && orderId != null ? (
                  <form onSubmit={handlePaySubmit} className="space-y-4">
                    <div ref={paymentElementRef} className="min-h-[200px]" />
                    {error && <p className="text-sm text-red-600">{error}</p>}
                    <div className="flex gap-3">
                      <button
                        type="submit"
                        disabled={processing}
                        className="flex-1 bg-blue-500 hover:bg-blue-600 disabled:bg-blue-300 text-white font-medium py-3 px-6 rounded-lg transition-colors"
                      >
                        {processing ? "Processing…" : `Pay $${shownTotal.toFixed(2)}`}
                      </button>
                      <button type="button" onClick={cancelPayment} className="px-4 py-3 border border-gray-300 rounded-lg hover:bg-gray-50">
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    {!canProceedToPayment && isAuthenticated() && (
                      <p className="text-amber-700 text-sm mb-3 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                        Please add a billing address above before placing your order.
                      </p>
                    )}
                    {!canProceedToPayment && !isAuthenticated() && (
                      <p className="text-amber-700 text-sm mb-3 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                        {guestCheckoutReady && !guestBillingSaved
                          ? "Click Save address above to continue."
                          : "Enter a valid email and shipping address to continue."}
                      </p>
                    )}
                    {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
                    {!loggedInCheckout && (
                      <Turnstile
                        ref={turnstileRef}
                        action="guest-checkout"
                        onToken={setTurnstileToken}
                        className="mb-3"
                        scale={0.92}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => void handlePlaceOrder()}
                      disabled={
                        creating ||
                        !canProceedToPayment ||
                        (checkoutRequiresFedexQuote && needsFedexToProceed) ||
                        (!loggedInCheckout && !turnstileToken)
                      }
                      className="w-full bg-blue-500 hover:bg-blue-600 disabled:bg-blue-300 disabled:cursor-not-allowed text-white font-medium py-3 px-6 rounded-lg transition-colors"
                    >
                      {creating ? "Creating order…" : "Place Your Order"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <Footer />
    </>
  );
}
