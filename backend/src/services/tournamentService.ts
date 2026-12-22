import { TournamentModel } from "../models/Tournament.js";
import { RegistrationModel } from "../models/Registration.js";
import { UserModel } from "../models/User.js";
import { uploadImage } from "./storageService.js";
import { deductEntryFee, refundEntryFee } from "./walletService.js";
import { lookupPlayerByUid } from "./playerLookupService.js";
import type { Tournament, TournamentStatus } from "../types/tournament.js";
import { notifyUser } from "./notificationService.js";
import { queueWhatsApp } from "../utils/whatsapp.js";
import { getSetting } from "./securityService.js";
import { creditPrize } from "./walletService.js";
import { TournamentExtrasModel } from "../models/TournamentExtras.js";
import crypto from "crypto";

/** teams that really hold a slot (a rejected or waiting team does not) */
const HOLDS_SLOT = { $nin: ["rejected", "waitlist"] };

/** first group (A, B, ...) that still has room; `preferred` is tried first. null when the tournament is full. */
async function pickFreeGroup(t: { id?: string; numGroups: number; teamsPerGroup: number }, tournamentId: string, preferred?: string): Promise<string | null> {
  const groups = Array.from({ length: t.numGroups }, (_, i) => `Group ${String.fromCharCode(65 + i)}`);
  const order = preferred ? [preferred, ...groups.filter((g) => g !== preferred)] : groups;
  for (const g of order) {
    if (!groups.includes(g)) continue;
    const n = await RegistrationModel.countDocuments({ tournamentId, group: g, status: HOLDS_SLOT });
    if (n < t.teamsPerGroup) return g;
  }
  return null;
}

/** a player's referral code (made once, kept on the user) */
export async function getOrCreateRefCode(uid: string): Promise<string | null> {
  const u = await UserModel.findOne({ uid });
  if (!u) return null;
  if (u.get("refCode")) return String(u.get("refCode"));
  for (let i = 0; i < 5; i++) {
    const code = "EPX" + crypto.randomBytes(3).toString("hex").toUpperCase();
    try { await UserModel.updateOne({ uid }, { $set: { refCode: code } }); return code; } catch { /* duplicate: try another */ }
  }
  return null;
}

async function tellTeam(reg: { teamName?: string | null; whatsapp?: string | null; members?: Array<{ uid?: string | null }> | null }, title: string, body: string) {
  for (const m of reg.members || []) {
    if (m?.uid) await notifyUser({ uid: m.uid, title, body, url: "/dashboard" }).catch(() => {});
  }
  if (reg.whatsapp) await queueWhatsApp(reg.whatsapp, `*${title}*\n\n${body}\n\n- Epix Esports`, { teamName: reg.teamName || "" }).catch(() => {});
}

/** moves the longest-waiting team into a freed slot (as "pending" so the admin still checks the payment) */
export async function promoteNextFromWaitlist(tournamentId: string): Promise<string | null> {
  const t = await TournamentModel.findOne({ id: tournamentId });
  if (!t) return null;
  const next = await RegistrationModel.findOne({ tournamentId, status: "waitlist" }).sort({ createdAt: 1 });
  if (!next) return null;
  const group = await pickFreeGroup(t, tournamentId);
  if (!group) return null;
  next.set("group", group);
  next.set("status", "pending");
  await next.save();
  await TournamentModel.updateOne({ id: tournamentId }, { $inc: { registeredTeams: 1 } });
  await tellTeam(next.toObject() as any, "A slot opened for your team!", `A place opened in ${t.title} and your team ${next.get("teamName") || ""} moved off the waiting list into ${group}. The organiser will confirm your registration shortly.`);
  return String(next.get("id"));
}

