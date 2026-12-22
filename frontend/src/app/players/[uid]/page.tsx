"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ContentPage } from "@/components/layout/ContentPage";
import { fetchPlayerProfile, type PlayerProfile } from "@/services/api/extras";

export default function PlayerPage() {
  const params = useParams<{ uid: string }>();
  const uid = decodeURIComponent(String(params.uid));
  const [p, setP] = useState<PlayerProfile | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { fetchPlayerProfile(uid).then(setP).catch((e) => setError(e instanceof Error ? e.message : "Player not found.")); }, [uid]);

  return (
    <ContentPage heading={p?.inGameName || "Player"} description="Player profile.">
      {error && <p role="alert" className="rounded-xl border border-border bg-bg-secondary p-6 text-text-primary/70">{error}</p>}
      {p && (
        <>
          <div className="flex items-center gap-4">
            {p.picture ? <img src={p.picture} alt="" className="h-20 w-20 rounded-full object-cover" /> : <div className="h-20 w-20 rounded-full bg-white/10" />}
            <p className="text-sm text-text-primary/60">UID {p.uid}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[["Tournaments", p.totals.tournaments], ["Team kills", p.totals.teamKills], ["Team wins", p.totals.teamWins], ["Team points", p.totals.teamPoints]].map(([k, v]) => (
              <div key={String(k)} className="rounded-xl border border-border bg-bg-secondary p-4"><p className="text-xs uppercase text-text-primary/50">{k}</p><p className="mt-1 text-2xl font-bold text-accent">{v}</p></div>
            ))}
          </div>
          <p className="text-xs text-text-primary/55">{p.note}</p>
          <div className="overflow-x-auto rounded-xl border border-border bg-bg-secondary p-6">
            {p.tournaments.length === 0 ? <p className="text-sm text-text-primary/60">No tournaments yet.</p> : (
              <table className="w-full min-w-[480px] text-left text-sm"><thead className="text-xs uppercase text-text-primary/50"><tr><th className="p-2">Tournament</th><th className="p-2">Team</th><th className="p-2">Rank</th><th className="p-2">Points</th></tr></thead>
                <tbody>{p.tournaments.map((t) => <tr key={t.registrationId} className="border-t border-border/50"><td className="p-2">{t.tournament}</td><td className="p-2">{t.teamName}</td><td className="p-2">{t.rank || "-"}</td><td className="p-2 font-bold text-accent">{t.totalPoints}</td></tr>)}</tbody></table>
            )}
          </div>
        </>
      )}
    </ContentPage>
  );
}
