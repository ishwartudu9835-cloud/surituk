import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Cookie, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CONSENT_EVENT, getConsent, setConsent, type Consent } from "@/lib/consent";

/** Bottom bar asking about cookies. Shown until the visitor chooses; "Cookie settings" in the footer brings it back. */
export function CookieBanner() {
  const [open, setOpen] = useState(() => getConsent() === null);
  const [details, setDetails] = useState(false);
  const [personal, setPersonal] = useState(() => getConsent() !== "necessary");

  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent).detail === "open") { setPersonal(getConsent() !== "necessary"); setDetails(true); setOpen(true); }
    };
    window.addEventListener(CONSENT_EVENT, on);
    return () => window.removeEventListener(CONSENT_EVENT, on);
  }, []);

  if (!open) return null;
  const choose = (c: Consent) => { setConsent(c); setOpen(false); setDetails(false); };

  return (
    <div role="dialog" aria-label="Cookie choices" data-testid="cookie-banner"
      className="fixed inset-x-0 bottom-0 z-[60] p-3 sm:p-4 pointer-events-none">
      <div className="pointer-events-auto mx-auto max-w-3xl rounded-2xl border border-border bg-card/95 backdrop-blur shadow-2xl p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Cookie className="w-5 h-5 text-[hsl(var(--haldi,42_90%_55%))] shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold">We use cookies</p>
            <p className="text-sm text-muted-foreground mt-1">
              Necessary storage keeps you signed in and remembers your settings. With your OK, Google also uses cookies to show ads that match your interests — ads keep Surituk free and pay our creators.{" "}
              <Link href="/cookies" className="text-primary underline" onClick={() => setOpen(false)}>Cookie policy</Link>
            </p>

            {details && (
              <div className="mt-3 space-y-2" data-testid="cookie-details">
                <label className="flex items-start gap-3 rounded-xl border border-border p-3 opacity-80">
                  <input type="checkbox" checked disabled className="mt-1 accent-primary" />
                  <span className="text-sm"><b>Necessary</b> — sign-in, your settings, security. Always on.</span>
                </label>
                <label className="flex items-start gap-3 rounded-xl border border-border p-3 cursor-pointer">
                  <input type="checkbox" checked={personal} onChange={e => setPersonal(e.target.checked)} className="mt-1 accent-primary" data-testid="cookie-personal" />
                  <span className="text-sm"><b>Personalised ads</b> — Google may use cookies to show ads based on your interests. Off = you still see ads, just not personalised.</span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap gap-2 mt-4">
              {details ? (
                <Button size="sm" onClick={() => choose(personal ? "all" : "necessary")} data-testid="cookie-save">Save choices</Button>
              ) : (
                <>
                  <Button size="sm" onClick={() => choose("all")} data-testid="cookie-accept">Accept all</Button>
                  <Button size="sm" variant="outline" onClick={() => choose("necessary")} data-testid="cookie-necessary">Only necessary</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDetails(true)}>Settings</Button>
                </>
              )}
            </div>
          </div>
          {getConsent() !== null && (
            <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground" aria-label="Close"><X className="w-4 h-4" /></button>
          )}
        </div>
      </div>
    </div>
  );
}