async function giveReferralReward(reg: any) {
  try {
    if (!reg.referredBy || reg.referralRewarded) return;
    const bonus = Number((await getSetting("referral_bonus")) || 0);
    if (!(bonus > 0)) return;
    const claimed = await RegistrationModel.updateOne({ id: reg.id, referralRewarded: { $ne: true } }, { $set: { referralRewarded: true } });
    if (!claimed.modifiedCount) return;
    await creditPrize(reg.referredBy, { amount: bonus, description: `Referral bonus: ${reg.teamName || "a team"} joined with your code`, tournamentId: reg.tournamentId });
    await notifyUser({ uid: reg.referredBy, title: "Referral bonus!", body: `Rs ${bonus} was added to your wallet because ${reg.teamName || "a team"} joined with your code.`, url: "/wallet" });
  } catch (err) {
    console.error("[referral] reward failed:", err);
  }
}

// registrationFee is free text ("Free", "500", "500 PKR") — extract the PKR number.
function parseFee(fee: string | undefined): number {
  if (!fee) return 0;
  const normalized = String(fee).trim().toLowerCase();
  if (normalized === "free" || normalized === "" || normalized === "0") return 0;
  const parsed = parseFloat(normalized.replace(/[^0-9.]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function toTournament(doc: Record<string, unknown>): Tournament {
  return {
    id: doc.id as string,
    title: doc.title as string,
    status: doc.status as TournamentStatus,
    description: doc.description as string,
    prizePool: doc.prizePool as string,
    format: doc.format as string,
    startDate: doc.startDate as string,
    endDate: doc.endDate as string,
    region: doc.region as string,
    maxTeams: doc.maxTeams as number,
    registeredTeams: doc.registeredTeams as number,
    registrationDeadline: doc.registrationDeadline as string,
    registrationFee: doc.registrationFee as string,
    numDays: doc.numDays as number,
    numGroups: doc.numGroups as number,
    teamsPerGroup: doc.teamsPerGroup as number,
    tournamentId: doc.tournamentId as string,
    images: doc.images as Tournament["images"],
  };
}

export async function findAllTournaments(): Promise<Tournament[]> {
  const docs = await TournamentModel.find().sort({ startDate: -1 }).lean();
  const list = docs.map((doc) => toTournament(doc));
  for (const t of list) {
    t.registeredTeams = await RegistrationModel.countDocuments({
      tournamentId: t.id,
      status: { $ne: "rejected" },
    });
  }
  return list;
}

export async function findTournamentsByStatus(
  status: TournamentStatus,
): Promise<Tournament[]> {
  const docs = await TournamentModel.find({ status }).sort({ startDate: -1 }).lean();
  const list = docs.map((doc) => toTournament(doc));
  for (const t of list) {
    t.registeredTeams = await RegistrationModel.countDocuments({
      tournamentId: t.id,
      status: { $ne: "rejected" },
    });
  }
  return list;
}

export async function findTournamentById(id: string): Promise<Tournament | null> {
  const doc = await TournamentModel.findOne({ id }).lean();
  if (!doc) return null;
  const t = toTournament(doc);
  t.registeredTeams = await RegistrationModel.countDocuments({
    tournamentId: t.id,
    status: { $ne: "rejected" },
  });
  return t;
}

export async function createTournament(
  payload: Tournament,
): Promise<Tournament> {
  const doc = await TournamentModel.create(payload);
  const t = toTournament(doc.toObject());
  t.registeredTeams = await RegistrationModel.countDocuments({
    tournamentId: t.id,
    status: { $ne: "rejected" },
  });
  return t;
}

export async function deleteTournamentById(id: string): Promise<boolean> {
  const result = await TournamentModel.deleteOne({ id });
  return result.deletedCount > 0;
}

export async function updateTournamentById(
  id: string,
  payload: Partial<Tournament>,
): Promise<Tournament | null> {
  const doc = await TournamentModel.findOneAndUpdate({ id }, payload, {
    new: true,
  });
  if (!doc) return null;
  const t = toTournament(doc.toObject());
  t.registeredTeams = await RegistrationModel.countDocuments({
    tournamentId: t.id,
    status: { $ne: "rejected" },
  });
  return t;
}

export async function registerPlayerForTournament(
  tournamentId: string,
  payload: {
    teamName?: string;
    teamLogo?: string;
    whatsapp: string;
    receiptImage?: string;
    transactionId?: string;
    paymentMethod?: "manual" | "wallet";
    registrarUid?: string;
    members: Array<{ uid: string; inGameName: string; picture?: string }>;
    group?: string;
    waitlist?: boolean;
    referralCode?: string;
  },
): Promise<any> {
  const tournament = await TournamentModel.findOne({ id: tournamentId });
  if (!tournament) {
    throw new Error("TOURNAMENT_NOT_FOUND");
  }

  // 1. Validate unique team name for this tournament (only pending/approved block re-registration)
  if (payload.teamName) {
    const existingTeam = await RegistrationModel.findOne({
      tournamentId,
      teamName: payload.teamName.trim(),
      status: { $in: ["pending", "approved"] },
    }).lean();
    if (existingTeam) {
      throw new Error("TEAM_NAME_ALREADY_EXISTS");
    }
  }

  // 2. Advisory UID validation against PUBG/Midasbuy (fail-open due to API unreliability from Render)
  const lookupMap = new Map<string, { found: boolean; inGameName: string | null; error?: "not_found" | "lookup_failed" }>();
  for (const member of payload.members) {
    const lookup = await lookupPlayerByUid(member.uid.trim());
    if (!lookup.found) {
      console.warn(`Midasbuy lookup: member UID ${member.uid.trim()} not found (error: ${lookup.error}), allowing registration (fail-open)`);
    }
    if (lookup.error === "lookup_failed") {
      console.warn(`Midasbuy lookup failed for member UID ${member.uid.trim()}, allowing registration (fail-open)`);
    }
    // Optionally verify inGameName matches Midasbuy (case-insensitive) — advisory only
    const midasbuyName = lookup.inGameName?.toLowerCase().trim();
    const providedName = member.inGameName?.toLowerCase().trim();
    if (midasbuyName && providedName && providedName !== midasbuyName) {
      console.warn(`Midasbuy name mismatch for UID ${member.uid.trim()}: provided "${member.inGameName}", Midasbuy "${lookup.inGameName}"`);
    }
    lookupMap.set(member.uid.trim(), lookup);
  }

  // 3. Ensure each member is registered in the database, create if missing
  for (const member of payload.members) {
    const userInDb = await UserModel.findOne({ uid: member.uid });
    const lookup = lookupMap.get(member.uid.trim());
    const midasbuyName = lookup?.inGameName?.trim();
    if (!userInDb) {
      await UserModel.create({
        uid: member.uid.trim(),
        inGameName: midasbuyName || member.inGameName?.trim(),
      });
    } else if (member.inGameName && (!userInDb.inGameName || userInDb.inGameName.trim() === "")) {
      await UserModel.updateOne(
        { uid: member.uid },
        { $set: { inGameName: midasbuyName || member.inGameName.trim() } }
      );
    }
  }

  if (payload.group) {
    const validGroups = Array.from({ length: tournament.numGroups }, (_, i) => `Group ${String.fromCharCode(65 + i)}`);
    if (!validGroups.includes(payload.group)) {
      throw new Error("INVALID_GROUP");
    }
  }

  /* the chosen group if it has room, otherwise the first group that does */
  let assignedGroup: string | null = null;
  let waitlisted = false;
  if (payload.group) {
    const n = await RegistrationModel.countDocuments({ tournamentId, group: payload.group, status: HOLDS_SLOT });
    assignedGroup = n < tournament.teamsPerGroup ? payload.group : null;
    if (!assignedGroup && !payload.waitlist) throw new Error("GROUP_FULL");
  } else {
    assignedGroup = await pickFreeGroup(tournament, tournamentId);
    if (!assignedGroup && !payload.waitlist) throw new Error("TOURNAMENT_FULL");
  }
  if (!assignedGroup) { waitlisted = true; assignedGroup = "Waitlist"; }

  /* referral code of another player (never your own team) */
  let referredBy = "";
  if (payload.referralCode) {
    const ref = await UserModel.findOne({ refCode: String(payload.referralCode).trim().toUpperCase() }).lean();
    if (ref && !payload.members.some((m) => m.uid.trim() === ref.uid)) referredBy = ref.uid;
  }

  let teamLogoUrl: string | undefined;
  if (payload.teamLogo) {
    teamLogoUrl = await uploadImage({
      kind: "team-logo",
      teamName: payload.teamName,
      dataUrl: payload.teamLogo,
    });
  }

  const membersWithPictures = await Promise.all(
    payload.members.map(async (m) => {
      if (!m.picture) return m;
      const pictureUrl = await uploadImage({
        kind: "player-picture",
        teamName: payload.teamName,
        uid: m.uid,
        dataUrl: m.picture,
      });
      return { ...m, picture: pictureUrl };
    })
  );

  const id = "reg-" + Math.random().toString(36).substring(2, 11);

  // Wallet payment: auto-deduct the entry fee before creating the registration.
  const paymentMethod = payload.paymentMethod === "wallet" ? "wallet" : "manual";
  const entryFee = paymentMethod === "wallet" ? parseFee(tournament.registrationFee) : 0;

  if (paymentMethod === "wallet" && entryFee > 0) {
    const payerUid = payload.registrarUid || payload.members[0]?.uid;
    if (!payerUid) {
      throw new Error("REGISTRAR_REQUIRED");
    }
    await deductEntryFee(
      payerUid,
      entryFee,
      tournamentId,
      id,
      `Entry fee for ${tournament.title}`,
    );
  }

  let receiptImageUrl = payload.receiptImage;
  if (payload.receiptImage && String(payload.receiptImage).startsWith("data:")) {
    try {
      receiptImageUrl = await uploadImage({
        kind: "receipt",
        teamName: payload.teamName,
        uid: payload.registrarUid || payload.members[0]?.uid,
        dataUrl: payload.receiptImage,
      });
    } catch {
      receiptImageUrl = payload.receiptImage;
    }
  }

  const registration = await RegistrationModel.create({
    id,
    tournamentId,
    teamName: payload.teamName,
    teamLogo: teamLogoUrl,
    group: assignedGroup,
    whatsapp: payload.whatsapp,
    receiptImage: receiptImageUrl,
    transactionId: payload.transactionId,
    paymentMethod,
    entryFee,
    status: waitlisted ? "waitlist" : "pending",
    referredBy,
    members: membersWithPictures.map((m) => ({
      uid: m.uid,
      inGameName: m.inGameName,
      picture: m.picture,
    })),
  });

  if (!waitlisted) {
    await TournamentModel.updateOne(
      { id: tournamentId },
      { $inc: { registeredTeams: 1 } },
    );
  }

  return registration.toObject();
}

export async function updateRegistrationStatus(
  registrationId: string,
  status: "approved" | "rejected" | "pending",
): Promise<any> {
  const registration = await RegistrationModel.findOne({ id: registrationId });
  if (!registration) {
    throw new Error("REGISTRATION_NOT_FOUND");
  }

  const oldStatus = registration.get("status") || "pending";
  if (oldStatus === status) {
    return registration.toObject();
  }
  const tournamentId = String(registration.get("tournamentId"));

  /* a team on the waiting list can only move in when a slot is free */
  if (oldStatus === "waitlist" && status !== "rejected") {
    const t = await TournamentModel.findOne({ id: tournamentId });
    const group = t ? await pickFreeGroup(t, tournamentId) : null;
    if (!group) throw new Error("NO_FREE_SLOT");
    registration.set("group", group);
  }

  // Wallet-paid registrations get their entry fee refunded when rejected.
  if (
    status === "rejected" &&
    oldStatus !== "rejected" &&
    registration.get("paymentMethod") === "wallet" &&
    Number(registration.get("entryFee") || 0) > 0
  ) {
    const payerUid = (registration.get("members") || [])[0]?.uid;
    if (payerUid) {
      await refundEntryFee(
        payerUid,
        Number(registration.get("entryFee")),
        tournamentId,
        String(registration.get("id")),
        "Entry fee refund (registration rejected)",
      );
    }
  }

  registration.set("status", status);
  await registration.save();

  if (status === "rejected" && oldStatus !== "waitlist") {
    await TournamentModel.updateOne({ id: tournamentId }, { $inc: { registeredTeams: -1 } });
    await promoteNextFromWaitlist(tournamentId);          // the freed slot goes to the next team waiting
  } else if (oldStatus === "waitlist" && status !== "rejected") {
    await TournamentModel.updateOne({ id: tournamentId }, { $inc: { registeredTeams: 1 } });
  } else if ((status === "approved" || status === "pending") && oldStatus === "rejected") {
    await TournamentModel.updateOne({ id: tournamentId }, { $inc: { registeredTeams: 1 } });
  }

  if (status === "approved") {
    await giveReferralReward(registration.toObject());
    /* the "approved" message goes out once, even if the admin flips the status back and forth */
    const first = await RegistrationModel.updateOne({ id: registrationId, approvalNotified: { $ne: true } }, { $set: { approvalNotified: true } });
    if (!first.modifiedCount) return registration.toObject();
    const extras = await TournamentExtrasModel.findOne({ tournamentId }).lean();
    const t = await TournamentModel.findOne({ id: tournamentId }).lean();
    const link = extras?.groupLink ? `\n\nJoin the tournament group: ${extras.groupLink}` : "";
    await tellTeam(registration.toObject() as any, "Registration approved!", `Your team ${registration.get("teamName") || ""} is approved for ${t?.title || "the tournament"}.${link}`);
  }

  return registration.toObject();
}

export async function deleteRegistrationById(id: string): Promise<boolean> {
  const registration = await RegistrationModel.findOne({ id });
  if (!registration) return false;

  const status = registration.get("status") || "pending";
  await RegistrationModel.deleteOne({ id });

  // Decrement registeredTeams count if it held a slot
  if (status !== "rejected" && status !== "waitlist") {
    await TournamentModel.updateOne(
      { id: registration.get("tournamentId") },
      { $inc: { registeredTeams: -1 } },
    );
    await promoteNextFromWaitlist(String(registration.get("tournamentId")));
  }
  return true;
}

export async function getAllRegistrations(tournamentId?: string, memberUid?: string): Promise<any[]> {
  const query: any = {};
  if (tournamentId) query.tournamentId = tournamentId;
  if (memberUid) query["members.uid"] = memberUid;
  return RegistrationModel.find(query).lean();
}

export async function updateRegistrationStats(
  registrationId: string,
  stats: {
    kills: number;
    chickenDinner: number;
    totalPoints: number;
    rank: number;
  },
): Promise<any> {
  const doc = await RegistrationModel.findOneAndUpdate(
    { id: registrationId },
    {
      $set: {
        kills: stats.kills,
        chickenDinner: stats.chickenDinner,
        totalPoints: stats.totalPoints,
        rank: stats.rank,
      },
    },
    { new: true }
  );
  if (!doc) {
    throw new Error("REGISTRATION_NOT_FOUND");
  }
  return doc.toObject();
}

export async function updateRegistrationSlot(
  registrationId: string,
  slotNumber: number | null,
): Promise<any> {
  const doc = await RegistrationModel.findOneAndUpdate(
    { id: registrationId },
    { $set: { slotNumber: slotNumber === null || slotNumber === undefined ? null : Number(slotNumber) } },
    { new: true },
  );
  if (!doc) {
    throw new Error("REGISTRATION_NOT_FOUND");
  }
  return doc.toObject();
}


/** Moves the chosen teams to another stage (e.g. qualified teams to stage 2), optionally into a group of that stage. */
export async function promoteRegistrations(ids: string[], stage: number, group?: string): Promise<number> {
  const st = Math.max(1, Math.floor(Number(stage)) || 1);
  const set: Record<string, unknown> = { stage: st };
  if (group) set.group = group;
  const r = await RegistrationModel.updateMany({ id: { $in: ids } }, { $set: set });
  return r.modifiedCount;
}
