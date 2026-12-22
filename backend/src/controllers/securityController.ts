import type { Request, Response } from "express";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { AuditLogModel } from "../models/AuditLog.js";
import { AdminSettingModel } from "../models/AdminSetting.js";
import { bcryptCheckAdmin } from "./authController.js";
import { audit, bumpEpoch, decryptSecret, delSetting, encryptSecret, getSetting, getTotpSecret, setSetting, registerFail, lockRemainingMs } from "../services/securityService.js";
import { newTotpSecret, otpauthUrl, verifyTotp } from "../utils/totp.js";

export const securityStatus = asyncHandler(async (_req: Request, res: Response) => {
  const enabled = !!(await getTotpSecret());
  const hasDbPassword = !!(await AdminSettingModel.findOne({ key: "admin_password" }).lean());
  res.json({ twoFactorEnabled: enabled, passwordSavedInPanel: hasDbPassword });
});

export const twoFactorSetup = asyncHandler(async (_req: Request, res: Response) => {
  if (await getTotpSecret()) { res.status(409).json({ message: "Two-step login is already on." }); return; }
  const secret = newTotpSecret();
  await setSetting("admin_totp_pending", encryptSecret(secret));
  res.json({ secret, otpauth: otpauthUrl(secret, "admin", "Epix Esports") });
});

export const twoFactorEnable = asyncHandler(async (req: Request, res: Response) => {
  const pendingBlob = await getSetting("admin_totp_pending");
  const pending = pendingBlob ? decryptSecret(pendingBlob) : null;
  if (!pending) { res.status(400).json({ message: "Start the setup first." }); return; }
  if (!verifyTotp(pending, String(req.body?.code || ""))) { res.status(400).json({ message: "That code is wrong. Check the time on your phone and try again." }); return; }
  await setSetting("admin_totp_secret", encryptSecret(pending));
  await delSetting("admin_totp_pending");
  await audit(req, { actor: "admin", role: "admin", action: "2fa-enabled", status: 200 });
  res.json({ success: true });
});

export const twoFactorDisable = asyncHandler(async (req: Request, res: Response) => {
  const secret = await getTotpSecret();
  if (!secret) { res.json({ success: true }); return; }
  const ms = await lockRemainingMs("admin", req);
  if (ms > 0) { res.status(429).json({ message: `Too many wrong attempts. Wait ${Math.ceil(ms / 1000)} seconds.` }); return; }
  const okPw = await bcryptCheckAdmin(String(req.body?.password || ""));
  const okCode = verifyTotp(secret, String(req.body?.code || ""));
  if (!okPw || !okCode) { await registerFail("admin", req); res.status(400).json({ message: "Password or code is wrong." }); return; }
  await delSetting("admin_totp_secret");
  await audit(req, { actor: "admin", role: "admin", action: "2fa-disabled", status: 200 });
  res.json({ success: true });
});

export const signOutEverywhere = asyncHandler(async (req: Request, res: Response) => {
  await bumpEpoch();
  await audit(req, { actor: "admin", role: "admin", action: "signed-out-everywhere", status: 200 });
  res.json({ success: true });
});

export const listAuditLog = asyncHandler(async (req: Request, res: Response) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  const filter: Record<string, unknown> = {};
  if (req.query.q) filter.action = { $regex: String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const rows = await AuditLogModel.find(filter).sort({ at: -1 }).limit(limit).lean();
  res.json({ entries: rows.map((r) => ({ at: r.at, actor: r.actor, role: r.role, action: r.action, target: r.target, status: r.status, ip: r.ip, note: r.note })) });
});
