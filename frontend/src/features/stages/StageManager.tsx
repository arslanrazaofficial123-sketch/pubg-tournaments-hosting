"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Layers, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { promoteRegistrations, type Registration } from "@/services/api/tournaments";
import type { Tournament } from "@/types/tournament";
import { STAGE_PRESETS, compareTeams, loadStageNames, saveStageNames, stageLabel } from "./stageUtils";

interface Props {
  tournaments: Tournament[];
  registrations: Registration[];
  onChanged: () => Promise<void> | void;
  notify: (message: string, type: "success" | "error" | "info" | "warning") => void;
}

/** Group stage → Pre-finals → Grand finals: pick the top N teams of a stage and send them to the next one. */
export function StageManager({ tournaments, registrations, onChanged, notify }: Props) {
  const [tournamentId, setTournamentId] = useState<string>(tournaments[0]?.id ?? "");
  const [names, setNames] = useState<string[]>(() => loadStageNames(tournaments[0]?.id ?? ""));
  const [fromStage, setFromStage] = useState(1);
  const [toStage, setToStage] = useState(2);
  const [topN, setTopN] = useState(6);
  const [perGroup, setPerGroup] = useState(false);
  const [targetGroup, setTargetGroup] = useState("Group A");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!tournamentId && tournaments[0]) setTournamentId(tournaments[0].id);
  }, [tournaments, tournamentId]);

  useEffect(() => {
    if (tournamentId) setNames(loadStageNames(tournamentId));
  }, [tournamentId]);

  const teams = useMemo(
    () => registrations.filter((r) => r.tournamentId === tournamentId && r.status === "approved"),
    [registrations, tournamentId],
  );

  const stageCount = Math.max(names.length, ...teams.map((t) => t.stage || 1), 2);
  const stages = Array.from({ length: stageCount }, (_, i) => i + 1);

  const inFrom = useMemo(() => teams.filter((t) => (t.stage || 1) === fromStage).sort(compareTeams), [teams, fromStage]);

  /* the automatic pick: top N overall, or top N of every group */
  const auto = useMemo(() => {
    const n = Math.max(0, Math.floor(topN) || 0);
    if (!perGroup) return inFrom.slice(0, n);
    const byGroup = new Map<string, Registration[]>();
    for (const t of inFrom) byGroup.set(t.group, [...(byGroup.get(t.group) ?? []), t]);
    return Array.from(byGroup.values()).flatMap((g) => g.slice(0, n));
  }, [inFrom, topN, perGroup]);

  useEffect(() => {
    setPicked(new Set(auto.map((t) => t.id)));
  }, [auto]);

  const changeNames = (next: string[]) => {
    setNames(next);
    saveStageNames(tournamentId, next);
  };

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const run = async () => {
    const ids = inFrom.filter((t) => picked.has(t.id)).map((t) => t.id);
    if (ids.length === 0) { notify("Select at least one team to send.", "warning"); return; }
    if (toStage === fromStage) { notify("Choose a different stage to send the teams to.", "warning"); return; }
    setBusy(true);
    try {
      const res = await promoteRegistrations(ids, toStage, targetGroup.trim() || undefined);
      await onChanged();
      notify(`${res.moved} team(s) sent to ${stageLabel(names, toStage)}.`, "success");
    } catch (err) {
      console.error("Qualify failed:", err);
      notify("Could not move the teams. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  if (tournaments.length === 0) return <p className="text-sm text-text-primary/60">Create a tournament first.</p>;

  const counts = stages.map((s) => teams.filter((t) => (t.stage || 1) === s).length);

  return (
    <div className="space-y-6">
      <div className="admin-card p-5">
        <div className="flex flex-wrap items-end gap-4">
          <label className="block min-w-[220px] flex-1">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-text-primary/50">Event</span>
            <select value={tournamentId} onChange={(e) => setTournamentId(e.target.value)} className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary">
              {tournaments.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </label>
          <label className="block min-w-[220px] flex-1">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-text-primary/50">Format preset</span>
            <select
              value=""
              onChange={(e) => { const p = STAGE_PRESETS[Number(e.target.value)]; if (p) changeNames(p.names); }}
              className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm text-text-primary"
            >
              <option value="">Choose a format...</option>
              {STAGE_PRESETS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
            </select>
          </label>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stages.map((s, i) => (
            <div key={s} className="rounded-xl border border-border bg-white/[0.02] p-3">
              <span className="text-[10px] font-bold uppercase tracking-widest text-text-primary/40">Stage {s}</span>
              <input
                value={names[i] ?? ""}
                placeholder={`Stage ${s} name`}
                onChange={(e) => { const next = [...names]; while (next.length < s) next.push(""); next[i] = e.target.value; changeNames(next.map((n, k) => n || `Stage ${k + 1}`)); }}
                className="mt-1 w-full rounded-md border border-border bg-bg-primary px-2 py-1.5 text-sm font-semibold text-text-primary"
                aria-label={`Name of stage ${s}`}
              />
              <p className="mt-1 text-xs text-accent">{counts[i]} team{counts[i] === 1 ? "" : "s"}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="admin-card p-5">
        <h3 className="flex items-center gap-2 text-base font-bold text-text-primary"><Layers className="h-5 w-5 text-accent" /> Send qualified teams to the next stage</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-text-primary/50">From</span>
            <select value={fromStage} onChange={(e) => { const v = Number(e.target.value); setFromStage(v); setToStage(Math.min(stageCount, v + 1)); }} className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm">
              {stages.map((s) => <option key={s} value={s}>{stageLabel(names, s)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-text-primary/50">To</span>
            <select value={toStage} onChange={(e) => setToStage(Number(e.target.value))} className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm">
              {stages.map((s) => <option key={s} value={s}>{stageLabel(names, s)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-text-primary/50">Top teams</span>
            <input type="number" min={1} max={200} value={topN} onChange={(e) => setTopN(Number(e.target.value))} className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-text-primary/50">Put them in group</span>
            <input value={targetGroup} onChange={(e) => setTargetGroup(e.target.value)} placeholder="Group A" className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2.5 text-sm" />
          </label>
          <label className="flex items-end gap-2 pb-2.5 text-sm text-text-primary/80">
            <input type="checkbox" checked={perGroup} onChange={(e) => setPerGroup(e.target.checked)} className="h-4 w-4 accent-[var(--accent,#f2b84b)]" />
            Top N of <b>each group</b>
          </label>
        </div>

        <div className="mt-5 overflow-x-auto admin-table">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-bold uppercase tracking-wider text-text-primary/50">
                <th className="px-3 py-2 w-10">Send</th><th className="px-3 py-2 w-10">#</th><th className="px-3 py-2">Team</th><th className="px-3 py-2">Group</th>
                <th className="px-3 py-2 text-right">Kills</th><th className="px-3 py-2 text-right">Wins</th><th className="px-3 py-2 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {inFrom.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-text-primary/50">No approved teams in this stage yet.</td></tr>}
              {inFrom.map((t, i) => (
                <tr key={t.id} className={cn(picked.has(t.id) ? "bg-emerald-500/5" : "")}>
                  <td className="px-3 py-2"><input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Send ${t.teamName || "team"}`} className="h-4 w-4" /></td>
                  <td className="px-3 py-2 text-text-primary/50">{i + 1}</td>
                  <td className="px-3 py-2 font-semibold text-text-primary">{t.teamName || t.members[0]?.inGameName || "Solo"}</td>
                  <td className="px-3 py-2 text-text-primary/70">{t.group}</td>
                  <td className="px-3 py-2 text-right">{t.kills ?? 0}</td>
                  <td className="px-3 py-2 text-right">{t.chickenDinner ?? 0}</td>
                  <td className="px-3 py-2 text-right font-bold text-accent">{t.totalPoints ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-primary/70"><Trophy className="mr-1 inline h-4 w-4 text-accent" />{picked.size} team(s) selected. Ranking: points, then wins, then kills.</p>
          <button type="button" onClick={run} disabled={busy || picked.size === 0} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-accent px-6 text-sm font-bold uppercase tracking-wider text-bg-primary disabled:opacity-50">
            {busy ? "Moving..." : <>Send to {names[toStage - 1] || `Stage ${toStage}`} <ArrowRight className="h-4 w-4" /></>}
          </button>
        </div>
        <p className="mt-3 text-xs text-text-primary/50">Matches made for a stage are shown only to the teams in that stage (and that group), and only they get its Room ID / Password. You can move a team back from the Registrations tab.</p>
      </div>
    </div>
  );
}
