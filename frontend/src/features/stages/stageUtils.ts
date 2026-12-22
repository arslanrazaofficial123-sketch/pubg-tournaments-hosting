import type { Registration } from "@/services/api/tournaments";

export const DEFAULT_STAGE_NAMES = ["Group Stage", "Pre-Finals", "Grand Finals"];

/** Ready-made formats: the names of each stage, in order. */
export const STAGE_PRESETS: Array<{ label: string; names: string[] }> = [
  { label: "Groups → Pre-Finals → Grand Finals", names: ["Group Stage", "Pre-Finals", "Grand Finals"] },
  { label: "Groups → Grand Finals", names: ["Group Stage", "Grand Finals"] },
  { label: "Qualifiers → Semi-Finals → Finals", names: ["Qualifiers", "Semi-Finals", "Finals"] },
  { label: "Round 1 → Round 2 → Round 3 → Finals", names: ["Round 1", "Round 2", "Round 3", "Finals"] },
  { label: "Single stage", names: ["Main Event"] },
];

const key = (tournamentId: string) => `epix_stage_names_${tournamentId}`;

export function loadStageNames(tournamentId: string): string[] {
  if (typeof window === "undefined") return DEFAULT_STAGE_NAMES;
  try {
    const raw = localStorage.getItem(key(tournamentId));
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((n) => typeof n === "string" && n.trim())) return parsed;
  } catch {
    /* fall through to the default */
  }
  return DEFAULT_STAGE_NAMES;
}

export function saveStageNames(tournamentId: string, names: string[]): void {
  try {
    localStorage.setItem(key(tournamentId), JSON.stringify(names));
  } catch {
    /* storage can be blocked; names then simply reset to the default */
  }
}

export function stageLabel(names: string[], stage: number): string {
  return names[stage - 1] ? `${names[stage - 1]} (Stage ${stage})` : `Stage ${stage}`;
}

/** Best team first: points, then chicken dinners, then kills, then admin-set rank. */
export function compareTeams(a: Registration, b: Registration): number {
  const d = (b.totalPoints ?? 0) - (a.totalPoints ?? 0);
  if (d !== 0) return d;
  const w = (b.chickenDinner ?? 0) - (a.chickenDinner ?? 0);
  if (w !== 0) return w;
  const k = (b.kills ?? 0) - (a.kills ?? 0);
  if (k !== 0) return k;
  return (a.rank || 999999) - (b.rank || 999999);
}

/** Same team across events: by team name when it has one, else by the first player's UID. */
export function teamKey(r: Registration): string {
  const name = (r.teamName || "").trim().toLowerCase();
  return name ? `n:${name}` : `u:${r.members?.[0]?.uid ?? r.id}`;
}
