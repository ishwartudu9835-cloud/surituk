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
