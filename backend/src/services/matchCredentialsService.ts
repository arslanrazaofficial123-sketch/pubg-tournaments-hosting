import { MatchModel } from "../models/Match.js";
import { TournamentModel } from "../models/Tournament.js";
import { RegistrationModel } from "../models/Registration.js";
import { env } from "../config/env.js";
import { sendMatchCredentialsWhatsApp, type SendResult } from "../utils/whatsapp.js";
import { UserModel } from "../models/User.js";
import { notifyUser } from "./notificationService.js";
import { sendEmail, sendMatchCredentialsEmail } from "../utils/email.js";
import { getAlertRecipients } from "../utils/adminEmails.js";
import { runRemindersOnce } from "./reminderService.js";

export interface DeliverOutcome {
  ok: boolean;
  code?: "not-found" | "no-credentials" | "too-early" | "already-sent" | "no-teams" | "no-tournament";
  message: string;
  revealAt?: string;
  sentAt?: string;
  result?: SendResult;
}

/** Reveal time has passed (or there is none set). */
export function isRevealed(revealAt?: string | null, at: number = Date.now()): boolean {
  if (!revealAt) return true;
  const t = new Date(revealAt).getTime();
  if (Number.isNaN(t)) return true;      // an unreadable value never blocks a send
  return t <= at;
}

interface ExtraOutcome { notified: number; pushed: number; emailed: number; emailFailed: number }

/** In-app + phone push + email for every player of every approved team. Never throws for one bad player. */
async function deliverExtraChannels(
  registrations: Array<{ teamName?: string | null; members?: Array<{ uid?: string | null }> | null; slotNumber?: number | null; group?: string }>,
  match: { id: string; title: string; map: string; time: string; date: string; roomId: string; roomPassword: string },
  tournamentTitle: string,
): Promise<ExtraOutcome> {
  const out: ExtraOutcome = { notified: 0, pushed: 0, emailed: 0, emailFailed: 0 };

  const uidToTeam = new Map<string, { teamName: string; slot?: number | null; group?: string }>();
  for (const reg of registrations) {
    for (const m of reg.members || []) {
      if (m?.uid && !uidToTeam.has(m.uid)) uidToTeam.set(m.uid, { teamName: reg.teamName || "Team", slot: reg.slotNumber, group: reg.group });
    }
  }
  const uids = Array.from(uidToTeam.keys());
  if (uids.length === 0) return out;

  const users = await UserModel.find({ uid: { $in: uids } }).select("uid email").lean();
  const emailByUid = new Map(users.filter((u) => u.email).map((u) => [u.uid, u.email as string]));

  const title = `Match is LIVE - ${match.title}`;
  const body = `Room ID: ${match.roomId}  |  Password: ${match.roomPassword}  |  ${tournamentTitle} (${match.map})`;

  /* in batches, so a big tournament does not open hundreds of connections at once */
  for (let i = 0; i < uids.length; i += 20) {
    await Promise.all(uids.slice(i, i + 20).map(async (uid) => {
      const team = uidToTeam.get(uid)!;
      try {
        const r = await notifyUser({ uid, type: "credentials", title, body, url: "/dashboard", matchId: match.id });
        if (r.inApp) out.notified++;
        out.pushed += r.pushSent;
      } catch (err) {
        console.error("[match-credentials] notify failed for", uid, err);
      }
      const to = emailByUid.get(uid);
      if (to) {
        const ok = await sendMatchCredentialsEmail(to, team.teamName, {
          tournamentTitle, matchTitle: match.title, map: match.map, roomId: match.roomId, roomPassword: match.roomPassword,
          matchTime: match.time, matchDate: match.date,
        }).catch(() => false);
        if (ok) out.emailed++; else out.emailFailed++;
      }
    }));
  }

  /* the organisers (owner + co-admin) get a one-line report, so they know it really went out */
  const admins = await getAlertRecipients("credentials");
  if (admins.length > 0) {
    await sendEmail(admins, `[EPIX] Room ID sent - ${tournamentTitle} / ${match.title}`,
      `<p><b>${tournamentTitle}</b> - ${match.title} (${match.map})</p><p>Room ID: <b>${match.roomId}</b> &nbsp; Password: <b>${match.roomPassword}</b></p><p>${out.notified} players notified in-app, ${out.pushed} phone pushes, ${out.emailed} emails (${out.emailFailed} failed), ${registrations.length} teams.</p>`,
    ).catch(() => false);
  }
  return out;
}

/**
 * Sends one match's room ID and password to every approved team in its groups.
 * Used by the admin button and by the scheduler that fires at reveal time.
 */
