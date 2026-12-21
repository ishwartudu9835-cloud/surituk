import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Loader2, ArrowLeft, Sparkles, Check } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SeriesTile } from "@/components/ReaderRows";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { GenrePicker } from "@/components/GenrePicker";
import { api, type SeriesCard } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const SKIP = ["/welcome", "/login", "/terms", "/privacy", "/join/"];

/** Sends newly signed-up users to /welcome once. */
export function OnboardingGate() {
  const { me } = useAuth();
  const [location, navigate] = useLocation();
  useEffect(() => {
    if (me && !me.onboarded && me.role !== "admin" && !SKIP.some(p => location.startsWith(p))) {
      navigate(`/welcome?next=${encodeURIComponent(location + window.location.search)}`);
    }
  }, [me, location, navigate]);
  return null;
}

const next = () => {
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/welcome") ? n : "/";
};

type Gender = "male" | "female" | "other" | null;
const GENDERS: [Exclude<Gender, null> | "skip", string][] = [["male", "Male"], ["female", "Female"], ["other", "Other"], ["skip", "Prefer not to say"]];
const MIN_GENRES = 3;

function Steps({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-2" aria-label={`Step ${step} of 3`}>
      {[1, 2, 3].map(n => (
        <span key={n} className={`h-1.5 rounded-full transition-all ${n === step ? "w-10 bg-primary" : n < step ? "w-6 bg-primary/60" : "w-6 bg-white/15"}`} />
      ))}
      <span className="text-xs text-muted-foreground ml-2">Step {step} of 3</span>
    </div>
  );
}

