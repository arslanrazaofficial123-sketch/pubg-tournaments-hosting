import type { Request, Response } from "express";
import { asyncHandler } from "../middleware/asyncHandler.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { env } from "../config/env.js";
import { RegistrationModel } from "../models/Registration.js";
import { TournamentModel } from "../models/Tournament.js";
import { TournamentExtrasModel } from "../models/TournamentExtras.js";
import { SponsorModel } from "../models/Sponsor.js";
import { DisputeModel } from "../models/Dispute.js";
import mongoose from "mongoose";
import { UserModel } from "../models/User.js";
import { ShopOrderModel } from "../models/ShopOrder.js";
import { WaMessageModel, WaHeartbeat } from "../models/WaMessage.js";
import { notifyUser } from "../services/notificationService.js";
import { getOrCreateRefCode } from "../services/tournamentService.js";
import { creditPrize } from "../services/walletService.js";
import { getSetting, setSetting } from "../services/securityService.js";
import { uploadImage } from "../services/storageService.js";
import { queueWhatsApp } from "../utils/whatsapp.js";
import { getAlertRecipients } from "../utils/adminEmails.js";
import { sendEmail } from "../utils/email.js";

/** one row per prize line that is being / was paid: the unique key makes paying twice impossible even on two servers */
const PayoutClaim = mongoose.models.PayoutClaim || mongoose.model("PayoutClaim", new mongoose.Schema({ key: { type: String, unique: true } }, { timestamps: true }));

