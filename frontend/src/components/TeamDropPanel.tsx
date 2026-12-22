"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { DropMapPicker } from "@/features/production/DropMaps";
import type { OtherTeamDrops, TeamDrops } from "@/services/api/production";
import { fetchTournamentDrops, saveRegistrationDrops, type RegisteredTeamDrops } from "@/services/api/tournaments";

interface Props {
  registrationId: string;
  tournamentId: string;
  teamName: string;
  teamLogo?: string;
  /** a rejected registration cannot change its spots */
  locked?: boolean;
}

/** Lets a registered team mark where it lands on Erangel / Miramar / Rondo, and see where other teams of the event land. */
export function TeamDropPanel({ registrationId, tournamentId, teamName, teamLogo, locked = false }: Props) {
  const [all, setAll] = useState<RegisteredTeamDrops[] | null>(null);
  const [value, setValue] = useState<TeamDrops>({});
  const [saved, setSaved] = useState<TeamDrops>({});
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [loadError, setLoadError] = useState(false);
  const firstLoad = useRef(true);

  useEffect(() => {
    let live = true;
    fetchTournamentDrops(tournamentId)
      .then((list) => {
        if (!live) return;
        setAll(list);
        if (firstLoad.current) {
          firstLoad.current = false;
          const mine = list.find((t) => t.id === registrationId)?.drops ?? {};
          setValue(mine);
          setSaved(mine);
        }
      })
      .catch((err) => { console.error("Could not load drop spots:", err); if (live) { setAll([]); setLoadError(true); } });
    return () => { live = false; };
  }, [tournamentId, registrationId]);

  const others: OtherTeamDrops[] = useMemo(
    () => (all ?? []).filter((t) => t.id !== registrationId).map((t) => ({ teamName: t.teamName, teamLogo: t.teamLogo, group: t.group, drops: t.drops })),
    [all, registrationId],
  );

  const dirty = JSON.stringify(value) !== JSON.stringify(saved);

  const save = async () => {
    setState("saving");
    try {
      await saveRegistrationDrops(registrationId, value);
      setSaved(value);
      setState("saved");
      setTimeout(() => setState("idle"), 2500);
    } catch (err) {
      console.error("Saving drop spots failed:", err);
      setState("error");
    }
  };

  if (all === null) return <p className="text-sm text-text-primary/50">Loading drop map...</p>;

  return (
    <div className="space-y-3">
      <DropMapPicker value={value} onChange={(d) => { setValue(d); setState("idle"); }} others={others} own={{ name: teamName, logo: teamLogo }} disabled={locked} />
      {loadError && <p className="text-xs text-text-primary/50">Other teams&apos; spots could not be loaded, but you can still mark yours.</p>}
      {!locked && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={save} disabled={!dirty || state === "saving"}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-accent px-6 text-sm font-bold uppercase tracking-wider text-bg-primary disabled:cursor-not-allowed disabled:opacity-50">
            {state === "saving" ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving...</> : "Save drop spots"}
          </button>
          {state === "saved" && <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-400"><Check className="h-4 w-4" /> Saved</span>}
          {state === "error" && <span role="alert" className="text-sm font-semibold text-red-400">Could not save. Please try again.</span>}
          {dirty && state === "idle" && <span className="text-xs text-text-primary/50">You have unsaved changes.</span>}
        </div>
      )}
    </div>
  );
}
