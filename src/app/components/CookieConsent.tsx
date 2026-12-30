"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ALL_CONSENT,
  onOpenCookiePreferences,
  saveCookieConsent,
  useCookieConsent,
  type ConsentCategory,
  type ConsentChoices,
} from "../../utils/cookieConsent";

const CATEGORIES: { key: ConsentCategory | "necessary"; title: string; description: string }[] = [
  {
    key: "necessary",
    title: "Strictly necessary",
    description:
      "Needed for login, your cart, checkout, payment processing, security and remembering these choices. Always on.",
  },
  {
    key: "functional",
    title: "Functional",
    description: "Remember selections such as account settings, saved designs and editor preferences.",
  },
  {
    key: "analytics",
    title: "Analytics and performance",
    description: "Help us understand traffic, page usage, errors and how the online editor is used.",
  },
  {
    key: "advertising",
    title: "Advertising",
    description: "Measure advertising and show ads based on your activity on this website.",
  },
];

/** Blurred, dimmed page behind a centred pop-up. */
const BACKDROP = "fixed inset-0 z-[100] flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-sm";

const NO_CONSENT: ConsentChoices = { functional: false, analytics: false, advertising: false };

const BUTTON =
  "inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6BCB] focus-visible:ring-offset-2";
const SOLID = `${BUTTON} bg-[#0B6BCB] text-white shadow-sm hover:bg-blue-700`;
const OUTLINE = `${BUTTON} border border-gray-300 bg-white text-gray-800 hover:bg-gray-50`;

function Switch({
  checked,
  disabled,
  onChange,
  labelledBy,
  describedBy,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange?: (next: boolean) => void;
  labelledBy: string;
  describedBy: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6BCB] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
        checked ? "bg-[#f47b23]" : "bg-gray-300"
      }`}
    >
      <span
        aria-hidden
        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

/** Cookie banner along the bottom on first visit, and the preferences window (also opened from the footer). */
export default function CookieConsent() {
  const consent = useCookieConsent();
  const pathname = usePathname();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [draft, setDraft] = useState<ConsentChoices>(NO_CONSENT);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  // Read the latest choices when opening, without re-subscribing on every change.
  const choicesRef = useRef(consent.choices);
  useEffect(() => {
    choicesRef.current = consent.choices;
  }, [consent.choices]);

  const openPrefs = useCallback(() => {
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    setDraft(choicesRef.current);
    setPrefsOpen(true);
  }, []);
  useEffect(() => onOpenCookiePreferences(openPrefs), [openPrefs]);

  const closePrefs = () => {
    setPrefsOpen(false);
    returnFocusRef.current?.focus?.();
  };

  const isAdmin = pathname === "/admin" || pathname?.startsWith("/admin/");
  const showBanner = consent.ready && !consent.decided && !prefsOpen && !isAdmin;
  // Only the preferences window is modal; the banner leaves the page usable.
  const modalOpen = prefsOpen;

  // While a pop-up is open the page behind it doesn't scroll.
  useEffect(() => {
    if (!modalOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [modalOpen]);

  // Move focus into the pop-up, keep Tab inside it; Escape closes the preferences window.
  useEffect(() => {
    if (!modalOpen) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = () =>
      Array.from(
        dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')
      );
    focusable()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!prefsOpen) return;
        e.preventDefault();
        setPrefsOpen(false);
        returnFocusRef.current?.focus?.();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modalOpen, prefsOpen]);

  const choose = (choices: ConsentChoices) => {
    saveCookieConsent(choices);
    if (prefsOpen) closePrefs();
  };

  return (
    <>
      {showBanner ? (
        // A slim bar along the bottom: the page stays visible, scrollable and usable behind it.
        <div
          role="region"
          aria-labelledby="cookie-consent-title"
          className="fixed inset-x-0 bottom-0 z-[100] border-t border-gray-200 bg-white text-gray-700 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:gap-8 lg:px-8">
            <div className="min-w-0 flex-1">
              <h2 id="cookie-consent-title" className="text-base font-semibold text-gray-900">
                We value your privacy
              </h2>
              <p className="mt-1 text-sm leading-6 text-gray-600">
                We use cookies to keep your account secure, process orders and improve your browsing experience.
                Optional cookies are used only with your consent.{" "}
                <Link href="/cookie-policy" className="whitespace-nowrap font-medium text-[#0B6BCB] underline hover:text-blue-700">
                  Cookie Policy
                </Link>
              </p>
            </div>
            <div className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
              <button
                type="button"
                className={`${BUTTON} border border-[#0B6BCB] bg-white text-[#0B6BCB] hover:bg-blue-50 sm:px-6`}
                onClick={openPrefs}
              >
                Customize
              </button>
              <button type="button" className={`${SOLID} sm:px-6`} onClick={() => choose(NO_CONSENT)}>
                Reject All
              </button>
              <button type="button" className={`${SOLID} sm:px-6`} onClick={() => choose(ALL_CONSENT)}>
                Accept All
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {prefsOpen ? (
        <div
          className={BACKDROP}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closePrefs();
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cookie-prefs-title"
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xl"
          >
            <div className="border-b border-gray-100 px-6 py-4">
              <h2 id="cookie-prefs-title" className="text-lg font-semibold text-gray-900">
                Cookie preferences
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                Choose which optional cookies we may use on this browser. See our{" "}
                <Link href="/cookie-policy" onClick={closePrefs} className="text-[#0B6BCB] hover:underline">
                  Cookie Policy
                </Link>
                .
              </p>
            </div>

            <ul className="flex-1 divide-y divide-gray-100 overflow-y-auto px-6">
              {CATEGORIES.map(({ key, title, description }) => {
                const titleId = `cookie-cat-${key}`;
                const descId = `${titleId}-desc`;
                const necessary = key === "necessary";
                const gpcLocked = key === "advertising" && consent.gpc;
                const checked = necessary ? true : gpcLocked ? false : draft[key];
                return (
                  <li key={key} className="flex items-start justify-between gap-4 py-4">
                    <div className="min-w-0">
                      <p id={titleId} className="text-sm font-semibold text-gray-900">
                        {title}
                      </p>
                      <p id={descId} className="mt-1 text-sm leading-6 text-gray-600">
                        {description}
                        {gpcLocked ? (
                          <span className="mt-1 block text-xs text-gray-500">
                            Off because your browser sends a Global Privacy Control signal.
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <Switch
                      checked={checked}
                      disabled={necessary || gpcLocked}
                      labelledBy={titleId}
                      describedBy={descId}
                      onChange={
                        necessary ? undefined : (next) => setDraft((d) => ({ ...d, [key]: next }))
                      }
                    />
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-col-reverse gap-2 border-t border-gray-100 px-6 py-4 sm:flex-row sm:justify-end">
              <button type="button" className={OUTLINE} onClick={() => choose(draft)}>
                Save choices
              </button>
              <button type="button" className={SOLID} onClick={() => choose(NO_CONSENT)}>
                Reject all
              </button>
              <button type="button" className={SOLID} onClick={() => choose(ALL_CONSENT)}>
                Accept all
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
