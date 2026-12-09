"use client";

import { useSyncExternalStore } from "react";

/**
 * Cookie consent: the visitor's choice per category, kept in this browser only.
 *
 * Stored in localStorage rather than a cookie: Safari caps script-set cookies at 7 days,
 * which would re-ask every week. Strictly necessary storage (login, cart, checkout) is not
 * gated. Anything optional (analytics, ads, ...) must be wrapped in <ConsentGate>.
 */

export type ConsentCategory = "functional" | "analytics" | "advertising";
export type ConsentChoices = Record<ConsentCategory, boolean>;

export type CookieConsentState = {
  /** False during server render and hydration: nothing is known yet, so show no banner. */
  ready: boolean;
  /** The visitor has made a choice that is still valid. */
  decided: boolean;
  choices: ConsentChoices;
  /** The browser sends Global Privacy Control: advertising stays off whatever is chosen. */
  gpc: boolean;
};

const STORAGE_KEY = "rps_cookie_consent";
/** Raise when categories or their meaning change, to ask everyone again. */
const CONSENT_VERSION = 1;
const CONSENT_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
const OPEN_PREFERENCES_EVENT = "rps:open-cookie-preferences";

const NONE: ConsentChoices = { functional: false, analytics: false, advertising: false };
export const ALL_CONSENT: ConsentChoices = { functional: true, analytics: true, advertising: true };

const SERVER_STATE: CookieConsentState = { ready: false, decided: false, choices: NONE, gpc: false };

/** Kept for this page load when storage is blocked (private mode, disabled storage). */
let memoryValue: string | null = null;
const listeners = new Set<() => void>();

function hasGpc(): boolean {
  return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

function readRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? memoryValue;
  } catch {
    return memoryValue;
  }
}

function parse(raw: string | null): { choices: ConsentChoices } | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    if (p?.version !== CONSENT_VERSION) return null;
    if (typeof p.savedAt !== "number" || Date.now() - p.savedAt > CONSENT_MAX_AGE_MS) return null;
    return {
      choices: {
        functional: p.functional === true,
        analytics: p.analytics === true,
        advertising: p.advertising === true,
      },
    };
  } catch {
    return null;
  }
}

let lastKey: string | null = null;
let lastState: CookieConsentState = SERVER_STATE;

function getSnapshot(): CookieConsentState {
  const raw = readRaw();
  const gpc = hasGpc();
  const key = `${gpc}|${raw}`;
  if (key === lastKey) return lastState;
  const saved = parse(raw);
  const choices = saved ? { ...saved.choices } : { ...NONE };
  if (gpc) choices.advertising = false;
  lastKey = key;
  lastState = { ready: true, decided: saved !== null, choices, gpc };
  return lastState;
}

function getServerSnapshot(): CookieConsentState {
  return SERVER_STATE;
}

function emit() {
  for (const listener of listeners) listener();
}

function onStorage(e: StorageEvent) {
  if (e.key === null || e.key === STORAGE_KEY) emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** The visitor's current consent; re-renders on change, also from other tabs. */
export function useCookieConsent(): CookieConsentState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function saveCookieConsent(choices: ConsentChoices) {
  const value = JSON.stringify({
    version: CONSENT_VERSION,
    savedAt: Date.now(),
    functional: choices.functional,
    analytics: choices.analytics,
    advertising: choices.advertising && !hasGpc(),
  });
  memoryValue = value;
  try {
    localStorage.setItem(STORAGE_KEY, value);
  } catch {
    /* storage blocked: the in-memory copy covers this page load */
  }
  emit();
}

/** Open the cookie preferences window (e.g. from the footer's "Your Privacy Choices"). */
export function openCookiePreferences() {
  window.dispatchEvent(new Event(OPEN_PREFERENCES_EVENT));
}

export function onOpenCookiePreferences(handler: () => void): () => void {
  window.addEventListener(OPEN_PREFERENCES_EVENT, handler);
  return () => window.removeEventListener(OPEN_PREFERENCES_EVENT, handler);
}
