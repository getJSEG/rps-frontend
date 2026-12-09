"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useCookieConsent, type ConsentCategory } from "../../utils/cookieConsent";

/**
 * Renders its children (e.g. a next/script tag for analytics or an ad pixel) only once the
 * visitor has allowed this category. A loaded script cannot be unloaded, so if consent is
 * withdrawn after it ran, the page reloads without it.
 */
export default function ConsentGate({ category, children }: { category: ConsentCategory; children: ReactNode }) {
  const allowed = useCookieConsent().choices[category];
  const wasLoaded = useRef(false);

  useEffect(() => {
    if (allowed) wasLoaded.current = true;
    else if (wasLoaded.current) window.location.reload();
  }, [allowed]);

  return allowed ? <>{children}</> : null;
}
