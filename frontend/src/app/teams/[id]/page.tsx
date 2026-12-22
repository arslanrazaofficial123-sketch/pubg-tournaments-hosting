"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ContentPage } from "@/components/layout/ContentPage";
import { fetchTeamProfile, type TeamProfile } from "@/services/api/extras";

export default function TeamPage() {
  const { id } = useParams<{ id: string }>();
  const [t, setT] = useState<TeamProfile | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { fetchTeamProfile(String(id)).then(setT).catch((e) => setError(e instanceof Error ? e.message : "Team not found.")); }, [id]);

  return (
    <ContentPage heading={t?.teamName || "Team"} description="Team profile and tournament history.">
      {error && <p role="alert" className="rounded-xl border border-border bg-bg-secondary p-6 text-text-primary/70">{error}</p>}
      {t && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[["Tournaments", t.totals.tournaments], ["Kills", t.totals.kills], ["Wins", t.totals.chickenDinner], ["Points", t.totals.points], ["Best rank", t.totals.bestRank || "-"]].map(([k, v]) => (
              <div key={String(k)} className="rounded-xl border border-border bg-bg-secondary p-4"><p className="text-xs uppercase text-text-primary/50">{k}</p><p className="mt-1 text-2xl font-bold text-accent">{v}</p></div>
            ))}
          </div>
          <div className="rounded-xl border border-border bg-bg-secondary p-6">
            <h2 className="mb-3 text-lg font-semibold text-text-primary">Players</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {t.members.map((m) => (
                <li key={m.uid}><Link href={`/players/${encodeURIComponent(m.uid)}`} className="flex items-center gap-3 rounded-lg border border-border/60 p-3 hover:bg-white/5">
                  {m.picture ? <img src={m.picture} alt="" className="h-10 w-10 rounded-full object-cover" /> : <div className="h-10 w-10 rounded-full bg-white/10" />}
                  <span className="font-semibold text-text-primary">{m.inGameName || m.uid}</span>{m.captain && <span className="ml-auto text-xs font-bold uppercase text-accent">Captain</span>}
                </Link></li>
              ))}
            </ul>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border bg-bg-secondary p-6">
            <h2 className="mb-3 text-lg font-semibold text-text-primary">History</h2>
            {t.history.length === 0 ? <p className="text-sm text-text-primary/60">No finished tournaments yet.</p> : (
              <table className="w-full min-w-[480px] text-left text-sm"><thead className="text-xs uppercase text-text-primary/50"><tr><th className="p-2">Tournament</th><th className="p-2">Rank</th><th className="p-2">Kills</th><th className="p-2">Wins</th><th className="p-2">Points</th></tr></thead>
                <tbody>{t.history.map((h) => <tr key={h.registrationId} className="border-t border-border/50"><td className="p-2"><Link href={`/live/${h.tournamentId}`} className="hover:underline">{h.tournament}</Link></td><td className="p-2">{h.rank || "-"}</td><td className="p-2">{h.kills}</td><td className="p-2">{h.chickenDinner}</td><td className="p-2 font-bold text-accent">{h.totalPoints}</td></tr>)}</tbody></table>
            )}
          </div>
        </>
      )}
    </ContentPage>
  );
}
