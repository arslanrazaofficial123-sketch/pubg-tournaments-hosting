"use client";

import { useEffect, useState } from "react";
import { ContentPage } from "@/components/layout/ContentPage";
import { fetchSponsors, sponsorClicked, type PublicSponsor } from "@/services/api/extras";

export default function SponsorsPage() {
  const [rows, setRows] = useState<PublicSponsor[] | null>(null);
  useEffect(() => { fetchSponsors().then(setRows).catch(() => setRows([])); }, []);
  const tiers: [string, string][] = [["title", "Title sponsors"], ["gold", "Gold sponsors"], ["partner", "Partners"]];

  return (
    <ContentPage heading="Sponsors and partners" description="The brands that make Epix tournaments possible.">
      {rows === null && <p className="text-sm text-text-primary/60">Loading...</p>}
      {rows && rows.length === 0 && <p className="rounded-xl border border-border bg-bg-secondary p-6 text-text-primary/70">Sponsors will appear here soon.</p>}
      {rows && tiers.map(([tier, label]) => {
        const list = rows.filter((s) => s.tier === tier);
        if (list.length === 0) return null;
        return (
          <section key={tier}>
            <h2 className="mb-3 text-lg font-semibold text-text-primary">{label}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((s) => {
                const body = (<>
                  {s.logo ? <img src={s.logo} alt={s.name} className="mx-auto h-16 object-contain" /> : <p className="text-center text-xl font-bold text-text-primary">{s.name}</p>}
                  <p className="mt-3 text-center font-semibold text-text-primary">{s.name}</p>
                  {s.note && <p className="mt-1 text-center text-xs text-text-primary/60">{s.note}</p>}
                </>);
                const cls = "block rounded-xl border border-border bg-bg-secondary p-5 transition hover:border-accent";
                return s.link
                  ? <a key={s.id} href={s.link} target="_blank" rel="noopener noreferrer sponsored" onClick={() => void sponsorClicked(s.id)} className={cls}>{body}</a>
                  : <div key={s.id} className={cls}>{body}</div>;
              })}
            </div>
          </section>
        );
      })}
    </ContentPage>
  );
}
