/**
 * Cookie consent. Ads stay paused until the visitor chooses:
 *  - "all"       → personalised Google ads (ad cookies allowed)
 *  - "necessary" → only non-personalised ads (no ad-tracking cookies for personalisation)
 * The choice lives in this browser only. index.html reads it before the AdSense script loads.
 */
export type Consent = "all" | "necessary";
const KEY = "surituk.consent";
const VERSION = 1;
const EVENT = "surituk:consent";

type Ads = unknown[] & { pauseAdRequests?: number; requestNonPersonalizedAds?: number };
declare global { interface Window { adsbygoogle?: Ads } }

export function getConsent(): Consent | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { choice?: Consent; v?: number };
    return v.v === VERSION && (v.choice === "all" || v.choice === "necessary") ? v.choice : null;
  } catch { return null; }
}

/** Tell AdSense what it may do. Safe to call before or after the AdSense script loads. */
export function applyConsent(choice: Consent | null) {
  const ads = (window.adsbygoogle = window.adsbygoogle || ([] as Ads));
  ads.requestNonPersonalizedAds = choice === "all" ? 0 : 1;
  ads.pauseAdRequests = choice ? 0 : 1;
}

export function setConsent(choice: Consent) {
  try { localStorage.setItem(KEY, JSON.stringify({ choice, v: VERSION, at: new Date().toISOString() })); } catch { /* private mode */ }
  applyConsent(choice);
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Footer "Cookie settings" link: show the banner again. */
export function openConsent() {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: "open" }));
}
export const CONSENT_EVENT = EVENT;
