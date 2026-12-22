"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Download, Radio } from "lucide-react";
import { ContentPage } from "@/components/layout/ContentPage";
import { fetchLive, type LiveData } from "@/services/api/extras";

/** Draws the standings on a canvas so players can save and share it. Text only, so the canvas is never tainted by other sites' pictures. */
function drawResults(data: LiveData): string {
  const rows = data.teams.slice(0, 12);
  const w = 1080, h = 300 + rows.length * 78 + 90;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0b1020"); bg.addColorStop(1, "#141b34");
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = "#f2b84b"; g.fillRect(0, 0, w, 10);
  g.fillStyle = "#e8eefc"; g.font = "bold 56px sans-serif"; g.textBaseline = "alphabetic";
  g.fillText("EPIX ESPORTS", 60, 100);
  g.font = "600 38px sans-serif"; g.fillStyle = "#f2b84b";
  g.fillText(data.tournament.title.slice(0, 40), 60, 160);
  g.font = "28px sans-serif"; g.fillStyle = "#8da0c4";
  g.fillText("Standings · " + new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }), 60, 205);
  g.font = "bold 24px sans-serif"; g.fillStyle = "#8da0c4";
  g.fillText("#", 60, 265); g.fillText("TEAM", 130, 265); g.textAlign = "right";
  g.fillText("KILLS", 760, 265); g.fillText("WINS", 880, 265); g.fillText("PTS", 1020, 265); g.textAlign = "left";
  rows.forEach((t, i) => {
    const y = 290 + i * 78;
    g.fillStyle = i % 2 ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.07)";
    g.fillRect(40, y, w - 80, 66);
    g.fillStyle = i < 3 ? "#f2b84b" : "#e8eefc";
    g.font = "bold 34px sans-serif"; g.fillText(String(t.position), 60, y + 45);
    g.fillText(t.teamName.slice(0, 22), 130, y + 45);
    g.textAlign = "right"; g.fillText(String(t.kills), 760, y + 45); g.fillText(String(t.chickenDinner), 880, y + 45);
    g.fillStyle = "#f2b84b"; g.fillText(String(t.totalPoints), 1020, y + 45); g.textAlign = "left";
  });
  g.fillStyle = "#8da0c4"; g.font = "26px sans-serif"; g.fillText("epixesports.com", 60, h - 40);
  return c.toDataURL("image/png");
}

export default function LivePage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<LiveData | null>(null);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    try { setData(await fetchLive(String(id))); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "Could not load the table."); }
  }, [id]);
  useEffect(() => {
    void load();
    timer.current = setInterval(load, 15_000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [load]);

  const download = () => {
    if (!data) return;
    const a = document.createElement("a");
    a.href = drawResults(data);
    a.download = `${data.tournament.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-standings.png`;
    document.body.appendChild(a); a.click(); a.remove();
  };

  return (
    <ContentPage heading={data ? `${data.tournament.title} - Live points` : "Live points"} description="The table refreshes by itself every 15 seconds.">
      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}
      {data?.hidden && <p className="rounded-xl border border-border bg-bg-secondary p-6 text-text-primary/70">The organiser has not published the live table for this tournament yet.</p>}
      {data && !data.hidden && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-red-500/15 px-3 py-1 text-xs font-bold uppercase text-red-300"><Radio className="h-4 w-4" /> {data.tournament.status}</span>
            {data.streamUrl && <a href={data.streamUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center rounded-full bg-accent px-4 text-xs font-bold uppercase text-bg-primary">Watch live</a>}
            <button type="button" onClick={download} disabled={data.teams.length === 0} className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border border-accent px-4 text-xs font-bold uppercase text-accent disabled:opacity-50"><Download className="h-4 w-4" /> Results image</button>
          </div>
          {data.teams.length === 0 ? <p className="rounded-xl border border-border bg-bg-secondary p-6 text-text-primary/70">No approved teams yet.</p> : (
            <div className="overflow-x-auto rounded-xl border border-border bg-bg-secondary">
              <table className="w-full min-w-[520px] text-left text-sm" data-testid="live-table">
                <thead className="text-xs uppercase text-text-primary/50"><tr><th className="p-3">#</th><th className="p-3">Team</th><th className="p-3 text-right">Kills</th><th className="p-3 text-right">Wins</th><th className="p-3 text-right">Points</th></tr></thead>
                <tbody>
                  {data.teams.map((t) => (
                    <tr key={t.id} className="border-t border-border/50">
                      <td className="p-3 font-bold text-accent">{t.position}</td>
                      <td className="p-3"><Link href={`/teams/${t.id}`} className="font-semibold text-text-primary hover:underline">{t.teamName}</Link></td>
                      <td className="p-3 text-right tabular-nums">{t.kills}</td>
                      <td className="p-3 text-right tabular-nums">{t.chickenDinner}</td>
                      <td className="p-3 text-right font-bold tabular-nums text-accent">{t.totalPoints}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.replays && data.replays.length > 0 && (
            <div className="flex flex-wrap gap-2">{data.replays.map((r) => <a key={r.url} href={r.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-border px-4 py-2 text-sm text-text-primary/80">{r.title || "Replay"}</a>)}</div>
          )}
        </>
      )}
    </ContentPage>
  );
}
