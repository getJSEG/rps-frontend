"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ordersAPI, cartAPI } from "../../utils/api";
import {
  OrderLineArtworkDownloadCell,
  OrderLineThumbnail,
} from "./orders/OrderLineArtworkControls";
import { isAuthenticated } from "../../utils/roles";
import {
  canCancelOrderItem,
  canShowItemCancelColumn,
  canonicalOrderStatus,
  customerOrderProgressFirstStepLabel,
  customerOrderProgressKind,
  customerOrderStatusDescription,
  customerOrderStatusTitle,
  isRefundLikeStatus,
  withItemStatuses,
} from "../../utils/orderStatuses";
import { couponOfferLabel } from "../../utils/couponLabel";

const LIST_LIMIT = 15;

type GuestAddr = {
  street_address?: string;
  address_line2?: string | null;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
};

type GuestCheckout = {
  email?: string;
  fullName?: string | null;
  phone?: string | null;
  shippingAddress?: GuestAddr;
  billingAddress?: GuestAddr;
};

type OrderItem = {
  id?: number | null;
  product_id?: number | null;
  product_name?: string | null;
  job_name?: string | null;
  quantity?: number | null;
  unit_price?: number | string | null;
  total_price?: number | string | null;
  /** Per-line fulfillment status (same values as order status). */
  status?: string | null;
  refund_amount?: number | string | null;
  image_url?: string | null;
  width_inches?: number | string | null;
  height_inches?: number | string | null;
  customer_artwork_url?: string | null;
  selection_mode?: "graphic_only" | "graphic_frame" | null;
  graphic_scenario_enabled?: boolean | null;
  purchase_option_key?: string | null;
  purchase_option_label?: string | null;
  selected_modifiers?: Array<{
    group_key?: string | null;
    group_name?: string | null;
    option_value?: string | null;
    option_label?: string | null;
    price_adjustment?: number | string | null;
  }> | null;
  selectedModifiers?: Array<{
    group_key?: string | null;
    group_name?: string | null;
    option_value?: string | null;
    option_label?: string | null;
    price_adjustment?: number | string | null;
  }> | null;
};

function lineGraphicSelectionLabel(item: OrderItem): string | null {
  const purchaseLabel = String(item.purchase_option_label || "").trim();
  if (purchaseLabel) return purchaseLabel;
  const mode = String(item.selection_mode || "").trim().toLowerCase();
  if (mode === "graphic_only") return "Graphic";
  if (mode === "graphic_frame") return "Graphic + Frame";
  return null;
}

type OrderRow = {
  id: number;
  order_number?: string | null;
  total_amount?: number | string | null;
  status?: string | null;
  payment_status?: string | null;
  payment_method?: string | null;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  items?: OrderItem[] | null;
  guest_checkout?: GuestCheckout | string | null;
  shipping_street_address?: string | null;
  shipping_address_line2?: string | null;
  shipping_city?: string | null;
  shipping_state?: string | null;
  shipping_postcode?: string | null;
  shipping_country?: string | null;
  billing_street_address?: string | null;
  billing_address_line2?: string | null;
  billing_city?: string | null;
  billing_state?: string | null;
  billing_postcode?: string | null;
  billing_country?: string | null;
  shipping_method?: string | null;
  shipping_charge?: number | string | null;
  shipping_estimated_delivery?: string | null;
  shipping_mode?: string | null;
  subtotal_amount?: number | string | null;
  tax_name?: string | null;
  tax_percentage?: number | string | null;
  tax_amount?: number | string | null;
  coupon_code?: string | null;
  coupon_discount_amount?: number | string | null;
  coupon_discount_type?: string | null;
  coupon_discount_value?: number | string | null;
  coupon_shipping_discount_amount?: number | string | null;
  refund_amount?: number | string | null;
  refunded_at?: string | null;
  order_tracking_id?: string | null;
  carrier?: string | null;
  carrier_service_type?: string | null;
  shipment_status?: string | null;
  shipment_last_event?: unknown;
  shipment_updated_at?: string | null;
  shipping_label_url?: string | null;
};

function parseGuestCheckout(raw: OrderRow["guest_checkout"]): GuestCheckout | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw as GuestCheckout;
  try {
    return JSON.parse(String(raw)) as GuestCheckout;
  } catch {
    return null;
  }
}

function normalizeItems(raw: unknown): OrderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x) => x && typeof x === "object" && x != null && (x as OrderItem).id != null);
}

function formatMoney(v: number | string | null | undefined): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  return n.toFixed(2);
}

/** Show W×H when both dimensions are valid positive numbers (from product detail). */
function formatLineSizeInches(w: unknown, h: unknown): string | null {
  const nw = w != null && w !== "" ? Number(w) : NaN;
  const nh = h != null && h !== "" ? Number(h) : NaN;
  if (!Number.isFinite(nw) || !Number.isFinite(nh) || nw <= 0 || nh <= 0) return null;
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ""));
  return `${fmt(nw)}" × ${fmt(nh)}"`;
}

function formatStatus(status: string | null | undefined): string {
  if (!status) return "Unknown";
  return customerOrderStatusTitle(status);
}

