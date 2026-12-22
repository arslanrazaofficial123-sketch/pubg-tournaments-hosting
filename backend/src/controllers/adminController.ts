import type { Request, Response } from "express";
import mongoose from "mongoose";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { ALERT_TYPES, AlertRecipientModel } from "../models/AlertRecipient.js";
import { canSendMail, getAdminEmails } from "../utils/adminEmails.js";
import { sendEmail } from "../utils/email.js";

export const getDatabaseStats = asyncHandler(async (_req: Request, res: Response) => {
  if (!mongoose.connection.db) {
    res.status(503).json({ message: "Database not connected" });
    return;
  }

  const db = mongoose.connection.db;
  const dbStats = await db.stats();

  const collectionsList = await db.listCollections().toArray();
  const collections = await Promise.all(
    collectionsList
      .map((c) => c.name)
      .filter((name) => !name.startsWith("system."))
      .map(async (name) => {
        const stats = (await db.command({ collStats: name, scale: 1 })) as unknown as {
          count: number;
          avgObjSize: number;
          size: number;
          storageSize: number;
          totalIndexSize: number;
          nindexes: number;
        };
        return {
          name,
          count: stats.count ?? 0,
          avgObjSize: stats.avgObjSize ?? 0,
          dataSize: stats.size ?? 0,
          storageSize: stats.storageSize ?? 0,
          indexSize: stats.totalIndexSize ?? 0,
          totalIndexes: stats.nindexes ?? 0,
        };
      }),
  );

  collections.sort((a, b) => b.dataSize - a.dataSize);

  res.json({
    database: db.databaseName,
    dataSize: dbStats.dataSize ?? 0,
    storageSize: dbStats.storageSize ?? 0,
    indexSize: dbStats.indexSize ?? 0,
    totalDocuments: dbStats.objects ?? 0,
    collectionsCount: dbStats.collections ?? 0,
    indexesCount: dbStats.indexes ?? 0,
    avgObjSize: dbStats.avgObjSize ?? 0,
    fsUsedSize: dbStats.fsUsedSize ?? 0,
    fsTotalSize: dbStats.fsTotalSize ?? 0,
    collections,
  });
});

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

function cleanTypes(input: unknown): string[] {
  const arr = Array.isArray(input) ? input : [];
  return Array.from(new Set(arr.filter((t): t is string => typeof t === "string" && (ALERT_TYPES as readonly string[]).includes(t))));
}

export const listAlertRecipients = asyncHandler(async (_req: Request, res: Response) => {
  const rows = await AlertRecipientModel.find().sort({ createdAt: 1 }).lean();
  res.json({
    types: ALERT_TYPES,
    builtIn: getAdminEmails(),
    recipients: rows.map((r) => ({ id: String(r._id), email: r.email, label: r.label || "", types: r.types, active: r.active })),
  });
});

export const addAlertRecipient = asyncHandler(async (req: Request, res: Response) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) { res.status(400).json({ message: "Enter a valid email address." }); return; }
  if (getAdminEmails().includes(email)) { res.status(409).json({ message: "This address is already a built-in admin inbox." }); return; }
  if (await AlertRecipientModel.exists({ email })) { res.status(409).json({ message: "This email is already added." }); return; }
  const doc = await AlertRecipientModel.create({
    email,
    label: String(req.body?.label ?? "").slice(0, 60),
    types: cleanTypes(req.body?.types ?? ALERT_TYPES),
    active: true,
  });
  res.status(201).json({ id: String(doc._id), email: doc.email, label: doc.label, types: doc.types, active: doc.active });
});

export const updateAlertRecipient = asyncHandler(async (req: Request, res: Response) => {
  const patch: Record<string, unknown> = {};
  if (req.body?.types !== undefined) patch.types = cleanTypes(req.body.types);
  if (typeof req.body?.active === "boolean") patch.active = req.body.active;
  if (typeof req.body?.label === "string") patch.label = req.body.label.slice(0, 60);
  const doc = await AlertRecipientModel.findByIdAndUpdate(req.params.id, patch, { new: true });
  if (!doc) { res.status(404).json({ message: "Recipient not found." }); return; }
  res.json({ id: String(doc._id), email: doc.email, label: doc.label, types: doc.types, active: doc.active });
});

export const removeAlertRecipient = asyncHandler(async (req: Request, res: Response) => {
  const doc = await AlertRecipientModel.findByIdAndDelete(req.params.id);
  if (!doc) { res.status(404).json({ message: "Recipient not found." }); return; }
  res.json({ ok: true });
});

/** Sends one real test mail to every inbox that can get alerts, so the admin sees whether mail really arrives. */
export const sendAlertTest = asyncHandler(async (_req: Request, res: Response) => {
  if (!canSendMail()) {
    res.status(503).json({ message: "No mail service is set up on the server. Set RESEND_API_KEY, or SMTP_USER and SMTP_PASS, then redeploy." });
    return;
  }
  const extra = (await AlertRecipientModel.find({ active: true }).lean()).map((r) => String(r.email));
  const to = Array.from(new Set([...getAdminEmails(), ...extra]));
  const ok = await sendEmail(
    to,
    "[EPIX] Test alert - mail is working",
    `<p>This is a test from the EPIX admin panel (Alert Emails). If you can read this, alerts will reach this inbox.</p><p>Sent at ${new Date().toISOString()}</p>`,
  ).catch(() => false);
  if (!ok) {
    res.status(502).json({ message: "The mail service refused the message. Check the mail settings (key / password) on the server and its logs.", to });
    return;
  }
  res.json({ ok: true, to });
});