const rid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 11)}`;
const str = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const uidOf = (req: Request) => (req as AuthenticatedRequest).user?.uid || "";
const isStaff = (req: Request) => { const r = (req as AuthenticatedRequest).user?.role; return r === "admin" || r === "partner"; };

/** only http(s) links are kept (so nobody can plant a javascript: link on the site) */
function cleanUrl(v: unknown): string {
  const s = str(v, 500);
  if (!s) return "";
  try { const u = new URL(s); return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : ""; } catch { return ""; }
}

/** the player who registered the team (first member) is the captain; staff can always act */
export function isCaptain(reg: { members?: Array<{ uid?: string | null }> | null }, uid: string): boolean {
  return !!uid && (reg.members || [])[0]?.uid === uid;
}

async function extrasFor(tournamentId: string) {
  return (await TournamentExtrasModel.findOne({ tournamentId }).lean()) || { tournamentId, groupLink: "", streamUrl: "", replays: [], payouts: [], livePublic: true };
}

/* =========================  PUBLIC  ========================= */

export const publicLive = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = String(req.params.tournamentId);
  const t = await TournamentModel.findOne({ id: tournamentId }).lean();
  if (!t) { res.status(404).json({ message: "Tournament not found" }); return; }
  const ex = await extrasFor(tournamentId);
  if (ex.livePublic === false) { res.json({ tournament: { id: t.id, title: t.title, status: t.status }, hidden: true, teams: [] }); return; }
  const regs = await RegistrationModel.find({ tournamentId, status: "approved" }).lean();
  const teams = regs
    .map((r) => ({ id: r.id, teamName: r.teamName || r.members?.[0]?.inGameName || "Team", teamLogo: r.teamLogo || "", group: r.group, stage: r.stage || 1, kills: r.kills || 0, chickenDinner: r.chickenDinner || 0, totalPoints: r.totalPoints || 0, slotNumber: r.slotNumber ?? null }))
    .sort((a, b) => b.totalPoints - a.totalPoints || b.chickenDinner - a.chickenDinner || b.kills - a.kills || a.teamName.localeCompare(b.teamName))
    .map((x, i) => ({ ...x, position: i + 1 }));
  res.json({ tournament: { id: t.id, title: t.title, status: t.status, prizePool: t.prizePool }, hidden: false, streamUrl: ex.streamUrl || "", replays: ex.replays || [], teams, updatedAt: new Date().toISOString() });
});

export const publicTeam = asyncHandler(async (req: Request, res: Response) => {
  const reg = await RegistrationModel.findOne({ id: String(req.params.regId), status: { $in: ["approved", "pending"] } }).lean();
  if (!reg) { res.status(404).json({ message: "Team not found" }); return; }
  const uids = (reg.members || []).map((m) => m.uid);
  const all = await RegistrationModel.find({ "members.uid": { $in: uids }, status: "approved", teamName: reg.teamName }).lean();
  const titles = new Map((await TournamentModel.find({ id: { $in: all.map((a) => a.tournamentId) } }).select("id title status").lean()).map((t) => [t.id, t]));
  const history = all.map((a) => ({ registrationId: a.id, tournamentId: a.tournamentId, tournament: titles.get(a.tournamentId)?.title || a.tournamentId, status: titles.get(a.tournamentId)?.status || "", kills: a.kills || 0, chickenDinner: a.chickenDinner || 0, totalPoints: a.totalPoints || 0, rank: a.rank || 0 }));
  res.json({
    id: reg.id, teamName: reg.teamName || "", teamLogo: reg.teamLogo || "",
    members: (reg.members || []).map((m, i) => ({ uid: m.uid, inGameName: m.inGameName, picture: m.picture || "", captain: i === 0 })),
    totals: { tournaments: history.length, kills: history.reduce((s, h) => s + h.kills, 0), chickenDinner: history.reduce((s, h) => s + h.chickenDinner, 0), points: history.reduce((s, h) => s + h.totalPoints, 0), bestRank: history.map((h) => h.rank).filter((r) => r > 0).sort((a, b) => a - b)[0] || 0 },
    history,
  });
});

export const publicPlayer = asyncHandler(async (req: Request, res: Response) => {
  const uid = String(req.params.uid);
  const regs = await RegistrationModel.find({ "members.uid": uid, status: "approved" }).lean();
  const user = await UserModel.findOne({ uid }).select("inGameName avatar").lean();
  if (!user && regs.length === 0) { res.status(404).json({ message: "Player not found" }); return; }
  const titles = new Map((await TournamentModel.find({ id: { $in: regs.map((a) => a.tournamentId) } }).select("id title").lean()).map((t) => [t.id, t.title]));
  const me = regs.flatMap((r) => (r.members || []).filter((m) => m.uid === uid))[0];
  const matches = regs.map((r) => ({ registrationId: r.id, tournament: titles.get(r.tournamentId) || r.tournamentId, teamName: r.teamName || "", kills: r.kills || 0, chickenDinner: r.chickenDinner || 0, totalPoints: r.totalPoints || 0, rank: r.rank || 0 }));
  res.json({
    uid, inGameName: user?.inGameName || me?.inGameName || "", picture: me?.picture || user?.avatar || "",
    note: "Kills, wins and points are the totals of the teams this player played in.",
    totals: { tournaments: matches.length, teamKills: matches.reduce((s, m) => s + m.kills, 0), teamWins: matches.reduce((s, m) => s + m.chickenDinner, 0), teamPoints: matches.reduce((s, m) => s + m.totalPoints, 0) },
    tournaments: matches,
  });
});

export const publicSponsors = asyncHandler(async (_req: Request, res: Response) => {
  const rows = await SponsorModel.find({ active: true }).sort({ order: 1, createdAt: 1 }).lean();
  res.json(rows.map((s) => ({ id: s.id, name: s.name, logo: s.logo, link: s.link, tier: s.tier, note: s.note })));
});

export const sponsorClick = asyncHandler(async (req: Request, res: Response) => {
  await SponsorModel.updateOne({ id: String(req.params.id) }, { $inc: { clicks: 1 } });
  res.json({ ok: true });
});

const ORDER_STEPS = ["pending", "processing", "completed"];
/** an order is looked up with its number plus the last 4 digits of the WhatsApp number used on it */
export const publicOrder = asyncHandler(async (req: Request, res: Response) => {
  const o = await ShopOrderModel.findOne({ id: String(req.params.id) }).lean();
  const last4 = String(req.query.phone || "").replace(/\D/g, "").slice(-4);
  const wa = String(o?.whatsapp || "").replace(/\D/g, "");
  if (!o || last4.length < 4 || !wa.endsWith(last4)) { res.status(404).json({ message: "Order not found. Check the order number and the last 4 digits of your WhatsApp number." }); return; }
  res.json({ id: o.id, packageLabel: o.packageLabel, ucAmount: o.ucAmount, price: o.price, status: o.status, steps: ORDER_STEPS, adminNote: o.status === "failed" || o.status === "refunded" ? o.adminNote || "" : "", createdAt: (o as any).createdAt, updatedAt: (o as any).updatedAt });
});

/* =========================  PLAYER (signed in)  ========================= */

export const myReferral = asyncHandler(async (req: Request, res: Response) => {
  const uid = uidOf(req);
  const code = await getOrCreateRefCode(uid);
  const referred = await RegistrationModel.find({ referredBy: uid }).select("teamName status referralRewarded tournamentId").lean();
  const bonus = Number((await getSetting("referral_bonus")) || 0);
  res.json({ code, bonus, referred: referred.map((r) => ({ teamName: r.teamName || "", status: r.status, rewarded: !!r.referralRewarded })), approved: referred.filter((r) => r.status === "approved").length });
});

/** what a player of this tournament may see: the group link (approved teams) and the prize lines of his own team */
export const myExtras = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = String(req.params.tournamentId);
  const uid = uidOf(req);
  const ex = await extrasFor(tournamentId);
  const mine = await RegistrationModel.findOne({ tournamentId, "members.uid": uid }).lean();
  res.json({
    streamUrl: ex.streamUrl || "", replays: ex.replays || [],
    groupLink: mine && mine.status === "approved" ? ex.groupLink || "" : "",
    registrationId: mine?.id || "", status: mine?.status || "", captain: mine ? isCaptain(mine, uid) : false,
    payouts: mine ? (ex.payouts || []).filter((p) => p.registrationId === mine.id).map((p) => ({ place: p.place, amount: p.amount, paid: p.paid, paidAt: p.paidAt, method: p.method })) : [],
  });
});

export const createDispute = asyncHandler(async (req: Request, res: Response) => {
  const uid = uidOf(req);
  const reg = await RegistrationModel.findOne({ id: str(req.body?.registrationId, 60) }).lean();
  if (!reg || reg.status === "rejected") { res.status(404).json({ message: "Registration not found." }); return; }
  if (!isCaptain(reg, uid)) { res.status(403).json({ message: "Only the team captain (the player who registered the team) can file a complaint." }); return; }
  const message = str(req.body?.message, 2000);
  if (message.length < 10) { res.status(400).json({ message: "Please describe the problem (at least 10 characters)." }); return; }
  const open = await DisputeModel.countDocuments({ uid, status: { $in: ["open", "reviewing"] } });
  if (open >= 5) { res.status(429).json({ message: "You already have 5 open complaints. Wait for them to be answered first." }); return; }
  let evidence = "";
  const raw = String(req.body?.evidence || "");
  if (raw.startsWith("data:image/")) {
    if (raw.length > 6_000_000) { res.status(400).json({ message: "The screenshot is too large (max about 4 MB)." }); return; }
    try { evidence = await uploadImage({ kind: "dispute", uid, teamName: reg.teamName || undefined, dataUrl: raw }); } catch { evidence = raw.length < 1_500_000 ? raw : ""; }
  }
  const d = await DisputeModel.create({ id: rid("dsp"), tournamentId: reg.tournamentId, registrationId: reg.id, teamName: reg.teamName || "", uid, matchRef: str(req.body?.matchRef, 120), message, evidence });
  const t = await TournamentModel.findOne({ id: reg.tournamentId }).lean();
  void (async () => {
    try {
      const to = await getAlertRecipients("contact");
      if (to.length) await sendEmail(to, `New complaint - ${reg.teamName || "team"} (${t?.title || reg.tournamentId})`, `<p><b>${reg.teamName || "Team"}</b> filed a complaint in <b>${t?.title || reg.tournamentId}</b>${d.matchRef ? ` (${d.matchRef})` : ""}.</p><p>${message.replace(/</g, "&lt;")}</p><p>Open the admin panel &rarr; Complaints to answer it.</p>`);
    } catch { /* mail is best effort */ }
  })();
  res.status(201).json({ id: d.id, status: d.status });
});

export const myDisputes = asyncHandler(async (req: Request, res: Response) => {
  const rows = await DisputeModel.find({ uid: uidOf(req) }).sort({ createdAt: -1 }).limit(50).lean();
  res.json(rows.map((d) => ({ id: d.id, tournamentId: d.tournamentId, registrationId: d.registrationId, matchRef: d.matchRef, message: d.message, status: d.status, adminReply: d.adminReply, createdAt: (d as any).createdAt })));
});

/* =========================  ADMIN / STAFF  ========================= */

export const adminGetExtras = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = String(req.params.tournamentId);
  const ex = await extrasFor(tournamentId);
  const regs = await RegistrationModel.find({ tournamentId, status: "approved" }).select("id teamName members").lean();
  res.json({ ...ex, teams: regs.map((r) => ({ id: r.id, teamName: r.teamName || "", captainUid: r.members?.[0]?.uid || "" })) });
});

export const adminSaveExtras = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = String(req.params.tournamentId);
  const b = req.body || {};
  const set: Record<string, unknown> = {};
  if ("groupLink" in b) set.groupLink = cleanUrl(b.groupLink);
  if ("streamUrl" in b) set.streamUrl = cleanUrl(b.streamUrl);
  if ("livePublic" in b) set.livePublic = !!b.livePublic;
  if (Array.isArray(b.replays)) set.replays = b.replays.slice(0, 40).map((r: any) => ({ title: str(r?.title, 120), url: cleanUrl(r?.url) })).filter((r: any) => r.url);
  await TournamentExtrasModel.updateOne({ tournamentId }, { $set: set, $setOnInsert: { tournamentId } }, { upsert: true });
  res.json(await extrasFor(tournamentId));
});

export const adminSavePayouts = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = String(req.params.tournamentId);
  const rows = Array.isArray(req.body?.payouts) ? req.body.payouts.slice(0, 100) : [];
  const old = new Map(((await extrasFor(tournamentId)).payouts || []).map((p) => [p.id, p]));
  const regs = new Map((await RegistrationModel.find({ tournamentId }).select("id teamName").lean()).map((r) => [r.id, r.teamName || ""]));
  const payouts = rows.map((p: any) => {
    const id = str(p?.id, 40) || rid("pay");
    const prev = old.get(id);
    const paid = !!p?.paid;
    return { id, place: str(p?.place, 40), registrationId: str(p?.registrationId, 60), teamName: regs.get(str(p?.registrationId, 60)) || str(p?.teamName, 80), amount: Math.max(0, Number(p?.amount) || 0), paid, paidAt: paid ? (prev?.paidAt || new Date()) : null, method: str(p?.method, 40), note: str(p?.note, 200) };
  });
  await TournamentExtrasModel.updateOne({ tournamentId }, { $set: { payouts }, $setOnInsert: { tournamentId } }, { upsert: true });
  res.json((await extrasFor(tournamentId)).payouts);
});

/** pays one prize line into the captain's wallet and marks it paid (only once) */
export const adminPayoutToWallet = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = String(req.params.tournamentId);
  const pid = String(req.params.payoutId);
  const ex = await extrasFor(tournamentId);
  const line = (ex.payouts || []).find((p) => p.id === pid);
  if (!line) { res.status(404).json({ message: "Prize line not found." }); return; }
  if (line.paid) { res.status(409).json({ message: "This prize is already marked paid." }); return; }
  if (!(line.amount > 0)) { res.status(400).json({ message: "Set an amount first." }); return; }
  const reg = await RegistrationModel.findOne({ id: line.registrationId }).lean();
  const uid = reg?.members?.[0]?.uid;
  if (!reg || !uid) { res.status(400).json({ message: "Choose the winning team for this line first." }); return; }
  try { await PayoutClaim.create({ key: `${tournamentId}:${pid}` }); }
  catch { res.status(409).json({ message: "This prize is already marked paid." }); return; }
  const markLine = async (paid: boolean) => {
    const cur = await extrasFor(tournamentId);
    const payouts = (cur.payouts || []).map((p) => (p.id === pid ? { ...p, paid, paidAt: paid ? new Date() : null, method: paid ? "wallet" : "" } : p));
    await TournamentExtrasModel.updateOne({ tournamentId }, { $set: { payouts } });
  };
  await markLine(true);
  try {
    await creditPrize(uid, { amount: line.amount, description: `Prize: ${line.place || "reward"} (${reg.teamName || ""})`, tournamentId });
  } catch (err) {
    await markLine(false);
    await PayoutClaim.deleteOne({ key: `${tournamentId}:${pid}` });
    res.status(400).json({ message: err instanceof Error && err.message === "USER_NOT_FOUND" ? "The captain has no account to pay into." : "Could not credit the wallet." });
    return;
  }
  await notifyUser({ uid, title: "Prize added to your wallet", body: `Rs ${line.amount} (${line.place || "prize"}) was added to your wallet.`, url: "/wallet" }).catch(() => {});
  res.json({ success: true });
});

export const adminListSponsors = asyncHandler(async (_req: Request, res: Response) => {
  res.json(await SponsorModel.find({}).sort({ order: 1, createdAt: 1 }).lean());
});
export const adminSaveSponsor = asyncHandler(async (req: Request, res: Response) => {
  const b = req.body || {};
  const name = str(b.name, 80);
  if (!name) { res.status(400).json({ message: "Sponsor name is required." }); return; }
  let logo = str(b.logo, 600);
  if (String(b.logo || "").startsWith("data:image/")) {
    try { logo = await uploadImage({ kind: "sponsor", teamName: name, dataUrl: String(b.logo) }); } catch { logo = String(b.logo).length < 1_000_000 ? String(b.logo) : ""; }
  } else if (logo) logo = cleanUrl(logo);
  const doc = { name, logo, link: cleanUrl(b.link), tier: ["title", "gold", "silver", "partner"].includes(b.tier) ? b.tier : "partner", note: str(b.note, 200), active: b.active !== false, order: Number(b.order) || 0 };
  const id = str(req.params.id, 40);
  if (id) {
    const r = await SponsorModel.findOneAndUpdate({ id }, { $set: doc }, { new: true }).lean();
    if (!r) { res.status(404).json({ message: "Sponsor not found." }); return; }
    res.json(r);
  } else {
    res.status(201).json((await SponsorModel.create({ id: rid("sp"), ...doc })).toObject());
  }
});
export const adminDeleteSponsor = asyncHandler(async (req: Request, res: Response) => {
  await SponsorModel.deleteOne({ id: String(req.params.id) });
  res.json({ ok: true });
});

export const adminListDisputes = asyncHandler(async (req: Request, res: Response) => {
  const f: Record<string, unknown> = {};
  if (req.query.status) f.status = String(req.query.status);
  res.json(await DisputeModel.find(f).sort({ createdAt: -1 }).limit(300).lean());
});
export const adminUpdateDispute = asyncHandler(async (req: Request, res: Response) => {
  const status = str(req.body?.status, 20);
  if (status && !["open", "reviewing", "resolved", "rejected"].includes(status)) { res.status(400).json({ message: "Invalid status." }); return; }
  const set: Record<string, unknown> = { handledBy: (req as AuthenticatedRequest).user?.role || "" };
  if (status) set.status = status;
  if ("adminReply" in (req.body || {})) set.adminReply = str(req.body.adminReply, 1500);
  const d = await DisputeModel.findOneAndUpdate({ id: String(req.params.id) }, { $set: set }, { new: true }).lean();
  if (!d) { res.status(404).json({ message: "Complaint not found." }); return; }
  if (status && status !== "open") {
    const label = status === "resolved" ? "resolved" : status === "rejected" ? "rejected" : "under review";
    await notifyUser({ uid: d.uid, title: `Your complaint is ${label}`, body: d.adminReply ? `Reply: ${d.adminReply}` : `The organiser marked your complaint (${d.teamName}) as ${label}.`, url: "/dashboard" }).catch(() => {});
  }
  res.json(d);
});

export const adminReferralSettings = asyncHandler(async (req: Request, res: Response) => {
  if (req.method === "PUT") {
    const v = Math.max(0, Math.min(100000, Number(req.body?.bonus) || 0));
    await setSetting("referral_bonus", String(v));
  }
  const rows = await RegistrationModel.find({ referredBy: { $ne: "" } }).select("teamName status referredBy referralRewarded tournamentId").lean();
  const by = new Map<string, { uid: string; total: number; approved: number; rewarded: number }>();
  for (const r of rows) {
    const e = by.get(r.referredBy) || { uid: r.referredBy, total: 0, approved: 0, rewarded: 0 };
    e.total++; if (r.status === "approved") e.approved++; if (r.referralRewarded) e.rewarded++; by.set(r.referredBy, e);
  }
  const names = new Map((await UserModel.find({ uid: { $in: [...by.keys()] } }).select("uid inGameName").lean()).map((u) => [u.uid, u.inGameName || ""]));
  res.json({ bonus: Number((await getSetting("referral_bonus")) || 0), referrers: [...by.values()].map((e) => ({ ...e, name: names.get(e.uid) || "" })).sort((a, b) => b.approved - a.approved) });
});

/* ----- WhatsApp gateway: status + one test message ----- */
export const adminWhatsAppStatus = asyncHandler(async (_req: Request, res: Response) => {
  const hb = await WaHeartbeat.findOne({ key: "gateway" }).lean();
  const [pending, sent, failed] = await Promise.all([WaMessageModel.countDocuments({ status: { $in: ["pending", "sending"] } }), WaMessageModel.countDocuments({ status: "sent" }), WaMessageModel.countDocuments({ status: "failed" })]);
  const seenAgo = hb?.at ? Date.now() - new Date(hb.at).getTime() : null;
  res.json({ configured: !!env.waGatewaySecret, gatewayOnline: seenAgo !== null && seenAgo < 60_000, gatewayConnected: !!hb?.connected && seenAgo !== null && seenAgo < 60_000, number: hb?.number || "", lastSeenSecondsAgo: seenAgo === null ? null : Math.round(seenAgo / 1000), pending, sent, failed });
});

export const adminWhatsAppTest = asyncHandler(async (req: Request, res: Response) => {
  const to = str(req.body?.to, 20).replace(/[^\d+]/g, "");
  if (to.replace(/\D/g, "").length < 10) { res.status(400).json({ message: "Enter a full WhatsApp number, e.g. 03xx1234567." }); return; }
  const text = str(req.body?.text, 500) || "Epix Esports test message: WhatsApp sending works. You can ignore this message.";
  const how = await queueWhatsApp(to, text, { teamName: "TEST" });
  if (how === "link") { res.status(503).json({ message: "WhatsApp sending is not set up on the server (needs WA_GATEWAY_SECRET with the gateway running, or a WhatsApp API key)." }); return; }
  const m = how === "queued" ? await WaMessageModel.findOne({ teamName: "TEST" }).sort({ createdAt: -1 }).lean() : null;
  res.json({ how, messageId: m ? String(m._id) : "" });
});

export const adminWhatsAppMessage = asyncHandler(async (req: Request, res: Response) => {
  const m = await WaMessageModel.findById(String(req.params.id)).lean();
  if (!m) { res.status(404).json({ message: "Not found" }); return; }
  res.json({ status: m.status, tries: m.tries, error: m.error || "", sentAt: m.sentAt });
});

/* ----- shop order status messages ----- */
export async function tellOrderStatus(order: { id: string; status: string; whatsapp?: string | null; pubgUid?: string; packageLabel?: string; adminNote?: string | null }) {
  const nice: Record<string, string> = { processing: "is being processed", completed: "is COMPLETED - the UC was added", failed: "could not be completed", refunded: "was refunded" };
  const what = nice[order.status];
  if (!what) return;
  const link = `${env.clientUrl.replace(/\/$/, "")}/track-order?id=${order.id}`;
  const text = `*Epix UC Shop*\n\nYour order ${order.id} (${order.packageLabel || "UC"}) ${what}.${order.adminNote && (order.status === "failed" || order.status === "refunded") ? `\n\nNote: ${order.adminNote}` : ""}\n\nTrack it: ${link}`;
  if (order.whatsapp) await queueWhatsApp(order.whatsapp, text, { teamName: "ORDER" }).catch(() => {});
  if (order.pubgUid) await notifyUser({ uid: order.pubgUid, title: `UC order ${order.status}`, body: `Order ${order.id} ${what}.`, url: "/shop" }).catch(() => {});
}
