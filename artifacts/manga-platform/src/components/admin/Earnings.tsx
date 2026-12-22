import { Fragment, useMemo, useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ChevronDown, ChevronRight, Lock, Check, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { card, Pill, Empty, Act, useConfirm, timeAgo } from "./shared";

type Creator = { id: number; name: string; slug: string | null; type: string; status: string; ownerUserId: number | null; views: number; stories: { mangaId: number; title: string; views: number }[] };
type Line = { id: number; creatorId: number; creatorName: string; views: number; amountPaise: number; status: string; paidRef: string | null; paidAt: string | null };
type Data = {
  month: string; finished: boolean; totalViews: number; creators: Creator[]; defaultPct: number;
  statement: null | { id: number; month: string; revenuePaise: number; creatorPct: number; totalViews: number; createdAt: string; lines: Line[] };
  statements: { month: string; revenuePaise: number }[];
};

const rs = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n = (x: number) => x.toLocaleString("en-IN");
const prevMonth = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const label = (m: string) => new Date(m + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

async function exportCsv(month: string) {
  const token = localStorage.getItem("surituk.token") ?? "";
  const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
  const r = await fetch(`${base}/api/admin/earnings/export?month=${month}`, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) { alert("Export failed"); return; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = `surituk-earnings-${month}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * Admin → Earnings. Reads are counted per creator per day (one per reader per chapter per day, never the creator's own).
 * After a month ends, enter what AdSense paid for it; each creator's share = pool × their reads ÷ all reads. The statement is then frozen.
 */
export function Earnings() {
  const qc = useQueryClient();
  const { ask, node } = useConfirm();
  const [month, setMonth] = useState(prevMonth());
  const [open, setOpen] = useState<number | null>(null);
  const [revenue, setRevenue] = useState("");
  const [pct, setPct] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["admin-earnings", month], queryFn: () => api<Data>(`/admin/earnings?month=${month}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-earnings"] });

  const share = Number(pct || data?.defaultPct || 75);
  const pool = Math.round((Number(revenue) || 0) * 100 * share / 100);
  const preview = useMemo(() => new Map((data?.creators ?? []).map(c => [c.id, data!.totalViews ? Math.floor(pool * c.views / data!.totalViews) : 0])), [data, pool]);
  const st = data?.statement;
  const lineBy = new Map((st?.lines ?? []).map(l => [l.creatorId, l]));
  const paidSum = (st?.lines ?? []).filter(l => l.status === "paid").reduce((s, l) => s + l.amountPaise, 0);
  const dueSum = (st?.lines ?? []).reduce((s, l) => s + l.amountPaise, 0);

  async function freeze() {
    setErr(""); setBusy(true);
    try { await api("/admin/earnings/statement", { body: { month, revenueRupees: Number(revenue), creatorPct: share } }); setRevenue(""); refresh(); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground max-w-3xl">
        Every counted read is saved per creator, per story, per day: one read per reader per chapter per day, and a creator’s own reads never count.
        When a month ends, enter what AdSense paid for it — each creator gets the creators’ pool × <b>their reads ÷ all reads</b>. The statement is then frozen, so the numbers never change later.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <div><label className="text-xs text-muted-foreground block mb-1">Month</label>
          <Input type="month" value={month} max={new Date().toISOString().slice(0, 7)} onChange={e => e.target.value && setMonth(e.target.value)} className="w-48" data-testid="earn-month" /></div>
        <Button variant="outline" onClick={() => exportCsv(month)} data-testid="earn-export"><Download className="w-4 h-4 mr-1.5" /> Export CSV</Button>
        {(data?.statements ?? []).length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-xs">{data!.statements.map(s => (
            <button key={s.month} onClick={() => setMonth(s.month)} className={`px-2.5 py-1 rounded-full border ${s.month === month ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>{s.month}</button>
          ))}</div>
        )}
      </div>

      {isLoading || !data ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className={`${card} p-4`}><p className="text-2xl font-bold">{n(data.totalViews)}</p><p className="text-xs text-muted-foreground">Counted reads · {label(month)}</p></div>
            <div className={`${card} p-4`}><p className="text-2xl font-bold">{data.creators.length}</p><p className="text-xs text-muted-foreground">Creators with reads</p></div>
            <div className={`${card} p-4`}><p className="text-2xl font-bold">{st ? rs(st.revenuePaise) : "—"}</p><p className="text-xs text-muted-foreground">Ad earnings entered</p></div>
            <div className={`${card} p-4`}><p className="text-2xl font-bold">{st ? `${rs(paidSum)} / ${rs(dueSum)}` : "—"}</p><p className="text-xs text-muted-foreground">Paid so far</p></div>
          </div>

          {!st && (
            <div className={`${card} p-4 space-y-3`} data-testid="earn-freeze">
              {!data.finished ? (
                <p className="text-sm text-muted-foreground"><Lock className="w-4 h-4 inline mr-1" /> {label(month)} isn’t over yet — reads are still being counted. Create the statement after the month ends.</p>
              ) : (
                <>
                  <p className="text-sm font-semibold">Create the statement for {label(month)}</p>
                  <div className="flex flex-wrap items-end gap-3">
                    <div><label className="text-xs text-muted-foreground block mb-1">AdSense earnings for this month (₹)</label>
                      <Input inputMode="decimal" value={revenue} onChange={e => setRevenue(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 12500" className="w-52" data-testid="earn-revenue" /></div>
                    <div><label className="text-xs text-muted-foreground block mb-1">Creators’ share (%)</label>
                      <Input inputMode="numeric" value={pct} onChange={e => setPct(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder={String(data.defaultPct)} className="w-28" /></div>
                    <Button disabled={busy || !Number(revenue) || !data.totalViews} data-testid="earn-create"
                      onClick={() => ask({ title: `Freeze ${label(month)}?`, body: `${rs(Number(revenue) * 100)} earned → ${rs(pool)} to creators (${share}%), split over ${n(data.totalViews)} reads. You can undo it only until someone is marked paid.`, confirmLabel: "Create statement", run: freeze })}>
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Lock className="w-4 h-4 mr-1.5" /> Create statement</>}
                    </Button>
                  </div>
                  {Number(revenue) > 0 && <p className="text-xs text-muted-foreground">Preview below: creators’ pool {rs(pool)}, Surituk keeps {rs(Math.round(Number(revenue) * 100) - pool)}.</p>}
                  {err && <p className="text-sm text-red-400">{err}</p>}
                </>
              )}
            </div>
          )}

          {st && (
            <div className={`${card} p-4 flex flex-wrap items-center gap-3 text-sm`}>
              <Pill tone="green">Frozen</Pill>
              <span>{rs(st.revenuePaise)} earned · creators {st.creatorPct}% = {rs(Math.floor(st.revenuePaise * st.creatorPct / 100))} · {n(st.totalViews)} reads · made {timeAgo(st.createdAt)}</span>
              {paidSum === 0 && <span className="ml-auto"><Act danger onClick={() => ask({ title: "Remove this statement?", body: "Use this if the earnings figure was wrong. You can create it again.", confirmLabel: "Remove", danger: true, run: () => api(`/admin/earnings/statement/${st.id}`, { method: "DELETE" }).then(refresh) })}><Trash2 className="w-3.5 h-3.5" />Remove</Act></span>}
            </div>
          )}

          {data.creators.length === 0 ? <Empty>No counted reads in {label(month)}.</Empty> : (
            <div className={`${card} overflow-x-auto`}>
              <table className="w-full text-sm" data-testid="earn-table">
                <thead><tr className="text-left text-xs text-muted-foreground border-b border-border">
                  <th className="p-3">Creator</th><th className="p-3 text-right">Reads</th><th className="p-3 text-right">Share</th><th className="p-3 text-right">Amount</th><th className="p-3">Payment</th>
                </tr></thead>
                <tbody>
                  {data.creators.map(c => {
                    const l = lineBy.get(c.id);
                    const amt = l ? l.amountPaise : preview.get(c.id) ?? 0;
                    return (
                      <Fragment key={c.id}>
                        <tr className="border-b border-border/60">
                          <td className="p-3">
                            <button onClick={() => setOpen(open === c.id ? null : c.id)} className="inline-flex items-center gap-1.5 font-medium hover:text-primary">
                              {open === c.id ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}{c.name}
                            </button>
                            <span className="ml-2 text-xs text-muted-foreground">{c.type === "studio" ? "Studio" : "Creator"}</span>
                            {c.status !== "approved" && <span className="ml-2"><Pill tone="red">{c.status}</Pill></span>}
                          </td>
                          <td className="p-3 text-right tabular-nums">{n(c.views)}</td>
                          <td className="p-3 text-right tabular-nums">{data.totalViews ? (100 * c.views / data.totalViews).toFixed(2) : "0"}%</td>
                          <td className="p-3 text-right tabular-nums">{st || Number(revenue) ? rs(amt) : "—"}</td>
                          <td className="p-3">
                            {!l ? <span className="text-xs text-muted-foreground">{st ? "—" : "after statement"}</span>
                              : l.status === "paid" ? (
                                <span className="inline-flex items-center gap-2"><Pill tone="green">Paid</Pill><span className="text-xs text-muted-foreground">{l.paidRef ?? ""}</span>
                                  <button className="text-xs underline text-muted-foreground" onClick={() => ask({ title: "Mark as unpaid?", confirmLabel: "Mark unpaid", run: () => api(`/admin/earnings/lines/${l.id}`, { method: "PATCH", body: { paid: false } }).then(refresh) })}>undo</button></span>
                              ) : (
                                <Act testid={`earn-pay-${c.id}`} onClick={() => ask({ title: `Mark ${rs(l.amountPaise)} to ${c.name} as paid?`, body: "They get a notification. Add the UPI / bank reference so both sides can match it later.", reasonLabel: "UPI / bank reference (optional)", confirmLabel: "Mark paid", run: r => api(`/admin/earnings/lines/${l.id}`, { method: "PATCH", body: { paid: true, ref: r } }).then(refresh) })}><Check className="w-3.5 h-3.5" />Mark paid</Act>
                              )}
                          </td>
                        </tr>
                        {open === c.id && c.stories.map(s => (
                          <tr key={s.mangaId} className="text-xs text-muted-foreground border-b border-border/40">
                            <td className="pl-10 py-2"><Link href={`/manga/${s.mangaId}`} className="hover:text-foreground">{s.title}</Link></td>
                            <td className="py-2 pr-3 text-right tabular-nums">{n(s.views)}</td><td colSpan={3} />
                          </tr>
                        ))}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {node}
    </div>
  );
}
