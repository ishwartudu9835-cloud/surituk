import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api";

type Data = {
  months: { month: string; views: number }[];
  statements: { month: string; views: number; amount_paise: number; status: string; paid_at: string | null }[];
};
const label = (m: string) => new Date(m + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

/** Creator Studio → Earnings: the same counted reads the admin pays from, month by month, and each paid statement. */
export function CreatorEarnings() {
  const { data, isLoading, error } = useQuery({ queryKey: ["pro-earnings"], queryFn: () => api<Data>("/pro/earnings") });
  if (isLoading) return <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>;
  if (error) return <p className="text-sm text-muted-foreground">{(error as Error).message}</p>;
  const st = new Map((data?.statements ?? []).map(s => [s.month, s]));
  const months = [...new Set([...(data?.months ?? []).map(m => m.month), ...st.keys()])].sort().reverse();
  const views = new Map((data?.months ?? []).map(m => [m.month, m.views]));
  return (
    <div>
      <h1 className="text-3xl font-bold mb-2">Earnings</h1>
      <p className="text-sm text-muted-foreground mb-6 max-w-2xl">
        Counted reads: one per reader per chapter per day — your own team’s reads don’t count. After each month ends, Surituk shares the month’s ad earnings with creators by their share of reads, and your amount shows here.
      </p>
      {months.length === 0 ? <p className="text-sm text-muted-foreground">No counted reads yet.</p> : (
        <div className="rounded-xl border border-border bg-card/40 overflow-x-auto">
          <table className="w-full text-sm" data-testid="creator-earnings">
            <thead><tr className="text-left text-xs text-muted-foreground border-b border-border"><th className="p-3">Month</th><th className="p-3 text-right">Counted reads</th><th className="p-3 text-right">Amount</th><th className="p-3">Status</th></tr></thead>
            <tbody>{months.map(m => {
              const s = st.get(m);
              return (
                <tr key={m} className="border-b border-border/60">
                  <td className="p-3">{label(m)}</td>
                  <td className="p-3 text-right tabular-nums">{(s?.views ?? views.get(m) ?? 0).toLocaleString("en-IN")}</td>
                  <td className="p-3 text-right tabular-nums">{s ? "₹" + (s.amount_paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "—"}</td>
                  <td className="p-3 text-xs">{s ? (s.status === "paid" ? <span className="text-green-400">Paid</span> : "Calculated — payment pending") : "Counting"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
