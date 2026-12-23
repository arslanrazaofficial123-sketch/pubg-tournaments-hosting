"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ApiError } from "@/services/api";
import {
  getProductionTournament,
  listProductionTeams,
  updateProductionTeam,
  type ProductionTeam,
  type ProductionTournament,
} from "@/services/api/production";
import {
  btnGhost,
  PageHeading,
  ProductionShell,
  Spinner,
  useProductionGuard,
  useQueryParam,
} from "@/features/production/ProductionShell";
import { TeamForm } from "@/features/production/TeamForm";

export default function ProductionEditTeamPage() {
  const ready = useProductionGuard();
  const id = useQueryParam("id");
  const teamId = useQueryParam("team");
  const [tournament, setTournament] = useState<ProductionTournament | null>(null);
  const [team, setTeam] = useState<ProductionTeam | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState("");

  useEffect(() => {
    if (!ready || !id || !teamId) return;
    Promise.all([getProductionTournament(id), listProductionTeams(id)])
      .then(([t, teams]) => {
        const found = teams.find((x) => x.id === teamId);
        if (!found) throw new Error("missing");
        setTournament(t);
        setTeam(found);
      })
      .catch(() => setFailed(true));
  }, [ready, id, teamId]);

  const back = `/production/tournament?id=${encodeURIComponent(id || "")}`;

  if (!ready) return <ProductionShell><Spinner /></ProductionShell>;
  if (failed || id === "" || teamId === "") {
    return (
      <ProductionShell>
        <PageHeading title="Team not found" back={{ href: "/production/desk", label: "All tournaments" }} />
      </ProductionShell>
    );
  }
  if (!tournament || !team) return <ProductionShell><Spinner /></ProductionShell>;

  return (
    <ProductionShell>
      <PageHeading title={`Edit ${team.teamName}`} back={{ href: back, label: tournament.name }} />
      <div className="mx-auto max-w-3xl">
        {saved ? (
          <div className="rounded-2xl border border-accent/40 bg-accent/10 p-8 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">✓ Changes saved</p>
            <h2 className="mt-3 text-2xl font-semibold text-text-primary">&quot;{saved}&quot; is updated.</h2>
            <div className="mt-6 flex justify-center">
              <Link href={back} className={btnGhost}>
                Back to tournament
              </Link>
            </div>
          </div>
        ) : (
          <TeamForm
            initial={team}
            groups={tournament.groups}
            submitLabel="Save changes →"
            busyLabel="Saving..."
            onSubmit={async (payload) => {
              try {
                const res = await updateProductionTeam(team.id, payload);
                setSaved(res.teamName);
              } catch (err) {
                throw new Error(err instanceof ApiError ? err.message : "Failed to save changes.");
              }
            }}
          />
        )}
      </div>
    </ProductionShell>
  );
}
