"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

/**
 * Cloudflare Turnstile bot check (Managed mode).
 *
 * Renders the widget and reports its one-time token through onToken (null when there is no
 * usable token: not solved yet, expired or failed). The form sends the token to the backend as
 * `turnstileToken`, and the backend verifies it with Cloudflare.
 *
 * Under the widget a status line explains why the submit button is still disabled:
 * "Verifying you're human…" while the check runs, and "Security check failed. Try again" when
 * it fails (Try again reloads the widget, or the Cloudflare script if that failed to load).
 *
 * A token can be used once only, so call ref.reset() after every submit that did not leave the
 * page. The widget then fetches a fresh token.
 *
 * The site key comes from NEXT_PUBLIC_TURNSTILE_SITE_KEY: Cloudflare's public test key during
 * development, the client's real key in production.
 */

export type TurnstileHandle = { reset: () => void };

type TurnstileRenderOptions = {
  sitekey: string;
  action?: string;
  theme?: "auto" | "light" | "dark";
  size?: "normal" | "flexible" | "compact";
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
  "timeout-callback"?: () => void;
  "before-interactive-callback"?: () => void;
  "after-interactive-callback"?: () => void;
};

type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/**
 * loading     – checking; show "Verifying you're human…"
 * interactive – the widget is asking the visitor to click; it speaks for itself, show nothing
 * passed      – token ready; show nothing
 * error       – check failed or could not load; show "Security check failed. Try again"
 */
type Status = "loading" | "interactive" | "passed" | "error";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";

// One script tag for the whole app, however many widgets mount.
let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () =>
        window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile did not initialise"));
      script.onerror = () => {
        // Let a later attempt try again (e.g. after a network blip).
        scriptPromise = null;
        script.remove();
        reject(new Error("Turnstile script failed to load"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

type TurnstileProps = {
  onToken: (token: string | null) => void;
  /** Label shown in Cloudflare analytics, e.g. "login". Letters, digits, "-" and "_" only. */
  action?: string;
  className?: string;
  /**
   * Shrink the widget, e.g. 0.85 draws it 55px tall instead of 65px; it still fills the form's
   * width. Cloudflare sizes the widget's iframe itself, so it is scaled with CSS. Default 1.
   */
  scale?: number;
  ref?: Ref<TurnstileHandle>;
};

export default function Turnstile({ onToken, action, className, scale = 1, ref }: TurnstileProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const [status, setStatus] = useState<Status>("loading");
  const [scriptFailed, setScriptFailed] = useState(false);
  // Bumped by "Try again" when the script itself failed, to re-run the load effect.
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  const restart = () => {
    onTokenRef.current(null);
    setStatus("loading");
    if (widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    } else {
      setScriptFailed(false);
      setLoadAttempt((n) => n + 1);
    }
  };

  useImperativeHandle(ref, () => ({ reset: restart }), []);

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    const report = (token: string | null, next: Status) => {
      if (cancelled) return;
      onTokenRef.current(token);
      setStatus(next);
    };

    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          action,
          theme: "light",
          size: "flexible",
          callback: (token) => report(token, "passed"),
          // An expired token is refreshed automatically, so this is a fresh check, not a failure.
          "expired-callback": () => report(null, "loading"),
          "error-callback": () => report(null, "error"),
          "timeout-callback": () => report(null, "error"),
          "before-interactive-callback": () => !cancelled && setStatus("interactive"),
          "after-interactive-callback": () => !cancelled && setStatus("loading"),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setScriptFailed(true);
        report(null, "error");
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) window.turnstile.remove(widgetIdRef.current);
      widgetIdRef.current = null;
    };
  }, [action, loadAttempt]);

  if (!SITE_KEY) {
    return (
      <p className={`text-sm text-red-600 ${className ?? ""}`} role="alert">
        Security check is not configured (NEXT_PUBLIC_TURNSTILE_SITE_KEY is missing).
      </p>
    );
  }

  return (
    <div className={className}>
      {/* Reserve the widget's height so the form doesn't jump when it appears. */}
      {scale !== 1 ? (
        // Lay the widget out 1/scale as wide as the form, then scale it: it ends up exactly as wide
        // as the form. The wrapper takes up the scaled height, not the full 65px.
        <div className="overflow-x-clip" style={scriptFailed ? undefined : { height: 65 * scale }}>
          <div
            ref={containerRef}
            className="origin-top-left"
            style={{ width: `${100 / scale}%`, transform: `scale(${scale})` }}
          />
        </div>
      ) : (
        <div ref={containerRef} className={scriptFailed ? "" : "min-h-[65px]"} />
      )}

      {status === "loading" && (
        <p role="status" className="mt-2 flex items-center gap-2 text-xs text-gray-500">
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-gray-300 border-t-[#0B6BCB]"
          />
          Verifying you&apos;re human…
        </p>
      )}

      {status === "error" && (
        <p role="alert" className="mt-2 flex items-center gap-1.5 text-sm text-red-600">
          <svg className="h-4 w-4 shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
              clipRule="evenodd"
            />
          </svg>
          Security check failed.
          <button
            type="button"
            onClick={restart}
            className="font-semibold text-[#0B6BCB] hover:underline focus:outline-none focus-visible:underline"
          >
            Try again
          </button>
        </p>
      )}
    </div>
  );
}
