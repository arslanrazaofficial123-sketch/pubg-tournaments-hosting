import webpush from "web-push";
import { env } from "../config/env.js";
import { NotificationModel } from "../models/Notification.js";
import { PushSubscriptionModel } from "../models/PushSubscription.js";

let vapidReady = false;
function setupVapid(): boolean {
  if (vapidReady) return true;
  if (!env.vapidPublicKey || !env.vapidPrivateKey) return false;
  try {
    webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
    vapidReady = true;
  } catch (err) {
    console.error("[push] invalid VAPID keys:", err);
  }
  return vapidReady;
}

export function pushEnabled(): boolean {
  return setupVapid();
}

export interface NotifyInput {
  uid: string;
  type?: "credentials" | "info";
  title: string;
  body: string;
  url?: string;
  matchId?: string;
}

export interface NotifyOutcome {
  inApp: boolean;
  pushSent: number;
  pushFailed: number;
}

/** Saves the in-app notification and pushes it to every phone / browser this player enabled. */
export async function notifyUser(input: NotifyInput): Promise<NotifyOutcome> {
  const out: NotifyOutcome = { inApp: false, pushSent: 0, pushFailed: 0 };
  const doc = {
    uid: input.uid,
    type: input.type || "info",
    title: input.title,
    body: input.body,
    url: input.url || "/dashboard",
    matchId: input.matchId || "",
    read: false,
  };

  try {
    if (doc.matchId) {
      await NotificationModel.updateOne(
        { uid: doc.uid, type: doc.type, matchId: doc.matchId },
        { $set: { ...doc, createdAt: new Date() } },
        { upsert: true },
      );
    } else {
      await NotificationModel.create(doc);
    }
    out.inApp = true;
  } catch (err) {
    console.error("[notify] could not save notification:", err);
  }

  if (!setupVapid()) return out;

  const subs = await PushSubscriptionModel.find({ uid: input.uid }).lean();
  const payload = JSON.stringify({ title: doc.title, body: doc.body, url: doc.url, tag: doc.matchId ? `match-${doc.matchId}` : undefined });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.keys?.p256dh ?? "", auth: s.keys?.auth ?? "" } }, payload, { TTL: 3600, urgency: "high" });
        out.pushSent++;
      } catch (err) {
        out.pushFailed++;
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await PushSubscriptionModel.deleteOne({ endpoint: s.endpoint }).catch(() => {});
        else console.error("[push] send failed:", code, (err as Error).message);
      }
    }),
  );
  return out;
}