export async function deliverMatchCredentials(
  matchId: string,
  opts: { force?: boolean; by?: string; resend?: boolean } = {},
): Promise<DeliverOutcome> {
  const match = await MatchModel.findOne({ id: matchId });
  if (!match) return { ok: false, code: "not-found", message: "Match not found" };

  if (!match.roomId || !match.roomPassword) {
    return { ok: false, code: "no-credentials", message: "Room ID and Password must be set before sending credentials." };
  }

  if (!opts.force && !isRevealed(match.revealAt)) {
    const when = new Date(match.revealAt).toLocaleString("en-PK", {
      day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Karachi",
    });
    return {
      ok: false,
      code: "too-early",
      revealAt: match.revealAt,
      message: `The ID and password are locked until ${when} PKT. Send anyway to override.`,
    };
  }

  if (match.credentialsSentAt && !opts.resend && !opts.force) {
    return {
      ok: false,
      code: "already-sent",
      sentAt: match.credentialsSentAt,
      message: "These credentials have already been sent. Use Resend to send them again.",
    };
  }

  const tournament = await TournamentModel.findOne({ id: match.tournamentId }).lean();
  if (!tournament) return { ok: false, code: "no-tournament", message: "Tournament not found." };

  /* only teams that are in this match's stage (and in its groups) get the ID and password */
  const stage = Number(match.stage) || 1;
  const query: Record<string, any> = { tournamentId: match.tournamentId, status: "approved" };
  if (stage === 1) query.$or = [{ stage: 1 }, { stage: { $exists: false } }, { stage: null }];
  else query.stage = stage;
  if (match.groups && match.groups.length > 0) query.group = { $in: match.groups };

  const registrations = await RegistrationModel.find(query).lean();
  if (registrations.length === 0) {
    return { ok: false, code: "no-teams", message: "No approved registrations found for this match's groups." };
  }

  const result = await sendMatchCredentialsWhatsApp(
    registrations.map((reg) => ({
      teamName: reg.teamName || reg.members?.[0]?.inGameName || "Solo Player",
      whatsappNumber: reg.whatsapp,
      tournamentTitle: tournament.title,
      matchTitle: match.title,
      map: match.map,
      roomId: match.roomId,
      roomPassword: match.roomPassword,
      matchTime: match.time,
      matchDate: match.date,
      slotNumber: reg.slotNumber ?? null,
      group: reg.group,
      matchId: match.id,
    })),
  );

  /* the same room ID + password also goes to every player's phone (push), the in-app bell and their email */
  const extra = await deliverExtraChannels(registrations, match, tournament.title).catch((err) => {
    console.error("[match-credentials] extra channels failed:", err);
    return { notified: 0, pushed: 0, emailed: 0, emailFailed: 0 };
  });

  const at = new Date().toISOString();
  match.credentialsSentAt = at;
  match.lastSendReport = {
    at,
    by: opts.by || "admin",
    total: result.total,
    sent: result.sent,
    failed: result.failed,
    noNumber: result.noNumber,
  };
  await match.save();

  return {
    ok: true,
    message: `Notifications: ${extra.notified} players in-app, ${extra.pushed} phone pushes, ${extra.emailed} emails. WhatsApp credentials sent. ${result.sent} ${env.waGatewaySecret ? "queued for WhatsApp" : "delivered"}, ${result.failed} need a manual link, ${result.noNumber} have no number.`,
    sentAt: at,
    result,
  };
}

/**
 * Checks every 30 seconds for matches whose reveal time has just passed and sends their
 * credentials by itself, so a team gets the room exactly at the time the admin set.
 */
let timer: NodeJS.Timeout | null = null;
let running = false;
let lastRunAt = 0;
const armed = new Set<string>();

/** One check: sends every match whose reveal time has passed and that was not sent yet. */
export async function runDueCredentialsOnce(): Promise<number> {
  if (running) return 0;           // never overlap two checks
  running = true;
  lastRunAt = Date.now();
  let fired = 0;
  try {
    const due = await MatchModel.find({
      autoSend: { $ne: false },
      revealAt: { $nin: ["", null] },
      $or: [{ credentialsSentAt: "" }, { credentialsSentAt: null }, { credentialsSentAt: { $exists: false } }],
    }).lean();

    await Promise.all(due.map(async (m) => {
      if (!m.roomId || !m.roomPassword) return;
      if (!isRevealed(m.revealAt)) {
        /* reveal is less than ~1.5s away: arm an exact timer so the send fires on the dot */
        const wait = new Date(m.revealAt).getTime() - Date.now();
        if (wait > 0 && wait <= 1_500 && !armed.has(m.id)) {
          armed.add(m.id);
          setTimeout(() => {
            deliverMatchCredentials(m.id, { by: "auto" })
              .then((out) => console.log(`[match-credentials] auto-send ${m.id}: ${out.message}`))
              .catch((e) => console.error("[match-credentials] timed send failed:", e))
              .finally(() => armed.delete(m.id));
          }, wait);
        }
        return;
      }
      if (armed.has(m.id)) return;
      const out = await deliverMatchCredentials(m.id, { by: "auto" });
      fired++;
      console.log(`[match-credentials] auto-send ${m.id}: ${out.message}`);
    }));
  } catch (err) {
    console.error("[match-credentials] scheduler error:", err);
  } finally {
    running = false;
  }
  void runRemindersOnce();         // match reminders ride on the same checks (it limits itself to every 15 s)
  return fired;
}

/**
 * Serverless hosts (Vercel) have no always-on process, so the timer below never runs there.
 * Any request that reads matches calls this instead: it runs a check at most every 15 seconds.
 */
export async function runDueCredentialsThrottled(): Promise<void> {
  if (Date.now() - lastRunAt < 15_000) return;
  await runDueCredentialsOnce();
}

/** Always-on servers (Render, local): check every second so messages go out on the dot. */
export function startMatchCredentialsScheduler() {
  if (timer) return;
  timer = setInterval(() => { void runDueCredentialsOnce(); }, 1_000);
  setTimeout(() => { void runDueCredentialsOnce(); }, 2_000);
  console.log("[match-credentials] auto-send scheduler started (checks every 1s)");
}
