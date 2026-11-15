import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, EyeOff, AlertOctagon, ExternalLink, X } from "lucide-react";
import { api } from "@/lib/api";
import { card, timeAgo, Filters, Empty, Pill, useConfirm, Act } from "./shared";

/* ---------------- Upload review (Copyright Shield) ---------------- */

type Flag = { kind: string; detail: string; links?: string[] };
type Ch = {
  id: number; title: string; chapterNumber: number; pages: string[]; pageCount: number; createdAt: string; flags: Flag[];
  mangaId: number; mangaTitle: string; mangaSlug: string | null; adminHidden: boolean; creatorId: number; creatorName: string; creatorSlug: string | null;
};
const FLAG_LABEL: Record<string, string> = {
  web_match: "Found on the internet", duplicate: "Same as another creator's pages", words: "Suspicious words",
  known_title: "Famous title", new_creator: "New creator", banned_copy: "Removed before",
};

export function FirstChapters() {
  const qc = useQueryClient();
  const { ask, node } = useConfirm();
  const [open, setOpen] = useState<number | null>(null);
  const { data } = useQuery({ queryKey: ["admin-chapter-review"], queryFn: () => api<{ webSearch: boolean; items: Ch[] }>("/admin/chapter-review") });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-chapter-review"] }); qc.invalidateQueries({ queryKey: ["admin-dashboard"] }); };
  const ok = (id: number) => api(`/admin/chapter-review/${id}`, { body: {} }).then(refresh);
  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground max-w-2xl">
        Chapters held by the copyright check wait here and <b>readers can't see them</b> until you approve. Open the pages and check they're original.
        Copied? Press <b>Copyright — remove</b>: the chapter is deleted, its pages are fingerprinted so they can never be uploaded again under any name, and the creator gets a strike.
      </p>
      {data && !data.webSearch && (
        <p className="text-xs rounded-lg border border-amber-500/30 bg-amber-500/[0.06] p-3 text-amber-100" data-testid="websearch-off">
          Internet search is off — add <code>GOOGLE_VISION_API_KEY</code> on Render to also check if pages already exist on other websites.
        </p>
      )}
      <ul className="space-y-3">
        {items.map(c => {
          const serious = c.flags.filter(f => f.kind !== "new_creator");
          return (
            <li key={c.id} className={`${card} p-4 space-y-3 ${serious.length ? "border-red-500/40" : ""}`} data-testid={`review-chapter-${c.id}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/manga/${c.mangaSlug ?? c.mangaId}/chapter/${c.id}`} className="font-semibold hover:text-primary inline-flex items-center gap-1.5">{c.mangaTitle} — Chapter {c.chapterNumber}: {c.title}<ExternalLink className="w-3.5 h-3.5" /></Link>
                {c.adminHidden && <Pill tone="red">Story unlisted</Pill>}
                <span className="text-xs text-muted-foreground ml-auto">{timeAgo(c.createdAt)}</span>
              </div>
              <p className="text-xs text-muted-foreground">by <Link href={`/creator/${c.creatorSlug ?? c.creatorId}`} className="hover:text-foreground">{c.creatorName}</Link> — {c.pageCount} pages</p>
              {c.flags.length > 0 && (
                <ul className="space-y-1.5" data-testid={`flags-${c.id}`}>
                  {c.flags.map((f, i) => (
                    <li key={i} className="text-sm flex flex-wrap gap-x-2 gap-y-1 items-start">
                      <Pill tone={f.kind === "new_creator" ? "amber" : "red"}>{FLAG_LABEL[f.kind] ?? f.kind}</Pill>
                      <span className="text-foreground/90">{f.detail}</span>
                      {f.links?.length ? <span className="w-full flex flex-col gap-0.5 pl-1">{f.links.map(l => <a key={l} href={l} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline truncate">{l}</a>)}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex gap-2 overflow-x-auto no-scrollbar">
                {(open === c.id ? c.pages : c.pages.slice(0, 6)).map((src, i) => <a key={i} href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt={`Page ${i + 1}`} className="h-28 w-20 object-cover rounded-md border border-border shrink-0" /></a>)}
                {open !== c.id && c.pageCount > 6 && <button onClick={() => setOpen(c.id)} className="h-28 w-20 shrink-0 rounded-md border border-dashed border-border text-xs text-muted-foreground">+{c.pageCount - 6} more</button>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Act onClick={() => ok(c.id)} testid={`review-ok-${c.id}`}><Check className="w-3.5 h-3.5" />Original — publish</Act>
                <Act danger testid={`review-copyright-${c.id}`} onClick={() => ask({ title: "Remove as copied work?", body: "The chapter is deleted, its pages are blocked from ever being uploaded again (under any name), and the creator gets a strike. 3 strikes suspends them.", reasonLabel: "What is it copied from? (sent to the creator)", confirmLabel: "Remove + strike", danger: true, run: async r => { await api(`/admin/chapter-review/${c.id}/reject`, { body: { copyright: true, reason: r } }); refresh(); } })}><AlertOctagon className="w-3.5 h-3.5" />Copyright — remove</Act>
                <Act danger onClick={() => ask({ title: "Reject this chapter?", body: "Deleted without a strike — for poor quality or rule problems that aren't copying.", reasonLabel: "Reason (sent to the creator)", confirmLabel: "Reject", danger: true, run: async r => { await api(`/admin/chapter-review/${c.id}/reject`, { body: { copyright: false, reason: r } }); refresh(); } })}><X className="w-3.5 h-3.5" />Reject</Act>
                {!c.adminHidden && <Act danger onClick={() => ask({ title: `Unlist all of “${c.mangaTitle}”?`, body: "Readers can't see the whole story any more. The creator gets a notice with your reason.", reasonLabel: "Reason (sent to the creator)", confirmLabel: "Unlist story", danger: true, run: async r => { await api(`/admin/stories/${c.mangaId}`, { method: "PATCH", body: { adminHidden: true, adminNote: r } }); refresh(); } })}><EyeOff className="w-3.5 h-3.5" />Unlist whole story</Act>}
              </div>
            </li>
          );
        })}
      </ul>
      {data && items.length === 0 && <Empty>Nothing waiting. Held uploads show up here.</Empty>}
      {node}
    </div>
  );
}

/* ---------------- Ownership transfers ---------------- */

type T = { id: number; creatorId: number; studio: string | null; note: string | null; status: string; createdAt: string; from: { displayName: string; email: string | null } | null; to: { displayName: string; email: string | null } | null };

export function Transfers() {
  const qc = useQueryClient();
  const { ask, node } = useConfirm();
  const [status, setStatus] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const { data } = useQuery({ queryKey: ["admin-transfers", status], queryFn: () => api<T[]>(`/admin/transfers?status=${status}`) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin-transfers"] }); qc.invalidateQueries({ queryKey: ["admin-dashboard"] }); qc.invalidateQueries({ queryKey: ["admin-creators"] }); };
  return (
    <div className="space-y-4">
      <Filters value={status} onChange={setStatus} options={[["pending", "Waiting"], ["approved", "Approved"], ["rejected", "Rejected"], ["all", "All"]]} />
      <ul className="space-y-3">
        {data?.map(t => (
          <li key={t.id} className={`${card} p-4 space-y-2`} data-testid={`transfer-${t.id}`}>
            <p className="font-semibold">{t.studio}</p>
            <p className="text-sm">From <b>{t.from?.displayName}</b> <span className="text-muted-foreground">({t.from?.email})</span> to <b>{t.to?.displayName}</b> <span className="text-muted-foreground">({t.to?.email})</span></p>
            {t.note && <p className="text-sm bg-white/[0.03] rounded-lg p-2.5">“{t.note}”</p>}
            <p className="text-xs text-muted-foreground">Asked {timeAgo(t.createdAt)}{t.status !== "pending" ? ` — ${t.status}` : ""}</p>
            {t.status === "pending" && (
              <div className="flex flex-wrap gap-2">
                <Act testid={`approve-transfer-${t.id}`} onClick={() => ask({ title: "Approve the transfer?", body: "The new owner gets full control. The old owner becomes a manager.", confirmLabel: "Approve", run: () => api(`/admin/transfers/${t.id}`, { body: { approve: true } }).then(refresh) })}><Check className="w-3.5 h-3.5" />Approve</Act>
                <Act danger onClick={() => ask({ title: "Reject the transfer?", reasonLabel: "Reason (sent to the owner)", confirmLabel: "Reject", danger: true, run: r => api(`/admin/transfers/${t.id}`, { body: { approve: false, reason: r } }).then(refresh) })}><X className="w-3.5 h-3.5" />Reject</Act>
              </div>
            )}
          </li>
        ))}
      </ul>
      {data?.length === 0 && <Empty>No transfers here.</Empty>}
      {node}
    </div>
  );
}

/* ---------------- Copyright log ---------------- */

type Offender = { id: number; name: string; slug: string | null; status: string; strikes: number; type: string; ownerUserId: number | null };
type LogEvent = {
  id: number; action: string; targetId: number | null; createdAt: string; adminName: string | null;
  details: { name?: string; reason?: string; strikes?: number; suspended?: boolean; source?: string; title?: string | null; bannedPages?: number } | null;
  creator: { id: number; name: string; slug: string | null; status: string; strikes: number; type: string } | null;
};

export function CopyrightLog() {
  const qc = useQueryClient();
  const { ask, node } = useConfirm();
  const [tab, setTab] = useState<"strikes" | "history">("strikes");
  const { data } = useQuery({ queryKey: ["admin-copyright-log"], queryFn: () => api<{ blockedPages: number; offenders: Offender[]; events: LogEvent[] }>("/admin/copyright-log") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-copyright-log"] });
  const label = (e: LogEvent) =>
    e.action === "creator.strike" ? `Strike ${e.details?.strikes ?? ""}/3${e.details?.suspended ? " — suspended" : ""}`
    : e.action === "creator.clear_strikes" ? "Strikes cleared"
    : e.action === "chapter.reject_copyright" ? `Chapter removed · ${e.details?.bannedPages ?? 0} pages blocked`
    : e.action === "story.delete" ? `Story removed · ${e.details?.bannedPages ?? 0} pages blocked`
    : `Chapter removed · ${e.details?.bannedPages ?? 0} pages blocked`;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <div className={`${card} p-3`}><p className="text-2xl font-bold">{data?.offenders.length ?? "–"}</p><p className="text-xs text-muted-foreground">Creators with strikes</p></div>
        <div className={`${card} p-3`}><p className="text-2xl font-bold">{data?.events.filter(e => e.action === "creator.strike").length ?? "–"}</p><p className="text-xs text-muted-foreground">Strikes given</p></div>
        <div className={`${card} p-3`}><p className="text-2xl font-bold">{data?.blockedPages ?? "–"}</p><p className="text-xs text-muted-foreground">Pages blocked forever</p></div>
      </div>
      <Filters value={tab} onChange={setTab} options={[["strikes", "Who has strikes", data?.offenders.length], ["history", "History"]]} />

      {tab === "strikes" && (
        <ul className="space-y-2" data-testid="offenders">
          {data?.offenders.map(o => (
            <li key={o.id} className={`${card} p-3 flex flex-wrap items-center gap-2`}>
              <Link href={`/creator/${o.slug ?? o.id}`} className="font-semibold hover:text-primary">{o.name}</Link>
              <span className="text-xs text-muted-foreground">{o.type === "studio" ? "Studio" : "Creator"}</span>
              <Pill tone={o.strikes >= 3 ? "red" : "amber"}>{o.strikes}/3 strikes</Pill>
              {o.status !== "approved" && <Pill tone="red">{o.status}</Pill>}
              <span className="ml-auto flex gap-2">
                {o.ownerUserId && <Link href={`/admin/users?id=${o.ownerUserId}`} className="text-xs text-muted-foreground hover:text-foreground self-center">Owner</Link>}
                <Act onClick={() => ask({ title: `Clear ${o.name}'s strikes?`, body: "Strikes go back to 0. It stays in the history.", confirmLabel: "Clear", run: () => api(`/admin/creators/${o.id}/clear-strikes`, { body: {} }).then(refresh) })}><X className="w-3.5 h-3.5" />Clear strikes</Act>
              </span>
            </li>
          ))}
          {data && data.offenders.length === 0 && <Empty>No creator has a strike right now.</Empty>}
        </ul>
      )}

      {tab === "history" && (
        <ul className="space-y-2" data-testid="copyright-history">
          {data?.events.map(e => (
            <li key={e.id} className={`${card} p-3 space-y-1`}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Pill tone={e.action === "creator.clear_strikes" ? "green" : "red"}>{label(e)}</Pill>
                {e.creator
                  ? <Link href={`/creator/${e.creator.slug ?? e.creator.id}`} className="font-semibold hover:text-primary">{e.creator.name}</Link>
                  : e.details?.name && <span className="font-semibold">{e.details.name}</span>}
                <span className="text-xs text-muted-foreground ml-auto">{timeAgo(e.createdAt)}{e.adminName ? ` · by ${e.adminName}` : ""}</span>
              </div>
              {e.details?.title && <p className="text-sm text-foreground/90">{e.details.title}</p>}
              {e.details?.reason && <p className="text-xs text-muted-foreground">Reason: {e.details.reason}</p>}
            </li>
          ))}
          {data && data.events.length === 0 && <Empty>Nothing yet. Every copyright removal and strike shows up here.</Empty>}
        </ul>
      )}
      {node}
    </div>
  );
}
