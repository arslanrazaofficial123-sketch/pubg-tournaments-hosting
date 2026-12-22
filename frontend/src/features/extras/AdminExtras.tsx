"use client";

import { useCallback, useEffect, useState } from "react";
import {
  adminDeleteSponsor, adminGetExtras, adminGetReferrals, adminListDisputes, adminListSponsors, adminPayToWallet, adminSaveExtras,
  adminSavePayouts, adminSaveSponsor, adminSetReferralBonus, adminUpdateDispute, adminWaMessage, adminWaStatus, adminWaTest,
  type AdminDispute, type AdminExtras, type AdminSponsor, type Payout, type ReferralAdmin, type WaStatus,
} from "@/services/api/extras";

type Notify = (message: string, type: "success" | "error" | "info" | "warning") => void;
interface TournamentLite { id: string; title: string }

const input = "w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary";
const btn = "min-h-[40px] cursor-pointer rounded-full px-4 text-xs font-bold uppercase tracking-wider disabled:opacity-50";
const card = "rounded-2xl border border-border bg-white/[0.02] p-5";
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/* ------------------------------------------------------------------ Event extras */
export function EventExtrasPanel({ tournaments, notify }: { tournaments: TournamentLite[]; notify: Notify }) {
  const [tid, setTid] = useState(tournaments[0]?.id || "");
  const [ex, setEx] = useState<AdminExtras | null>(null);
  const [lines, setLines] = useState<Payout[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    try { const r = await adminGetExtras(id); setEx(r); setLines(r.payouts || []); } catch (e) { notify(msg(e), "error"); }
  }, [notify]);
  useEffect(() => { void load(tid); }, [tid, load]);

  const save = async () => {
    if (!ex) return;
    setBusy(true);
    try {
      const r = await adminSaveExtras(tid, { groupLink: ex.groupLink, streamUrl: ex.streamUrl, replays: ex.replays, livePublic: ex.livePublic });
      setEx({ ...ex, ...r, teams: ex.teams });
      notify("Event links saved.", "success");
    } catch (e) { notify(msg(e), "error"); } finally { setBusy(false); }
  };
  const savePayouts = async () => {
    setBusy(true);
    try { setLines(await adminSavePayouts(tid, lines)); notify("Prize table saved.", "success"); } catch (e) { notify(msg(e), "error"); } finally { setBusy(false); }
  };
  const payWallet = async (p: Payout) => {
    if (!window.confirm(`Pay Rs ${p.amount} to the wallet of ${p.teamName || "this team"}'s captain? This cannot be undone.`)) return;
    setBusy(true);
    try { await adminPayToWallet(tid, p.id); notify("Paid to the captain's wallet.", "success"); await load(tid); } catch (e) { notify(msg(e), "error"); } finally { setBusy(false); }
  };
  const setLine = (i: number, patch: Partial<Payout>) => setLines((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className={card}>
        <label className="text-xs font-bold uppercase tracking-wider text-text-primary/60" htmlFor="ex-t">Tournament</label>
        <select id="ex-t" className={`${input} mt-2`} value={tid} onChange={(e) => setTid(e.target.value)}>
          {tournaments.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
      </div>

      {ex && (
        <>
          <div className={`${card} space-y-3`}>
            <h3 className="text-base font-bold text-text-primary">Group link, stream and replays</h3>
            <input className={input} aria-label="Group link" placeholder="WhatsApp / Discord group link (approved teams get it automatically)" value={ex.groupLink} onChange={(e) => setEx({ ...ex, groupLink: e.target.value })} />
            <input className={input} aria-label="Stream link" placeholder="Live stream link (YouTube / Facebook)" value={ex.streamUrl} onChange={(e) => setEx({ ...ex, streamUrl: e.target.value })} />
            <div className="space-y-2">
              {ex.replays.map((r, i) => (
                <div key={i} className="flex flex-wrap gap-2">
                  <input className={`${input} sm:w-1/3`} aria-label="Replay title" placeholder="Title (e.g. Day 1 replay)" value={r.title} onChange={(e) => setEx({ ...ex, replays: ex.replays.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                  <input className={`${input} flex-1`} aria-label="Replay link" placeholder="https://..." value={r.url} onChange={(e) => setEx({ ...ex, replays: ex.replays.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />
                  <button type="button" className={`${btn} border border-red-500/40 text-red-400`} onClick={() => setEx({ ...ex, replays: ex.replays.filter((_, j) => j !== i) })}>Remove</button>
                </div>
              ))}
              <button type="button" className={`${btn} border border-border text-text-primary/80`} onClick={() => setEx({ ...ex, replays: [...ex.replays, { title: "", url: "" }] })}>+ Add replay</button>
            </div>
            <label className="flex items-center gap-2 text-sm text-text-primary/80">
              <input type="checkbox" checked={ex.livePublic} onChange={(e) => setEx({ ...ex, livePublic: e.target.checked })} /> Show the public live points page (/live/{tid.slice(0, 8)}...)
            </label>
            <button type="button" disabled={busy} onClick={save} className={`${btn} bg-accent text-bg-primary`}>Save links</button>
          </div>

          <div className={`${card} space-y-3`}>
            <h3 className="text-base font-bold text-text-primary">Prize payouts</h3>
            <p className="text-xs text-text-primary/55">Teams see only their own prize line. &quot;Pay to wallet&quot; credits the captain&apos;s website wallet once; for bank/JazzCash payments mark the line as paid by hand. Payments are never verified automatically.</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs uppercase text-text-primary/50"><tr><th className="p-2">Place</th><th className="p-2">Team</th><th className="p-2">Amount (Rs)</th><th className="p-2">Method</th><th className="p-2">Paid</th><th className="p-2" /></tr></thead>
                <tbody>
                  {lines.map((p, i) => (
                    <tr key={p.id || i} className="border-t border-border/50">
                      <td className="p-2"><input className={input} aria-label="Place" value={p.place} onChange={(e) => setLine(i, { place: e.target.value })} placeholder="1st" /></td>
                      <td className="p-2">
                        <select className={input} aria-label="Team" value={p.registrationId} onChange={(e) => setLine(i, { registrationId: e.target.value })}>
                          <option value="">Choose team</option>
                          {ex.teams.map((t) => <option key={t.id} value={t.id}>{t.teamName}</option>)}
                        </select>
                      </td>
                      <td className="p-2"><input type="number" min={0} className={input} aria-label="Amount" value={p.amount} onChange={(e) => setLine(i, { amount: Number(e.target.value) })} /></td>
                      <td className="p-2"><input className={input} aria-label="Method" value={p.method} onChange={(e) => setLine(i, { method: e.target.value })} placeholder="JazzCash / Bank" /></td>
                      <td className="p-2"><input type="checkbox" aria-label="Paid" checked={p.paid} onChange={(e) => setLine(i, { paid: e.target.checked })} /></td>
                      <td className="p-2 whitespace-nowrap">
                        {p.id && !p.paid && p.registrationId && p.amount > 0 && <button type="button" disabled={busy} onClick={() => payWallet(p)} className={`${btn} border border-accent text-accent`}>Pay to wallet</button>}
                        <button type="button" className={`${btn} text-red-400`} onClick={() => setLines((l) => l.filter((_, j) => j !== i))}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2">
              <button type="button" className={`${btn} border border-border text-text-primary/80`} onClick={() => setLines((l) => [...l, { id: "", place: "", registrationId: "", teamName: "", amount: 0, paid: false, method: "", note: "" }])}>+ Add prize line</button>
              <button type="button" disabled={busy} onClick={savePayouts} className={`${btn} bg-accent text-bg-primary`}>Save prize table</button>
            </div>
            <p className="text-xs text-text-primary/50">Save the table first, then &quot;Pay to wallet&quot; appears on saved lines.</p>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Sponsors */
const emptySponsor: Partial<AdminSponsor> = { name: "", logo: "", link: "", tier: "partner", note: "", active: true, order: 0 };
const readFile = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("read")); r.readAsDataURL(f); });

export function SponsorsPanel({ notify }: { notify: Notify }) {
  const [rows, setRows] = useState<AdminSponsor[]>([]);
  const [form, setForm] = useState<Partial<AdminSponsor>>(emptySponsor);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setRows(await adminListSponsors()); } catch (e) { notify(msg(e), "error"); } }, [notify]);
  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await adminSaveSponsor(form); setForm(emptySponsor); notify("Sponsor saved.", "success"); await load(); } catch (er) { notify(msg(er), "error"); } finally { setBusy(false); }
  };
  const del = async (s: AdminSponsor) => {
    if (!window.confirm(`Delete sponsor "${s.name}"?`)) return;
    try { await adminDeleteSponsor(s.id); await load(); } catch (er) { notify(msg(er), "error"); }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <form onSubmit={save} className={`${card} space-y-3`}>
        <h3 className="text-base font-bold text-text-primary">{form.id ? "Edit sponsor" : "Add sponsor"}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <input className={input} aria-label="Sponsor name" placeholder="Name" value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input className={input} aria-label="Sponsor link" placeholder="Website link (https://...)" value={form.link || ""} onChange={(e) => setForm({ ...form, link: e.target.value })} />
          <select className={input} aria-label="Tier" value={form.tier || "partner"} onChange={(e) => setForm({ ...form, tier: e.target.value })}>
            <option value="title">Title sponsor</option><option value="gold">Gold</option><option value="partner">Partner</option>
          </select>
          <input className={input} aria-label="Short note" placeholder="Short note (optional)" value={form.note || ""} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input type="file" accept="image/*" aria-label="Logo" className="text-xs file:mr-3 file:rounded file:border-0 file:bg-accent/15 file:px-3 file:py-1 file:text-accent" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, logo: await readFile(f) }); }} />
          {form.logo && <img src={form.logo} alt="" className="h-10 rounded bg-white/10 object-contain" />}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active !== false} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Show on the site</label>
        </div>
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={`${btn} bg-accent text-bg-primary`}>Save sponsor</button>
          {form.id && <button type="button" className={`${btn} border border-border`} onClick={() => setForm(emptySponsor)}>Cancel</button>}
        </div>
      </form>
      <div className={card}>
        {rows.length === 0 ? <p className="text-sm text-text-primary/55">No sponsors yet.</p> : (
          <ul className="divide-y divide-border/50">
            {rows.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                {s.logo ? <img src={s.logo} alt="" className="h-10 w-16 rounded bg-white/10 object-contain" /> : <div className="h-10 w-16 rounded bg-white/5" />}
                <div className="min-w-0 flex-1"><p className="truncate font-semibold text-text-primary">{s.name} <span className="text-xs uppercase text-text-primary/50">{s.tier}</span></p><p className="text-xs text-text-primary/50">{s.active ? "Visible" : "Hidden"} · {s.clicks} clicks</p></div>
                <button type="button" className={`${btn} border border-border`} onClick={() => setForm(s)}>Edit</button>
                <button type="button" className={`${btn} text-red-400`} onClick={() => del(s)}>Delete</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Complaints */
export function ComplaintsPanel({ notify }: { notify: Notify }) {
  const [rows, setRows] = useState<AdminDispute[]>([]);
  const [filter, setFilter] = useState("");
  const [replies, setReplies] = useState<Record<string, string>>({});
  const load = useCallback(async () => { try { setRows(await adminListDisputes(filter)); } catch (e) { notify(msg(e), "error"); } }, [filter, notify]);
  useEffect(() => { void load(); }, [load]);

  const act = async (d: AdminDispute, status: string) => {
    try { await adminUpdateDispute(d.id, { status, adminReply: replies[d.id] ?? d.adminReply }); notify("Updated. The team was notified.", "success"); await load(); } catch (e) { notify(msg(e), "error"); }
  };
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <select className={input} aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="">All complaints</option><option value="open">Open</option><option value="reviewing">Reviewing</option><option value="resolved">Resolved</option><option value="rejected">Rejected</option>
      </select>
      {rows.length === 0 && <p className={`${card} text-sm text-text-primary/55`}>No complaints.</p>}
      {rows.map((d) => (
        <div key={d.id} className={`${card} space-y-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold text-text-primary">{d.teamName} <span className="text-xs font-normal text-text-primary/50">{d.matchRef}</span></p><span className="text-xs font-bold uppercase text-accent">{d.status}</span></div>
          <p className="text-sm text-text-primary/80">{d.message}</p>
          {d.evidence && <a href={d.evidence} target="_blank" rel="noopener noreferrer" className="text-xs text-accent underline">Open screenshot</a>}
          <textarea className={`${input} min-h-[70px]`} aria-label="Reply" placeholder="Reply to the team..." value={replies[d.id] ?? d.adminReply} onChange={(e) => setReplies({ ...replies, [d.id]: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btn} border border-border`} onClick={() => act(d, "reviewing")}>Reviewing</button>
            <button type="button" className={`${btn} bg-accent text-bg-primary`} onClick={() => act(d, "resolved")}>Resolve</button>
            <button type="button" className={`${btn} border border-red-500/40 text-red-400`} onClick={() => act(d, "rejected")}>Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Referrals */
export function ReferralsPanel({ notify }: { notify: Notify }) {
  const [data, setData] = useState<ReferralAdmin | null>(null);
  const [bonus, setBonus] = useState("0");
  useEffect(() => { adminGetReferrals().then((d) => { setData(d); setBonus(String(d.bonus)); }).catch((e) => notify(msg(e), "error")); }, [notify]);
  const save = async () => {
    try { const d = await adminSetReferralBonus(Number(bonus) || 0); setData(d); notify(d.bonus > 0 ? `Referral bonus set to Rs ${d.bonus}.` : "Referral bonus is off.", "success"); } catch (e) { notify(msg(e), "error"); }
  };
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className={`${card} space-y-3`}>
        <h3 className="text-base font-bold text-text-primary">Referral bonus</h3>
        <p className="text-xs text-text-primary/55">When a team that used someone&apos;s code gets approved for the first time, the referrer&apos;s wallet gets this amount once. 0 = no reward (codes still work for counting).</p>
        <div className="flex gap-2"><input type="number" min={0} className={input} aria-label="Bonus" value={bonus} onChange={(e) => setBonus(e.target.value)} /><button type="button" onClick={save} className={`${btn} bg-accent text-bg-primary`}>Save</button></div>
      </div>
      <div className={card}>
        <h3 className="mb-2 text-base font-bold text-text-primary">Top referrers</h3>
        {!data || data.referrers.length === 0 ? <p className="text-sm text-text-primary/55">No referrals yet.</p> : (
          <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-text-primary/50"><tr><th className="p-2">Player</th><th className="p-2">Teams</th><th className="p-2">Approved</th><th className="p-2">Rewarded</th></tr></thead>
            <tbody>{data.referrers.map((r) => <tr key={r.uid} className="border-t border-border/50"><td className="p-2">{r.name || r.uid}</td><td className="p-2">{r.total}</td><td className="p-2">{r.approved}</td><td className="p-2">{r.rewarded}</td></tr>)}</tbody></table>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ WhatsApp status / test */
export function WhatsAppPanel({ notify }: { notify: Notify }) {
  const [st, setSt] = useState<WaStatus | null>(null);
  const [to, setTo] = useState("");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => { adminWaStatus().then(setSt).catch(() => setSt(null)); }, []);
  useEffect(() => { refresh(); const id = setInterval(refresh, 10_000); return () => clearInterval(id); }, [refresh]);

  const send = async () => {
    setBusy(true); setResult("");
    try {
      const r = await adminWaTest(to);
      if (!r.messageId) { setResult(r.how === "sent" ? "Sent." : "Message prepared."); return; }
      setResult("Queued. Waiting for your PC's WhatsApp sender...");
      for (let i = 0; i < 12; i++) {
        await new Promise((ok) => setTimeout(ok, 2500));
        const m = await adminWaMessage(r.messageId);
        if (m.status === "sent") { setResult("Delivered by the sender."); notify("Test message sent.", "success"); refresh(); return; }
        if (m.status === "failed") { setResult(`Failed: ${m.error || "unknown error"}`); return; }
      }
      setResult("Still waiting. Start wa-gateway/start.bat on your PC and keep it open.");
    } catch (e) { setResult(msg(e)); } finally { setBusy(false); refresh(); }
  };

  const dot = (ok: boolean) => <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${ok ? "bg-green-400" : "bg-red-400"}`} />;
  return (
    <div className={`${card} space-y-3`}>
      <h3 className="text-base font-bold text-text-primary">WhatsApp sender</h3>
      {st ? (
        <ul className="space-y-1 text-sm text-text-primary/80">
          <li>{dot(st.configured)} Server key {st.configured ? "set" : "missing (WA_GATEWAY_SECRET)"}</li>
          <li>{dot(st.gatewayOnline)} PC sender {st.gatewayOnline ? "online" : "offline"}{st.lastSeenSecondsAgo !== null ? ` (seen ${st.lastSeenSecondsAgo}s ago)` : ""}</li>
          <li>{dot(st.gatewayConnected)} WhatsApp {st.gatewayConnected ? `linked${st.number ? ` (${st.number})` : ""}` : "not linked"}</li>
          <li className="text-xs text-text-primary/55">Waiting: {st.pending} · Sent: {st.sent} · Failed: {st.failed}</li>
        </ul>
      ) : <p className="text-sm text-text-primary/55">Status unavailable.</p>}
      <div className="flex gap-2">
        <input className={input} aria-label="Test number" inputMode="tel" placeholder="03xx1234567" value={to} onChange={(e) => setTo(e.target.value)} />
        <button type="button" disabled={busy || to.replace(/\D/g, "").length < 10} onClick={send} className={`${btn} bg-accent text-bg-primary whitespace-nowrap`}>Send test</button>
      </div>
      {result && <p role="status" className="text-sm text-text-primary/80">{result}</p>}
    </div>
  );
}