function formatPaymentMethod(method: string | null | undefined): string {
  if (!method) return "—";
  const m = method.toLowerCase();
  if (m === "stripe") return "Card (Stripe)";
  if (m === "manual") return "Manual / test checkout";
  return formatStatus(method);
}

function lineSelectedModifiers(item: OrderItem): Array<{
  group_name: string;
  option_label: string;
}> {
  const raw =
    (Array.isArray(item.selected_modifiers) && item.selected_modifiers) ||
    (Array.isArray(item.selectedModifiers) && item.selectedModifiers) ||
    [];
  return raw
    .map((m) => ({
      group_name: String(m?.group_name || m?.group_key || "").trim(),
      option_label: String(m?.option_label || m?.option_value || "").trim(),
    }))
    .filter((m) => m.group_name && m.option_label);
}

function statusBadgeClass(status: string | null | undefined): string {
  const c = canonicalOrderStatus(status);
  if (c === "completed") return "bg-emerald-100 text-emerald-800";
  if (c === "shipped") return "bg-violet-100 text-violet-800";
  if (c === "printing" || c === "trimming" || c === "reprint" || c === "processing") return "bg-blue-100 text-blue-800";
  if (
    c === "pending_payment" ||
    c === "awaiting_artwork" ||
    c === "awaiting_customer_approval"
  )
    return "bg-amber-100 text-amber-900";
  if (c === "on_hold" || c === "cancelled") return "bg-orange-100 text-orange-900";
  if (c === "awaiting_refund" || c === "refunded" || c === "cancellation_requested") return "bg-red-100 text-red-800";
  return "bg-slate-100 text-slate-800";
}

function shippingLines(order: OrderRow): string[] {
  const mode = String(order.shipping_mode || "").toLowerCase();
  if (mode === "store_pickup" || mode === "store-pickup") {
    const gc = parseGuestCheckout(order.guest_checkout);
    const sa = gc?.shippingAddress;
    if (sa?.street_address) {
      return [
        sa.street_address,
        sa.address_line2 || undefined,
        [sa.city, sa.state, sa.postcode].filter(Boolean).join(", "),
        sa.country || undefined,
      ].filter(Boolean) as string[];
    }
  }
  if (order.shipping_street_address) {
    const lines = [
      order.shipping_street_address,
      order.shipping_address_line2 || undefined,
      [order.shipping_city, order.shipping_state, order.shipping_postcode].filter(Boolean).join(", "),
      order.shipping_country || undefined,
    ].filter(Boolean) as string[];
    return lines;
  }
  const gc = parseGuestCheckout(order.guest_checkout);
  const sa = gc?.shippingAddress;
  if (sa?.street_address) {
    return [
      sa.street_address,
      sa.address_line2 || undefined,
      [sa.city, sa.state, sa.postcode].filter(Boolean).join(", "),
      sa.country || undefined,
    ].filter(Boolean) as string[];
  }
  return [];
}

function billingLines(order: OrderRow): string[] {
  if (order.billing_street_address) {
    return [
      order.billing_street_address,
      order.billing_address_line2 || undefined,
      [order.billing_city, order.billing_state, order.billing_postcode].filter(Boolean).join(", "),
      order.billing_country || undefined,
    ].filter(Boolean) as string[];
  }
  const gc = parseGuestCheckout(order.guest_checkout);
  const ba = gc?.billingAddress;
  if (ba?.street_address) {
    return [
      ba.street_address,
      ba.address_line2 || undefined,
      [ba.city, ba.state, ba.postcode].filter(Boolean).join(", "),
      ba.country || undefined,
    ].filter(Boolean) as string[];
  }
  return [];
}

function contactLines(order: OrderRow): string[] {
  const gc = parseGuestCheckout(order.guest_checkout);
  const lines: string[] = [];
  if (gc?.fullName) lines.push(gc.fullName);
  if (gc?.email) lines.push(gc.email);
  if (gc?.phone) lines.push(gc.phone);
  return lines;
}