/** New readers: 1) about you  2) what you like  3) stories picked for you. */
export default function Onboarding() {
  const { me, refresh } = useAuth();
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [gender, setGender] = useState<Gender | "skip" | "">("");
  const [isAdult, setIsAdult] = useState(false);
  const [genres, setGenres] = useState<string[]>([]);
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [done, setDone] = useState(false);

  // Leave only once the fresh profile (onboarded = true) is loaded, so the gate doesn't bounce us back.
  useEffect(() => { if (done && me?.onboarded) navigate(next()); }, [done, me?.onboarded]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!me || loaded) return;
    setName(me.displayName); setUsername(me.username); setIsAdult(me.isAdult); setGenres(me.favoriteGenres); setLang(me.uiLanguage);
    setGender(me.gender ?? ""); setLoaded(true);
  }, [me, loaded]);

  const picks = useQuery({
    queryKey: ["for-you", me?.id, "welcome", genres.join(",")],
    queryFn: () => api<{ basedOn: string[]; items: SeriesCard[] }>("/me/recommendations"),
    enabled: step === 3,
  });

  async function saveAbout(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (!gender) { setErr("Please choose one option for gender (you can pick “Prefer not to say”)."); return; }
    setBusy(true);
    try {
      await api("/me/profile", { method: "PATCH", body: { displayName: name, username, isAdult, uiLanguage: lang, gender: gender === "skip" ? null : gender } });
      setStep(2);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  async function saveInterests() {
    setErr("");
    if (genres.length < MIN_GENRES) { setErr(`Pick at least ${MIN_GENRES} so we can suggest the right stories.`); return; }
    setBusy(true);
    try {
      await api("/me/profile", { method: "PATCH", body: { favoriteGenres: genres } });
      setStep(3);
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  async function finish() {
    setBusy(true);
    try {
      await api("/me/profile", { method: "PATCH", body: { onboarded: true } });
      await qc.invalidateQueries({ queryKey: ["for-you"] }); // fetched before interests were picked
      await refresh();
      setDone(true);
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }

  if (!me) return null;
  const card = "w-full max-w-2xl rounded-2xl border border-border bg-card/70 p-6 sm:p-8 space-y-6";
  return (
    <div className="container px-4 py-10 sm:py-14 flex justify-center">
      {step === 1 && (
        <form onSubmit={saveAbout} className={card} data-testid="welcome-step-1">
          <Steps step={1} />
          <div>
            <p className="uppercase tracking-[0.3em] text-xs text-primary font-semibold mb-2">Welcome to Surituk</p>
            <h1 className="text-3xl font-bold">Tell us a little about you</h1>
            <p className="text-sm text-muted-foreground mt-1">This stays private. You can change it later in Settings.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className="text-sm font-medium mb-1.5 block">Display name</label><Input required value={name} onChange={e => setName(e.target.value)} /></div>
            <div><label className="text-sm font-medium mb-1.5 block">Username</label><Input required value={username} onChange={e => setUsername(e.target.value.toLowerCase())} /></div>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Gender</label>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Gender">
              {GENDERS.map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={gender === v} onClick={() => setGender(v)} data-testid={`gender-${v}`}
                  className={`h-10 px-4 rounded-full border text-sm flex items-center gap-1.5 transition-colors ${gender === v ? "border-primary bg-primary/15 text-primary" : "border-border hover:bg-white/5"}`}>
                  {gender === v && <Check className="w-3.5 h-3.5" />}{l}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Language</label>
            <div className="flex gap-2">
              {([["en", "English"], ["hi", "हिन्दी"]] as const).map(([v, l]) => (
                <button key={v} type="button" onClick={() => setLang(v)} className={`h-10 px-5 rounded-lg border text-sm ${lang === v ? "border-primary bg-primary/15 text-primary" : "border-border"}`}>{l}</button>
              ))}
            </div>
          </div>
          <label className="flex items-start gap-3 p-4 rounded-xl border border-border cursor-pointer">
            <Checkbox checked={isAdult} onCheckedChange={v => setIsAdult(v === true)} className="mt-0.5" />
            <span className="text-sm"><b>I am 18 or older.</b> <span className="text-muted-foreground">Shows series marked 18+ (mature content). Leave unticked to hide them.</span></span>
          </label>
          {err && <p className="text-sm text-red-400">{err}</p>}
          <Button type="submit" disabled={busy} className="w-full h-11 font-semibold" data-testid="welcome-next-1">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Next"}</Button>
        </form>
      )}

      {step === 2 && (
        <div className={card} data-testid="welcome-step-2">
          <Steps step={2} />
          <div>
            <h1 className="text-3xl font-bold">What do you love to read?</h1>
            <p className="text-sm text-muted-foreground mt-1">Pick at least {MIN_GENRES} — we’ll suggest stories you’ll enjoy.</p>
          </div>
          <GenrePicker value={genres} onChange={setGenres} max={10} big />
          <p className="text-xs text-muted-foreground">{genres.length} selected</p>
          {err && <p className="text-sm text-red-400">{err}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="h-11" onClick={() => { setErr(""); setStep(1); }}><ArrowLeft className="w-4 h-4 mr-1" /> Back</Button>
            <Button type="button" disabled={busy} className="flex-1 h-11 font-semibold" onClick={saveInterests} data-testid="welcome-next-2">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Show my stories"}</Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className={card} data-testid="welcome-step-3">
          <Steps step={3} />
          <div>
            <h1 className="text-3xl font-bold flex items-center gap-2"><Sparkles className="w-7 h-7 text-accent" /> Picked for you</h1>
            <p className="text-sm text-muted-foreground mt-1">Based on what you like: {genres.join(", ")}. You’ll find more under <b>For You</b> on the home page.</p>
          </div>
          {picks.isLoading ? (
            <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          ) : picks.data?.items.length ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 [&>a]:w-auto" data-testid="welcome-picks">
              {picks.data.items.slice(0, 6).map(m => <SeriesTile key={m.id} m={m} />)}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-6 text-center">New stories in your genres are on the way. Meanwhile, explore everything on Surituk.</p>
          )}
          {err && <p className="text-sm text-red-400">{err}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="h-11" onClick={() => setStep(2)}><ArrowLeft className="w-4 h-4 mr-1" /> Change</Button>
            <Button type="button" disabled={busy} className="flex-1 h-11 font-semibold" onClick={finish} data-testid="welcome-finish">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Start reading"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
