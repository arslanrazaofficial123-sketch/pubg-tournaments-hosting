import { MatchModel } from "../models/Match.js";
import { RegistrationModel } from "../models/Registration.js";
import { TournamentModel } from "../models/Tournament.js";
import { notifyUser } from "./notificationService.js";
import { queueWhatsApp } from "../utils/whatsapp.js";

/** match date + time are typed in Pakistan time */
export function matchStartMs(date: string, time: string): number {
  const hhmm = /^\d{1,2}:\d{2}$/.test(String(time || "")) ? String(time).padStart(5, "0") : "";
  if (!date || !hhmm) return NaN;
  return new Date(`${date}T${hhmm}:00+05:00`).getTime();
}

type Kind = "30" | "10";

/** teams that play this match: approved, in the match's stage, and in one of its groups */
async function teamsOf(m: { tournamentId: string; stage?: number | null; groups?: string[] | null }) {
  const stage = m.stage || 1;
  const q: Record<string, unknown> = { tournamentId: m.tournamentId, status: "approved", stage };
  const regs = await RegistrationModel.find(q).lean();
  const groups = m.groups || [];
  return groups.length ? regs.filter((r) => groups.includes(String(r.group))) : regs;
}

async function remind(m: any, kind: Kind) {
  const t = await TournamentModel.findOne({ id: m.tournamentId }).lean();
  const teams = await teamsOf(m);
  const title = `Match in ${kind} minutes - ${m.title}`;
  for (const reg of teams) {
    const body = `${t?.title || "Tournament"} · ${m.map} · starts at ${m.time}. Be ready in the lobby${reg.slotNumber ? ` (your slot: #${reg.slotNumber})` : ""}.`;
    for (const mem of reg.members || []) {
      if (mem?.uid) await notifyUser({ uid: mem.uid, title, body, url: "/dashboard" }).catch(() => {});
    }
    if (reg.whatsapp) {
      await queueWhatsApp(reg.whatsapp, `*${title}*\n\n${body}\n\n- Epix Esports`, { teamName: reg.teamName || "", matchId: m.id }).catch(() => {});
    }
  }
  return teams.length;
}

let lastRun = 0;

/**
 * Sends the "30 minutes" and "10 minutes" reminders. A reminder is only sent while it still makes sense
 * (the 30-min one when more than 20 minutes are left, the 10-min one when 10 or fewer are left), and each
 * is claimed atomically first, so a team is never reminded twice even with several servers running.
 */
export async function runRemindersOnce(force = false): Promise<number> {
  if (!force && Date.now() - lastRun < 15_000) return 0;
  lastRun = Date.now();
  let sent = 0;
  try {
    const now = Date.now();
    const horizon = new Date(now + 36 * 3600_000).toISOString().slice(0, 10);
    const today = new Date(now - 24 * 3600_000).toISOString().slice(0, 10);
    const cands = await MatchModel.find({ date: { $gte: today, $lte: horizon } }).lean();
    for (const m of cands) {
      const start = matchStartMs(m.date, m.time);
      if (Number.isNaN(start)) continue;
      const mins = (start - now) / 60_000;
      let kind: Kind | null = null;
      if (mins > 0 && mins <= 10) kind = "10";
      else if (mins > 20 && mins <= 30) kind = "30";
      if (!kind) continue;
      const field = kind === "30" ? "reminder30SentAt" : "reminder10SentAt";
      const claimed = await MatchModel.updateOne(
        { id: m.id, $or: [{ [field]: "" }, { [field]: null }, { [field]: { $exists: false } }] },
        { $set: { [field]: new Date().toISOString() } },
      );
      if (!claimed.modifiedCount) continue;
      const n = await remind(m, kind).catch((e) => { console.error("[reminder] failed:", e); return 0; });
      console.log(`[reminder] ${kind}-minute reminder for ${m.id}: ${n} team(s)`);
      sent += n;
    }
  } catch (err) {
    console.error("[reminder] error:", err);
  }
  return sent;
}