function OrderProgressBar({ status }: { status: string | null | undefined }) {
  const kind = customerOrderProgressKind(status);
  if (kind === "cancelled") {
    return null;
  }
  const canonical = canonicalOrderStatus(status);
  const firstLabel = customerOrderProgressFirstStepLabel(status);
  const secondLabel = canonical === "processing" ? "Processing" : canonical === "reprint" ? "Reprint" : "Printing";
  const steps = [
    { label: firstLabel, min: 1 },
    { label: secondLabel, min: 2 },
    { label: "Trimming", min: 3 },
    { label: "Shipped", min: 4 },
    { label: "Completed", min: 5 },
  ];
  const stage = kind === "awaiting_payment" ? 0 : kind.stage;
  if (kind === "awaiting_payment") {
    return (
      <div>
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-md px-3 py-2 mb-3">
          Awaiting payment confirmation. This usually updates within a few moments after you pay.
        </p>
        <div className="flex flex-wrap gap-2 sm:gap-0 sm:justify-between opacity-60">
          {steps.map((step, i) => (
            <div key={`step-${i}`} className="flex items-center gap-2 flex-1 min-w-[4.5rem]">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold bg-gray-200 text-gray-500">
                {i + 1}
              </div>
              <span className="text-xs sm:text-sm text-gray-500">{step.label}</span>
              {i < steps.length - 1 && (
                <div className="hidden sm:block flex-1 h-0.5 mx-1 bg-gray-200 min-w-[8px]" aria-hidden />
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="flex flex-wrap gap-2 sm:gap-0 sm:justify-between">
        {steps.map((step, i) => {
          const active = stage >= step.min;
          return (
            <div key={`step-${i}`} className="flex items-center gap-2 flex-1 min-w-[4.5rem]">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  active ? "bg-[#0B6BCB] text-white" : "bg-gray-200 text-gray-500"
                }`}
              >
                {i + 1}
              </div>
              <span className={`text-xs sm:text-sm ${active ? "text-gray-900 font-medium" : "text-gray-500"}`}>
                {step.label}
              </span>
              {i < steps.length - 1 && (
                <div className="hidden sm:block flex-1 h-0.5 mx-1 bg-gray-200 min-w-[8px]" aria-hidden />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AddressBlock({ title, lines }: { title: string; lines: string[] }) {
  if (lines.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50/80 p-3">
        <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">{title}</h4>
        <p className="text-sm text-gray-500">Not on file for this order</p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50/50 p-3">
      <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">{title}</h4>
      <div className="text-sm text-gray-800 space-y-0.5">
        {lines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
    </div>
  );
}

// Kept for the commented FedEx tracking link below.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function fedexPublicTrackUrl(tracking: string): string {
  return `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(String(tracking).trim())}`;
}

function fedexShipmentLastLine(ev: unknown): string {
  if (ev == null) return "";
  if (typeof ev === "string") return ev.trim();
  if (typeof ev !== "object") return "";
  const o = ev as Record<string, unknown>;
  const parts = [o.eventDescription, o.exceptionDescription, o.derivedStatus, o.scanLocation]
    .map((x) => (x != null ? String(x).trim() : ""))
    .filter(Boolean);
  return parts[0] || "";
}

function matchesFilter(order: OrderRow, filterOption: string): boolean {
  if (filterOption === "All") return true;
  const raw = (order.status || "").toLowerCase().replace(/\s+/g, "_");
  const c = canonicalOrderStatus(order.status);
  if (filterOption === "Pre-production") {
    return (
      raw === "pending_payment" ||
      c === "awaiting_artwork" ||
      c === "on_hold" ||
      c === "awaiting_customer_approval"
    );
  }
  if (filterOption === "Production") {
    return c === "printing" || c === "trimming" || c === "reprint";
  }
  if (filterOption === "Shipped") return c === "shipped";
  if (filterOption === "Complete") return c === "completed";
  if (filterOption === "Refund") return isRefundLikeStatus(order.status);
  return true;
}

function matchesSearch(order: OrderRow, q: string): boolean {
  if (!q.trim()) return true;
  const n = q.trim().toLowerCase();
  const num = String(order.id);
  const on = (order.order_number || "").toLowerCase();
  const date = order.created_at ? new Date(order.created_at).toLocaleDateString().toLowerCase() : "";
  const total = String(order.total_amount ?? "");
  if (num.includes(n) || on.includes(n) || date.includes(n) || total.includes(n)) return true;
  const items = normalizeItems(order.items);
  return items.some(
    (it) =>
      (it.product_name || "").toLowerCase().includes(n) ||
      (it.job_name || "").toLowerCase().includes(n)
  );
}

function canRequestCancellationStatus(status: string | null | undefined): boolean {
  const c = canonicalOrderStatus(status);
  if (!c) return false;
  return c === "processing" || c === "awaiting_artwork";
}

export default function Orders() {
  const searchParams = useSearchParams();
  const [filterOption, setFilterOption] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [expandedModifierLines, setExpandedModifierLines] = useState<Record<string, boolean>>({});
  const [requestingCancellationId, setRequestingCancellationId] = useState<number | null>(null);
  const [confirmCancellationId, setConfirmCancellationId] = useState<number | null>(null);
  const [requestingItemCancelKey, setRequestingItemCancelKey] = useState<string | null>(null);
  const [confirmItemCancel, setConfirmItemCancel] = useState<{
    orderId: number;
    itemId: number;
  } | null>(null);

  useEffect(() => {
    setLoggedIn(isAuthenticated());
    setAuthReady(true);
  }, []);

  const placed = searchParams.get("placed") === "1";
  const placedOrderId = searchParams.get("order");
  const redirectStatus = (searchParams.get("redirect_status") || "").toLowerCase();
  const paymentIntentId = searchParams.get("payment_intent");

  useEffect(() => {
    if (!placed || !placedOrderId) return;
    (async () => {
      try {
        await cartAPI.clear();
      } catch {}
      try {
        localStorage.removeItem("cart");
        window.dispatchEvent(new Event("cartUpdated"));
      } catch {}
    })();
  }, [placed, placedOrderId]);

  useEffect(() => {
    if (!placed || !placedOrderId) return;
    if (redirectStatus !== "succeeded") return;
    if (!paymentIntentId) return;
    const orderIdNum = Number(placedOrderId);
    if (!Number.isFinite(orderIdNum) || orderIdNum <= 0) return;
    const key = `stripe-confirmed-${orderIdNum}-${paymentIntentId}`;
    if (typeof window !== "undefined" && sessionStorage.getItem(key)) return;

    (async () => {
      try {
        await ordersAPI.confirmStripePayment(orderIdNum, paymentIntentId);
        if (typeof window !== "undefined") sessionStorage.setItem(key, "1");
      } catch {
        // Webhook may still update order shortly; keep UI usable even if fallback call fails.
      }
    })();
  }, [placed, placedOrderId, redirectStatus, paymentIntentId]);

  useEffect(() => {
    if (placedOrderId && authReady && loggedIn) {
      const id = parseInt(placedOrderId, 10);
      if (!Number.isNaN(id)) {
        setExpanded((prev) => ({ ...prev, [id]: true }));
      }
    }
  }, [placedOrderId, authReady, loggedIn]);

  const loadOrders = useCallback(async () => {
    if (!loggedIn) {
      setLoading(false);
      setOrders([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = (await ordersAPI.getAll({ limit: LIST_LIMIT, page: 1 })) as { orders?: OrderRow[] };
      const list = Array.isArray(res?.orders) ? res.orders : [];
      setOrders(list);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not load orders");
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [loggedIn]);

  useEffect(() => {
    if (!authReady) return;
    void loadOrders();
  }, [authReady, loadOrders]);

  const isApiOfflineError = Boolean(
    error &&
      (error.includes("Cannot connect to the API") ||
        error.toLowerCase().includes("failed to fetch") ||
        error.toLowerCase().includes("network"))
  );

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => matchesFilter(o, filterOption) && matchesSearch(o, searchQuery));
  }, [orders, filterOption, searchQuery]);

  const toggleExpanded = (id: number) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleModifierLine = (lineKey: string) => {
    setExpandedModifierLines((prev) => ({ ...prev, [lineKey]: !prev[lineKey] }));
  };

  const requestCancellation = async (orderId: number) => {
    try {
      setRequestingCancellationId(orderId);
      const response = await ordersAPI.requestCancellation(String(orderId));
      const nextStatus = String(response?.order?.status || "cancellation_requested");
      setOrders((prev) =>
        prev.map((row) =>
          row.id === orderId
            ? {
                ...row,
                status: nextStatus,
                items: Array.isArray(row.items) ? withItemStatuses(row.items, response?.items) : row.items,
              }
            : row
        )
      );
      setConfirmCancellationId(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to request cancellation";
      alert(msg);
    } finally {
      setRequestingCancellationId(null);
    }
  };

  const requestItemCancellation = async (orderId: number, itemId: number) => {
    const key = `${orderId}-${itemId}`;
    try {
      setRequestingItemCancelKey(key);
      const response = await ordersAPI.requestItemCancellation(String(orderId), String(itemId));
      const nextStatus = String(response?.item?.status || "cancellation_requested");
      setOrders((prev) =>
        prev.map((row) =>
          row.id === orderId
            ? {
                ...row,
                items: Array.isArray(row.items)
                  ? row.items.map((it) =>
                      Number(it.id) === itemId ? { ...it, status: nextStatus } : it
                    )
                  : row.items,
              }
            : row
        )
      );
      setConfirmItemCancel(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to request item cancellation";
      alert(msg);
    } finally {
      setRequestingItemCancelKey(null);
    }
  };

  /** Guest just paid: URL has placed=1&order=… — show confirmation only, not the full orders UI. */
  const guestCheckoutSuccessOnly = !!(placed && placedOrderId && (!authReady || !loggedIn));

  return (
    <div className="min-h-screen bg-gray-50 pb-16 pt-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {placed && placedOrderId && (
          <div
            className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-4 text-emerald-900"
            role="status"
          >
            {loggedIn ? (
              <>
                <p className="font-semibold">Your order was placed.</p>
                <p className="text-sm mt-1">
                  Order #{placedOrderId} — details are expanded below. A confirmation email will be sent to you shortly.
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold text-lg">Thank you for your order!</p>
                <p className="text-sm mt-2">
                  Your order was placed successfully. <span className="font-medium">Order #{placedOrderId}</span>
                </p>
                <p className="text-sm mt-2">A confirmation email will be sent to you shortly.</p>
              </>
            )}
          </div>
        )}

        {!guestCheckoutSuccessOnly && (
          <div className="bg-white border border-gray-200 rounded-lg shadow-sm mb-6 p-4 sm:p-6">
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="text-2xl font-semibold text-gray-900">My orders</h1>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1 min-w-0">
                  <select
                    value={filterOption}
                    onChange={(e) => setFilterOption(e.target.value)}
                    className="w-full sm:w-44 appearance-none bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#0B6BCB] pr-8"
                  >
                    <option value="All">All statuses</option>
                    <option value="Pre-production">Pre-production</option>
                    <option value="Production">Production</option>
                    <option value="Shipped">Shipped</option>
                    <option value="Complete">Complete</option>
                    <option value="Refund">Refund</option>
                  </select>
                  <div className="absolute inset-y-0 right-2 flex items-center pointer-events-none text-gray-500">▾</div>
                </div>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search order #, product, job name…"
                  className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0B6BCB]"
                />
              </div>
              <Link href="/cart" className="text-sm text-[#0B6BCB] hover:underline w-fit">
                View shopping cart
              </Link>
            </div>
          </div>
        )}

        {guestCheckoutSuccessOnly ? (
          !authReady ? (
            <div
              className="mt-2 rounded-2xl border border-gray-200 bg-white p-10 shadow-sm"
              aria-busy="true"
              aria-label="Loading"
            >
              <div className="mx-auto h-9 w-9 rounded-full border-2 border-gray-200 border-t-[#0B6BCB] animate-spin" />
              <p className="mt-4 text-center text-sm text-gray-500">Almost there…</p>
            </div>
          ) : (
            <div className="mt-2 rounded-2xl border border-gray-200/90 bg-white p-6 sm:p-8 shadow-sm">
              <p className="text-center text-sm font-medium text-gray-900">What would you like to do next?</p>
              <p className="text-center text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                Browse more products whenever you’re ready.
              </p>
              <div className="mt-6 flex justify-center">
                <Link
                  href="/products"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B6BCB] px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0959a8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6BCB] focus-visible:ring-offset-2"
                >
                  <svg className="h-5 w-5 shrink-0 opacity-95" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
                    />
                  </svg>
                  Continue shopping
                </Link>
              </div>
            </div>
          )
        ) : !authReady ? (
          <div className="bg-white border border-gray-200 rounded-lg p-8 text-center">
            <p className="text-gray-600">Loading…</p>
          </div>
        ) : !loggedIn ? (
          <div className="bg-white border border-gray-200 rounded-lg p-8 text-center shadow-sm">
            <p className="text-gray-700 mb-4">Sign in to see orders linked to your account.</p>
            <Link
              href="/login?next=%2Forders"
              className="inline-block bg-[#0B6BCB] hover:bg-blue-700 text-white font-medium py-2 px-6 rounded-lg"
            >
              Sign in
            </Link>
          </div>
        ) : loading ? (
          <div className="bg-white border border-gray-200 rounded-lg p-8 text-center">
            <p className="text-gray-600">Loading your orders…</p>
          </div>
        ) : error ? (
          <div className="bg-white border border-red-200 p-8 text-center rounded-lg">
            {isApiOfflineError ? (
              <>
                <p className="text-red-700 font-medium mb-2">Backend is not reachable</p>
                <p className="text-sm text-gray-600 mb-1">
                  The email link opened correctly. Orders load from the API at{" "}
                  <code className="text-xs bg-gray-100 px-1 rounded">http://localhost:8080</code>.
                </p>
                <p className="text-sm text-gray-600 mb-4">
                  In a terminal run:{" "}
                  <code className="text-xs bg-gray-100 px-1 rounded">cd rps-backend && npm run dev</code>
                </p>
                <button
                  type="button"
                  onClick={() => void loadOrders()}
                  className="inline-flex items-center justify-center rounded-md bg-[#0B6BCB] px-4 py-2 text-sm font-medium text-white hover:bg-[#0959a8]"
                >
                  Retry
                </button>
              </>
            ) : (
              <p className="text-red-700">{error}</p>
            )}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white border border-gray-200 p-8 text-center rounded-lg shadow-sm">
            <p className="text-gray-600 mb-2">No orders match your filters.</p>
            <Link href="/products" className="text-[#0B6BCB] hover:underline text-sm">
              Continue shopping
            </Link>
          </div>
        ) : (
          <ul className="space-y-4">
            {filteredOrders.map((order) => {
              const items = normalizeItems(order.items);
              const subtotal = items.reduce((sum, it) => sum + Number(it.total_price ?? 0), 0);
              const shippingChargeNum = Number(order.shipping_charge ?? 0);
              const orderTax = Number(order.tax_amount ?? 0);
              const orderTaxPct = Number(order.tax_percentage ?? 0);
              const couponAmt = Number(order.coupon_discount_amount ?? 0);
              const couponShippingAmt = Number(order.coupon_shipping_discount_amount ?? 0);
              const shippingBeforeCouponNum = shippingChargeNum + (couponShippingAmt > 0 ? couponShippingAmt : 0);
              const couponOffer = couponOfferLabel(order);
              const discountedSubtotal = Number(order.subtotal_amount ?? subtotal);
              const orderSubtotal = Math.round((discountedSubtotal + (couponAmt > 0 ? couponAmt : 0)) * 100) / 100;
              const isOpen = !!expanded[order.id];
              const whenPlaced = order.created_at
                ? new Date(order.created_at).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : "—";
              const whenUpdated = order.updated_at
                ? new Date(order.updated_at).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : null;
              const ship = shippingLines(order);
              const bill = billingLines(order);
              const contact = contactLines(order);
              const shippingMethodLabel = order.shipping_method?.trim() || null;
              const isStorePickup = String(order.shipping_mode || "").toLowerCase() === "store_pickup";
              const canRequestCancellation = canRequestCancellationStatus(order.status);
              const showItemCancelColumn = canShowItemCancelColumn(order.status, items);
              const showTrackingNumber =
                canonicalOrderStatus(order.status) === "shipped" && !!order.order_tracking_id?.trim();

              return (
                <li
                  key={order.id}
                  className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpanded(order.id)}
                    className="w-full text-left px-4 py-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-gray-50/80 transition-colors"
                  >
                      <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-gray-900">
                          {order.order_number || `Order #${order.id}`}
                        </span>
                        <span
                          className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${statusBadgeClass(order.status)}`}
                        >
                          {formatStatus(order.status)}
                        </span>
                        {showTrackingNumber && (
                          <span
                            className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800"
                            title="Tracking number"
                          >
                            {order.shipment_status?.trim()
                              ? `Ship: ${order.shipment_status}`
                              : `Tracking: ${order.order_tracking_id}`}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-600 mt-1">
                        Placed {whenPlaced}
                        {items.length > 0 && (
                          <span className="text-gray-500">
                            {" "}
                            · {items.length} {items.length === 1 ? "item" : "items"}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <p className="text-lg font-bold text-gray-900">${formatMoney(order.total_amount)}</p>
                      <span className="text-[#0B6BCB] text-sm font-medium whitespace-nowrap">
                        {isOpen ? "Hide details ▲" : "View details ▼"}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-gray-100 px-4 py-5 sm:px-5 bg-gray-50/40 space-y-6">
                      <div className="space-y-3 pb-1">
                        {(() => {
                          const desc = customerOrderStatusDescription(order.status);
                          if (!desc) return null;
                          return (
                            <div className="rounded-lg border border-gray-200 bg-white px-3 py-3 text-sm text-gray-800">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
                                Status details
                              </p>
                              <p>{desc}</p>
                            </div>
                          );
                        })()}
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-gray-900">Order status</h3>
                          {canRequestCancellation && (
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmCancellationId((prev) =>
                                    prev === order.id ? null : order.id
                                  )
                                }
                                disabled={requestingCancellationId === order.id}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                              >
                                {requestingCancellationId === order.id
                                  ? "Requesting…"
                                  : "Request cancellation"}
                              </button>
                              {confirmCancellationId === order.id && (
                                <div className="absolute right-0 z-20 mt-2 w-72 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
                                  <p className="text-xs text-slate-700">
                                    Are you sure you want to request cancellation for this
                                    order?
                                  </p>
                                  <div className="mt-3 flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setConfirmCancellationId(null)}
                                      className="rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                                    >
                                      No
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => requestCancellation(order.id)}
                                      disabled={requestingCancellationId === order.id}
                                      className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                                    >
                                      Yes, request
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <OrderProgressBar status={order.status} />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                        <div>
                          <span className="text-gray-500">Payment status</span>
                          <p className="font-medium text-gray-900">{formatStatus(order.payment_status)}</p>
                        </div>
                        <div>
                          <span className="text-gray-500">Payment method</span>
                          <p className="font-medium text-gray-900">{formatPaymentMethod(order.payment_method)}</p>
                        </div>
                        {(shippingMethodLabel || shippingChargeNum > 0) && (
                          <div>
                            <span className="text-gray-500">Shipping service</span>
                            <p className="font-medium text-gray-900">
                              {shippingMethodLabel || "—"}
                              {shippingChargeNum > 0 && (
                                <span className="text-gray-600 font-normal"> (${formatMoney(shippingChargeNum)})</span>
                              )}
                            </p>
                          </div>
                        )}
                        {order.shipping_estimated_delivery?.trim() ? (
                          <div>
                            <span className="text-gray-500">Estimated delivery</span>
                            <p className="font-medium text-gray-900">{order.shipping_estimated_delivery}</p>
                          </div>
                        ) : null}
                        <div>
                          <span className="text-gray-500">Order ID</span>
                          <p className="font-medium text-gray-900">{order.id}</p>
                        </div>
                        {showTrackingNumber && (
                            <div>
                              <span className="text-gray-500">Tracking number</span>
                              <p className="font-mono font-medium text-gray-900 break-all">
                                {order.order_tracking_id}
                              </p>
                              {/* FedEx-only tracking link hidden because tracking numbers can be for any carrier.
                              <a
                                href={fedexPublicTrackUrl(order.order_tracking_id)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-block text-sm font-semibold text-[#0B6BCB] hover:underline"
                              >
                                Track on FedEx
                              </a>
                              */}
                            </div>
                          )}
                        {String(order.carrier || "").toLowerCase() === "fedex" &&
                          showTrackingNumber &&
                          !!(order.shipment_status?.trim() || order.shipment_last_event) && (
                            <div className="sm:col-span-2 rounded-lg border border-violet-100 bg-violet-50/60 px-3 py-3">
                              <span className="text-gray-500 text-xs font-semibold uppercase tracking-wide">
                                FedEx shipment
                              </span>
                              {order.shipment_status?.trim() ? (
                                <p className="mt-1 font-medium text-gray-900">{order.shipment_status}</p>
                              ) : null}
                              {fedexShipmentLastLine(order.shipment_last_event) ? (
                                <p className="mt-1 text-xs text-gray-600">
                                  {fedexShipmentLastLine(order.shipment_last_event)}
                                </p>
                              ) : null}
                              {order.shipment_updated_at ? (
                                <p className="mt-1 text-[11px] text-gray-400">
                                  Updated {new Date(order.shipment_updated_at).toLocaleString()}
                                </p>
                              ) : null}
                            </div>
                          )}
                        {whenUpdated && (
                          <div>
                            <span className="text-gray-500">Last updated</span>
                            <p className="font-medium text-gray-900">{whenUpdated}</p>
                          </div>
                        )}
                      </div>

                      {(contact.length > 0 || parseGuestCheckout(order.guest_checkout)?.email) && (
                        <div>
                          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                            Contact (checkout)
                          </h3>
                          <div className="text-sm text-gray-800 space-y-0.5">
                            {contact.map((line, i) => (
                              <p key={i}>{line}</p>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <AddressBlock title={isStorePickup ? "Store pickup address" : "Ship to"} lines={ship} />
                        <AddressBlock title="Bill to" lines={bill.length > 0 ? bill : ship} />
                      </div>

                      <div className="rounded-lg border border-gray-200 overflow-hidden bg-white shadow-sm">
                        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/80 px-4 py-2.5">
                          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Items in this order
                          </h3>
                          <span className="text-xs text-slate-500">
                            {items.length} {items.length === 1 ? "item" : "items"}
                          </span>
                        </div>
                        {items.length === 0 ? (
                          <p className="p-6 text-sm text-gray-500">No line items returned for this order.</p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-0 border-collapse text-left text-sm">
                              <thead>
                                <tr className="border-b border-gray-200 bg-white text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                  <th className="whitespace-nowrap px-3 py-3 pl-4"> </th>
                                  <th className="px-3 py-3">Product</th>
                                  <th className="whitespace-nowrap px-3 py-3">Status</th>
                                  {showItemCancelColumn ? (
                                    <th className="whitespace-nowrap px-3 py-3">Action</th>
                                  ) : null}
                                  <th className="whitespace-nowrap px-3 py-3">Artwork</th>
                                  <th className="whitespace-nowrap px-3 py-3 text-right">Qty</th>
                                  <th className="whitespace-nowrap px-3 py-3 text-right">Price</th>
                                  <th className="whitespace-nowrap px-3 py-3 pr-4 text-right">Total</th>
                                </tr>
                              </thead>
                              <tbody>
                                {items.map((it) => {
                                  const optionLabel = lineGraphicSelectionLabel(it);
                                  const sizeLine = (optionLabel || it.graphic_scenario_enabled) ? null : formatLineSizeInches(it.width_inches, it.height_inches);
                                  const selectedMods = lineSelectedModifiers(it);
                                  const lineKey = it.id ?? `${order.id}-${it.product_name}`;
                                  const modifiersOpen = !!expandedModifierLines[String(lineKey)];
                                  const visibleModifiers =
                                    selectedMods.length > 2 && !modifiersOpen
                                      ? selectedMods.slice(0, 2)
                                      : selectedMods;
                                  const itemCancelKey = `${order.id}-${it.id}`;
                                  const showCancelItem = canCancelOrderItem(it.status || "awaiting_artwork", {
                                    orderStatus: order.status,
                                    items,
                                  });
                                  return (
                                    <tr
                                      key={lineKey}
                                      className="border-b border-gray-100 align-top hover:bg-slate-50/50"
                                    >
                                      <td className="px-3 py-3 pl-4 align-top">
                                        <OrderLineThumbnail item={it} />
                                      </td>
                                      <td className="min-w-0 px-3 py-3 align-top">
                                        <p className="font-medium break-words text-gray-900 [overflow-wrap:anywhere]">
                                          {it.product_name || "Item"}
                                        </p>
                                        {optionLabel ? (
                                          <p className="mt-0.5 text-xs font-medium text-sky-700">
                                            {optionLabel}
                                          </p>
                                        ) : null}
                                        {it.job_name ? (
                                          <p className="mt-0.5 text-xs text-gray-500">Job: {it.job_name}</p>
                                        ) : null}
                                        {sizeLine ? (
                                          <p className="mt-0.5 text-xs text-gray-500">Size: {sizeLine}</p>
                                        ) : null}
                                        {selectedMods.length > 0 ? (
                                          <ul className="mt-1 space-y-0.5 text-xs text-gray-500">
                                            {visibleModifiers.map((m, idx) => (
                                              <li key={`${lineKey}-mod-${idx}`}>
                                                {m.group_name}: {m.option_label}
                                              </li>
                                            ))}
                                          </ul>
                                        ) : null}
                                        {selectedMods.length > 2 ? (
                                          <button
                                            type="button"
                                            onClick={() => toggleModifierLine(String(lineKey))}
                                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#0B6BCB] hover:text-[#0959a8]"
                                          >
                                            <span aria-hidden>{modifiersOpen ? "▴" : "▾"}</span>
                                            {modifiersOpen ? "Show less" : `Show ${selectedMods.length - 2} more`}
                                          </button>
                                        ) : null}
                                      </td>
                                      <td className="px-3 py-3 align-top">
                                        <span
                                          className={`inline-flex max-w-[11rem] rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(
                                            it.status || "awaiting_artwork"
                                          )}`}
                                        >
                                          {formatStatus(it.status || "awaiting_artwork")}
                                        </span>
                                        {Number(it.refund_amount) > 0 ? (
                                          <p className="mt-1 text-[11px] font-medium text-rose-700">
                                            Refunded ${formatMoney(it.refund_amount)}
                                          </p>
                                        ) : null}
                                      </td>
                                      {showItemCancelColumn ? (
                                        <td className="px-3 py-3 align-top">
                                          {showCancelItem && it.id != null ? (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setConfirmItemCancel((prev) =>
                                                  prev?.orderId === order.id && prev.itemId === Number(it.id)
                                                    ? null
                                                    : { orderId: order.id, itemId: Number(it.id) }
                                                )
                                              }
                                              disabled={requestingItemCancelKey === itemCancelKey}
                                              className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 shadow-sm transition hover:bg-rose-100 disabled:opacity-50"
                                              title="Cancel this item"
                                            >
                                              {requestingItemCancelKey === itemCancelKey
                                                ? "Requesting…"
                                                : "Cancel item"}
                                            </button>
                                          ) : null}
                                        </td>
                                      ) : null}
                                      <td className="px-3 py-3 align-top text-slate-700">
                                        <OrderLineArtworkDownloadCell item={it} />
                                      </td>
                                      <td className="px-3 py-3 text-right tabular-nums text-gray-800">
                                        {it.quantity ?? "—"}
                                      </td>
                                      <td className="px-3 py-3 text-right tabular-nums text-gray-800">
                                        ${formatMoney(it.unit_price)}
                                      </td>
                                      <td className="px-3 py-3 pr-4 text-right font-semibold tabular-nums text-gray-900">
                                        ${formatMoney(it.total_price)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1 border-t border-gray-200 pt-4">
                        <div className="w-full max-w-xs space-y-1 text-sm">
                          <div className="flex justify-between text-gray-600">
                            <span>Items subtotal</span>
                            <span>${formatMoney(orderSubtotal)}</span>
                          </div>
                          {couponAmt > 0 && (
                            <div className="flex justify-between text-emerald-700">
                              <span>
                                Coupon
                                {couponOffer ? (
                                  <span className="font-semibold font-mono text-[13px]"> ({couponOffer})</span>
                                ) : null}
                              </span>
                              <span>-${formatMoney(couponAmt)}</span>
                            </div>
                          )}
                          {shippingBeforeCouponNum > 0 && (
                            <div className="flex justify-between text-gray-600">
                              <span>Shipping</span>
                              <span>${formatMoney(shippingBeforeCouponNum)}</span>
                            </div>
                          )}
                          {couponShippingAmt > 0 && (
                            <div className="flex justify-between text-emerald-700">
                              <span>
                                Coupon
                                {couponOffer ? (
                                  <span className="font-semibold font-mono text-[13px]"> ({couponOffer})</span>
                                ) : null}
                              </span>
                              <span>-${formatMoney(couponShippingAmt)}</span>
                            </div>
                          )}
                          <div className="flex justify-between text-gray-600">
                            <span>
                              Tax{orderTaxPct > 0 ? ` (${formatMoney(orderTaxPct)}%)` : ""}
                            </span>
                            <span>${formatMoney(orderTax)}</span>
                          </div>
                          <div className="flex justify-between text-base font-bold text-gray-900 pt-2 border-t border-gray-200">
                            <span>Order total</span>
                            <span>${formatMoney(order.total_amount)}</span>
                          </div>
                          {Number(order.refund_amount) > 0 ? (
                            <>
                              <div className="flex justify-between text-sm font-semibold text-rose-700">
                                <span>Refunded</span>
                                <span>${formatMoney(order.refund_amount)}</span>
                              </div>
                              <div className="flex justify-between text-base font-bold text-gray-900">
                                <span>Net paid</span>
                                <span>
                                  $
                                  {formatMoney(
                                    Math.max(
                                      0,
                                      Math.round(
                                        (Number(order.total_amount) - Number(order.refund_amount)) *
                                          100
                                      ) / 100
                                    )
                                  )}
                                </span>
                              </div>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {confirmItemCancel ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setConfirmItemCancel(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-gray-200 bg-white p-4 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm text-gray-700">Request cancellation for this item?</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmItemCancel(null)}
                disabled={requestingItemCancelKey != null}
                className="rounded-md px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-60"
              >
                No
              </button>
              <button
                type="button"
                onClick={() =>
                  requestItemCancellation(confirmItemCancel.orderId, confirmItemCancel.itemId)
                }
                disabled={requestingItemCancelKey != null}
                className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
              >
                {requestingItemCancelKey ===
                `${confirmItemCancel.orderId}-${confirmItemCancel.itemId}`
                  ? "Requesting..."
                  : "Yes, request"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
