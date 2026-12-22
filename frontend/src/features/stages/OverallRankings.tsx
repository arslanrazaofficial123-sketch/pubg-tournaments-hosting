"use client";

import { useEffect, useMemo, useState } from "react";
import { Medal } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Registration } from "@/services/api/tournaments";
import type { Tournament } from "@/types/tournament";
import { compareTeams, teamKey } from "./stageUtils";

const STORE = "epix_overall_rank_events";

interface Row {
  key: string;
  team: string;
  perEvent: Record<string, number>;
  kills: number;
  wins: number;
  points: number;
}

/** Ranking across any events the admin ticks: combined table + one table per event. */
export function OverallRankings({ tournaments, registrations }: { tournaments: Tournament[]; registrations: Registration[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [stage, setStage] = useState<number>(0); // 0 = every stage

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "[]");
      if (Array.isArray(saved)) setSelected(saved.filter((id: unknown): id is string => typeof id === "string"));
    } catch { /* start with nothing selected */ }
  }, []);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });

  const chosen = tournaments.filter((t) => selected.includes(t.id));

  const regsOf = (id: string) =>
    registrations.filter((r) => r.tournamentId === id && r.status === "approved" && (stage === 0 || (r.stage || 1) === stage));

  const combined = useMemo(() => {
    const map = new Map<string, Row>();
    for (const t of chosen) {
      for (const r of registrations.filter((x) => x.tournamentId === t.id && x.status === "approved" && (stage === 0 || (x.stage || 1) === stage))) {
        const k = teamKey(r);
        const row = map.get(k) ?? { key: k, team: r.teamName || r.members[0]?.inGameName || "Solo", perEvent: {}, kills: 0, wins: 0, points: 0 };
        row.perEvent[t.id] = (row.perEvent[t.id] ?? 0) + (r.totalPoints ?? 0);
        row.kills += r.kills ?? 0;
        row.wins += r.chickenDinner ?? 0;
        row.points += r.totalPoints ?? 0;
        map.set(k, row);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.points - a.points || b.wins - a.wins || b.kills - a.kills);
  }, [chosen, registrations, stage]);

  const maxStage = Math.max(1, ...registrations.map((r) => r.stage || 1));

  return (
    <div className="space-y-6">
      <div className="admin-card p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><Medal className="h-5 w-5 text-accent" /> Choose the events to rank</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {tournaments.length === 0 && <p className="text-sm text-text-primary/60">No events yet.</p>}
          {tournaments.map((t) => {
            const on = selected.includes(t.id);
            return (
              <button key={t.id} type="button" onClick={() => toggle(t.id)} aria-pressed={on}
                className={cn("min-h-[40px] cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors", on ? "border-accent bg-accent/15 text-accent" : "border-border text-text-primary/70 hover:border-accent/40")}>
                {t.title}
              </button>
            );
          })}
        </div>
        <label className="mt-4 flex max-w-xs flex-col text-xs font-bold uppercase tracking-wider text-text-primary/50">
          Stage
          <select value={stage} onChange={(e) => setStage(Number(e.target.value))} className="mt-1 rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm normal-case tracking-normal text-text-primary">
            <option value={0}>All stages</option>
            {Array.from({ length: maxStage }, (_, i) => i + 1).map((s) => <option key={s} value={s}>Stage {s}</option>)}
          </select>
        </label>
      </div>

      {chosen.length === 0 ? (
        <p className="text-sm text-text-primary/60">Tick one or more events above to see their ranking.</p>
      ) : (
        <>
          <div className="admin-card overflow-hidden">
            <div className="border-b border-border bg-gradient-to-r from-accent/10 to-transparent p-4 font-bold uppercase tracking-wide text-text-primary">Overall ranking ({chosen.length} event{chosen.length > 1 ? "s" : ""})</div>
            <div className="overflow-x-auto admin-table">
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-bold uppercase tracking-wider text-text-primary/50">
                    <th className="px-3 py-3 w-12">#</th><th className="px-3 py-3">Team</th>
                    {chosen.map((t) => <th key={t.id} className="px-3 py-3 text-right">{t.title}</th>)}
                    <th className="px-3 py-3 text-right">Kills</th><th className="px-3 py-3 text-right">Wins</th><th className="px-3 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {combined.length === 0 && <tr><td colSpan={chosen.length + 5} className="px-3 py-8 text-center text-text-primary/50">No approved teams in these events.</td></tr>}
                  {combined.map((r, i) => (
                    <tr key={r.key}>
                      <td className={cn("px-3 py-2 font-black", i < 3 ? "text-accent" : "text-text-primary/50")}>{i + 1}</td>
                      <td className="px-3 py-2 font-semibold text-text-primary">{r.team}</td>
                      {chosen.map((t) => <td key={t.id} className="px-3 py-2 text-right text-text-primary/70">{r.perEvent[t.id] ?? "-"}</td>)}
                      <td className="px-3 py-2 text-right">{r.kills}</td>
                      <td className="px-3 py-2 text-right">{r.wins}</td>
                      <td className="px-3 py-2 text-right font-black text-accent">{r.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {chosen.map((t) => {
            const rows = [...regsOf(t.id)].sort(compareTeams);
            return (
              <div key={t.id} className="admin-card overflow-hidden">
                <div className="border-b border-border p-4 font-bold uppercase tracking-wide text-text-primary">{t.title}</div>
                <div className="overflow-x-auto admin-table">
                  <table className="w-full min-w-[480px] border-collapse text-left text-sm">
                    <thead><tr className="border-b border-border text-xs font-bold uppercase tracking-wider text-text-primary/50"><th className="px-3 py-2 w-12">#</th><th className="px-3 py-2">Team</th><th className="px-3 py-2 text-right">Kills</th><th className="px-3 py-2 text-right">Wins</th><th className="px-3 py-2 text-right">Points</th></tr></thead>
                    <tbody className="divide-y divide-border/60">
                      {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-text-primary/50">No teams.</td></tr>}
                      {rows.map((r, i) => (
                        <tr key={r.id}><td className="px-3 py-2 font-bold text-text-primary/60">{i + 1}</td><td className="px-3 py-2 font-semibold text-text-primary">{r.teamName || r.members[0]?.inGameName || "Solo"}</td><td className="px-3 py-2 text-right">{r.kills ?? 0}</td><td className="px-3 py-2 text-right">{r.chickenDinner ?? 0}</td><td className="px-3 py-2 text-right font-bold text-accent">{r.totalPoints ?? 0}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
