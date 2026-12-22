import mongoose from "mongoose";
import { env } from "../config/env.js";
import { AlertRecipientModel, type AlertType } from "../models/AlertRecipient.js";

/** Owner + co-admin inboxes that always get admin alerts (kept so nothing is lost if env is empty). */
const DEFAULT_ADMIN_EMAILS = ["arslanrazaofficial123@gmail.com", "saadbhatti11111@gmail.com"];

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Every admin address: ALERT_EMAIL + ADMIN_EMAILS (comma / semicolon / space separated) + defaults, de-duplicated. */
export function getAdminEmails(): string[] {
  const raw = [env.alertEmail, env.adminEmails].join(",");
  const parsed = raw.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  const all = [...parsed, ...DEFAULT_ADMIN_EMAILS];
  return Array.from(new Set(all)).filter((e) => EMAIL_RE.test(e));
}

/** True when at least one channel (Gmail SMTP or Resend) can send mail. */
export function canSendMail(): boolean {
  return Boolean((env.smtpUser && env.smtpPass) || env.resendApiKey);
}

/**
 * Inboxes for one kind of alert: the built-in admin list (env + defaults, always on)
 * plus every panel-added recipient who ticked this alert type. A database problem never blocks an alert.
 */
export async function getAlertRecipients(type: AlertType): Promise<string[]> {
  const base = getAdminEmails();
  try {
    if (mongoose.connection.readyState !== 1) return base;
    const rows = await AlertRecipientModel.find({ active: true, types: type }).select("email").lean();
    const extra = rows.map((r) => String(r.email || "").toLowerCase()).filter((e: string) => EMAIL_RE.test(e));
    return Array.from(new Set([...base, ...extra]));
  } catch (err) {
    console.error("getAlertRecipients failed, using built-in list:", err);
    return base;
  }
}
