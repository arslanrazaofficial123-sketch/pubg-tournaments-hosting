"use client";

import { useCallback, useEffect, useState } from "react";
import { Gift, MessageSquareWarning, Radio, Users } from "lucide-react";
import Link from "next/link";
import { fetchMyDisputes, fileDispute, type MyDispute, type MyExtras } from "@/services/api/extras";

interface Props { tournamentId: string; registrationId: string; teamName: string; extras: MyExtras | null }

const field = "w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary";

function readFile(f: File): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("read")); r.readAsDataURL(f); });
}

/** Group link, stream and replays, prize lines and the complaint form of one tournament, for the player's own team. */
export function TournamentExtrasCard({ tournamentId, registrationId, teamName, extras }: Props) {
  const [list, setList] = useState<MyDispute[]>([]);
  const [message, setMessage] = useState("");
  const [matchRef, setMatchRef] = useState("");
  const [shot, setShot] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try { setList((await fetchMyDisputes()).filter((d) => d.registrationId === registrationId)); } catch { setList([]); }
  }, [registrationId]);
  useEffect(() => { void load(); }, [load]);

  if (!extras) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setNote(null);
    try {
      await fileDispute({ registrationId, message: message.trim(), matchRef: matchRef.trim() || undefined, evidence: shot || undefined });
      setMessage(""); setMatchRef(""); setShot("");
      setNote({ ok: true, text: "Complaint sent. The organiser will answer here and you will get a notification." });
      await load();
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : "Could not send the complaint." });
    } finally { setBusy(false); }
  };

  const hasLinks = !!(extras.groupLink || extras.streamUrl || extras.replays.length);
  const statusColor: Record<string, string> = { open: "text-yellow-400", reviewing: "text-sky-300", resolved: "text-green-400", rejected: "text-red-400" };

  return (
    <div className="space-y-4">
      {(hasLinks || tournamentId) && (
        <div className="admin-card rounded-2xl border border-border bg-white/[0.02] p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><Radio className="h-5 w-5 text-accent" /> Event links</h3>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <Link href={`/live/${tournamentId}`} className="inline-flex min-h-[40px] items-center rounded-full border border-accent px-4 font-semibold text-accent">Live points table</Link>
            {extras.groupLink && <a href={extras.groupLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-4 font-semibold text-bg-primary"><Users className="h-4 w-4" /> Join the tournament group</a>}
            {extras.streamUrl && <a href={extras.streamUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center rounded-full border border-border px-4 font-semibold text-text-primary/80">Watch the stream</a>}
            {extras.replays.map((r) => <a key={r.url} href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center rounded-full border border-border px-4 text-text-primary/70">{r.title || "Replay"}</a>)}
          </div>
        </div>
      )}

      {extras.payouts.length > 0 && (
        <div className="rounded-2xl border border-border bg-white/[0.02] p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><Gift className="h-5 w-5 text-accent" /> Your prize</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {extras.payouts.map((p, i) => (
              <li key={i} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2">
                <span className="font-semibold text-text-primary">{p.place || "Prize"} · Rs {p.amount.toLocaleString()}</span>
                <span className={p.paid ? "font-bold text-green-400" : "font-bold text-yellow-400"}>{p.paid ? `Paid${p.method ? ` (${p.method})` : ""}` : "Pending"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-white/[0.02] p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><MessageSquareWarning className="h-5 w-5 text-accent" /> Problem or complaint</h3>
        {extras.captain ? (
          <form onSubmit={submit} className="mt-3 space-y-3">
            <p className="text-xs text-text-primary/55">Wrong points, a missed kill, a rule problem? Tell the organiser here for {teamName}. Add a screenshot if you have one.</p>
            <input className={field} value={matchRef} onChange={(e) => setMatchRef(e.target.value)} placeholder="Which match? e.g. Day 1, Match 2 (optional)" aria-label="Match" maxLength={120} />
            <textarea className={`${field} min-h-[110px]`} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Describe the problem..." aria-label="Complaint" maxLength={2000} required />
            <input type="file" accept="image/*" aria-label="Screenshot" className="w-full text-xs text-text-primary/70 file:mr-3 file:rounded file:border-0 file:bg-accent/15 file:px-3 file:py-1 file:text-accent"
              onChange={async (e) => { const f = e.target.files?.[0]; setShot(f ? await readFile(f) : ""); }} />
            {note && <p role="status" className={`text-sm font-semibold ${note.ok ? "text-green-400" : "text-red-400"}`}>{note.text}</p>}
            <button type="submit" disabled={busy || message.trim().length < 10} className="min-h-[44px] cursor-pointer rounded-full bg-accent px-6 text-xs font-bold uppercase tracking-wider text-bg-primary disabled:opacity-50">{busy ? "Sending..." : "Send complaint"}</button>
          </form>
        ) : (
          <p className="mt-2 text-sm text-text-primary/55">Only the team captain (the player who registered the team) can send complaints. Ask your captain.</p>
        )}
        {list.length > 0 && (
          <ul className="mt-4 space-y-2">
            {list.map((d) => (
              <li key={d.id} className="rounded-lg border border-border/60 p-3 text-sm">
                <div className="flex items-center justify-between gap-2"><span className="font-semibold text-text-primary">{d.matchRef || "Complaint"}</span><span className={`text-xs font-bold uppercase ${statusColor[d.status] || ""}`}>{d.status}</span></div>
                <p className="mt-1 text-text-primary/70">{d.message}</p>
                {d.adminReply && <p className="mt-2 rounded bg-accent/10 p-2 text-text-primary"><b>Organiser:</b> {d.adminReply}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
