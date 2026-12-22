"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check } from "lucide-react";
import { ContentPage } from "@/components/layout/ContentPage";
import { trackOrder, type TrackedOrder } from "@/services/api/extras";

const input = "w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary";

function Tracker() {
  const qs = useSearchParams();
  const [id, setId] = useState(qs.get("id") || "");
  const [last4, setLast4] = useState("");
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const lookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true); setError(""); setOrder(null);
    try { setOrder(await trackOrder(id.trim(), last4.trim())); } catch (er) { setError(er instanceof Error ? er.message : "Order not found."); } finally { setBusy(false); }
  };
  useEffect(() => { document.title = "Track your UC order"; }, []);

  const bad = order && (order.status === "failed" || order.status === "refunded");
  const at = order ? Math.max(0, order.steps.indexOf(order.status)) : 0;
  return (
    <>
      <form onSubmit={lookup} className="max-w-md space-y-3 rounded-xl border border-border bg-bg-secondary p-6">
        <input className={input} aria-label="Order number" placeholder="Order number" value={id} onChange={(e) => setId(e.target.value)} required />
        <input className={input} aria-label="Last 4 digits of your WhatsApp number" placeholder="Last 4 digits of your WhatsApp number" inputMode="numeric" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))} required />
        <button type="submit" disabled={busy || last4.length < 4 || !id.trim()} className="min-h-[44px] cursor-pointer rounded-full bg-accent px-6 text-xs font-bold uppercase tracking-wider text-bg-primary disabled:opacity-50">{busy ? "Checking..." : "Track order"}</button>
        {error && <p role="alert" className="text-sm font-semibold text-red-400">{error}</p>}
      </form>
      {order && (
        <div className="max-w-xl space-y-4 rounded-xl border border-border bg-bg-secondary p-6" data-testid="order-result">
          <p className="text-sm text-text-primary/70">{order.packageLabel} · {order.ucAmount} UC · Rs {order.price}</p>
          {bad ? (
            <p className="rounded-lg bg-red-500/10 p-3 text-sm font-semibold text-red-300">Order {order.status}.{order.adminNote ? ` ${order.adminNote}` : ""}</p>
          ) : (
            <ol className="space-y-2">
              {order.steps.map((s, i) => (
                <li key={s} className={`flex items-center gap-3 text-sm ${i <= at ? "font-semibold text-text-primary" : "text-text-primary/40"}`}>
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${i <= at ? "bg-accent text-bg-primary" : "bg-white/10"}`}>{i <= at ? <Check className="h-3.5 w-3.5" /> : i + 1}</span>
                  <span className="capitalize">{s.replace(/_/g, " ")}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </>
  );
}

export default function TrackOrderPage() {
  return (
    <ContentPage heading="Track your UC order" description="Enter your order number and the last 4 digits of the WhatsApp number you used.">
      <Suspense fallback={null}><Tracker /></Suspense>
    </ContentPage>
  );
}
