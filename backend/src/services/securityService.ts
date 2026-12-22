import crypto from "crypto";
import type { Request } from "express";
import { env } from "../config/env.js";
import { AdminSettingModel } from "../models/AdminSetting.js";
import { LoginAttemptModel } from "../models/LoginAttempt.js";
import { AuditLogModel } from "../models/AuditLog.js";

/* gentle on purpose: a real owner can mistype a few times; only a long run of wrong guesses pauses that address for a minute */
export const MAX_FAILS = 10;
export const LOCK_SECONDS = 60;

export function clientIp(req: Request): string {
  return String(req.ip || req.socket?.remoteAddress || "").replace(/^::ffff:/, "");
}

/* ---------- login lockout ---------- */
export async function lockRemainingMs(kind: string, req: Request): Promise<number> {
  try {
    const row = await LoginAttemptModel.findOne({ key: `${kind}:${clientIp(req)}` }).lean();
    const until = row?.lockedUntil ? new Date(row.lockedUntil).getTime() : 0;
    return Math.max(0, until - Date.now());
  } catch { return 0; }
}

export async function registerFail(kind: string, req: Request): Promise<{ locked: boolean; left: number }> {
  const key = `${kind}:${clientIp(req)}`;
  try {
    const row = await LoginAttemptModel.findOneAndUpdate(
      { key }, { $inc: { count: 1 }, $set: { updatedAt: new Date() } }, { upsert: true, new: true },
    );
    if (row.count >= MAX_FAILS) {
      await LoginAttemptModel.updateOne({ key }, { $set: { lockedUntil: new Date(Date.now() + LOCK_SECONDS * 1000), count: 0 } });
      return { locked: true, left: 0 };
    }
    return { locked: false, left: MAX_FAILS - row.count };
  } catch { return { locked: false, left: MAX_FAILS }; }
}

export async function clearFails(kind: string, req: Request): Promise<void> {
  try { await LoginAttemptModel.deleteOne({ key: `${kind}:${clientIp(req)}` }); } catch { /* ignore */ }
}

/* ---------- audit log ---------- */
export async function audit(req: Request | null, e: { actor?: string; role?: string; action: string; target?: string; status?: number; note?: string; ip?: string }): Promise<void> {
  try {
    await AuditLogModel.create({
      actor: e.actor || "", role: e.role || "", action: e.action, target: e.target || "",
      status: e.status || 0, note: (e.note || "").slice(0, 300), ip: e.ip || (req ? clientIp(req) : ""),
    });
  } catch { /* the log must never break a request */ }
}

/* ---------- 2FA secret (stored encrypted, key derived from JWT_SECRET) ---------- */
function key(): Buffer { return crypto.createHash("sha256").update(`totp:${env.jwtSecret}`).digest(); }
export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${enc.toString("base64")}`;
}
export function decryptSecret(blob: string): string | null {
  try {
    const [iv, tag, enc] = blob.split(".").map((p) => Buffer.from(p, "base64"));
    const d = crypto.createDecipheriv("aes-256-gcm", key(), iv); d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch { return null; }
}

export async function getSetting(k: string): Promise<string | null> {
  const row = await AdminSettingModel.findOne({ key: k }).lean();
  return row ? String(row.value) : null;
}
export async function setSetting(k: string, v: string): Promise<void> {
  await AdminSettingModel.findOneAndUpdate({ key: k }, { value: v }, { upsert: true });
}
export async function delSetting(k: string): Promise<void> { await AdminSettingModel.deleteOne({ key: k }); }

export async function getTotpSecret(): Promise<string | null> {
  const v = await getSetting("admin_totp_secret");
  return v ? decryptSecret(v) : null;
}

/* ---------- "sign out everywhere": a counter put inside every staff token ---------- */
let epochCache: { v: number; at: number } | null = null;
export async function getEpoch(): Promise<number> {
  if (epochCache && Date.now() - epochCache.at < 5000) return epochCache.v;
  let v = 0;
  try { v = Number((await getSetting("staff_session_epoch")) || 0) || 0; } catch { v = epochCache?.v ?? 0; }
  epochCache = { v, at: Date.now() };
  return v;
}
export async function bumpEpoch(): Promise<number> {
  const v = (await getEpoch()) + 1;
  await setSetting("staff_session_epoch", String(v));
  epochCache = { v, at: Date.now() };
  return v;
}
