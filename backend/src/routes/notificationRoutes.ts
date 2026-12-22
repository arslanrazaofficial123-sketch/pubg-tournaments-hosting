import { Router } from "express";
import type { Request, Response } from "express";
import { requireAuth } from "../middleware/auth.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { NotificationModel } from "../models/Notification.js";
import { PushSubscriptionModel } from "../models/PushSubscription.js";
import { env } from "../config/env.js";
import { pushEnabled } from "../services/notificationService.js";

const router = Router();

/** Public key the browser needs to subscribe; `enabled` is false until the server has VAPID keys. */
router.get("/push/key", (_req: Request, res: Response) => {
  res.json({ enabled: pushEnabled(), publicKey: pushEnabled() ? env.vapidPublicKey : "" });
});

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const uid = (req as AuthenticatedRequest).user!.uid;
    const [items, unread, pushDevices] = await Promise.all([
      NotificationModel.find({ uid }).sort({ createdAt: -1 }).limit(30).lean(),
      NotificationModel.countDocuments({ uid, read: false }),
      PushSubscriptionModel.countDocuments({ uid }),
    ]);
    res.json({
      unread,
      pushDevices,
      items: items.map((n) => ({
        id: String(n._id),
        type: n.type,
        title: n.title,
        body: n.body,
        url: n.url,
        read: n.read,
        createdAt: (n as unknown as { createdAt?: Date }).createdAt?.toISOString?.() ?? "",
      })),
    });
  }),
);

router.post(
  "/read",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const uid = (req as AuthenticatedRequest).user!.uid;
    await NotificationModel.updateMany({ uid, read: false }, { $set: { read: true } });
    res.json({ success: true });
  }),
);

router.post(
  "/push/subscribe",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const uid = (req as AuthenticatedRequest).user!.uid;
    const sub = req.body?.subscription;
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth || typeof sub.endpoint !== "string") {
      res.status(400).json({ message: "Invalid push subscription" });
      return;
    }
    await PushSubscriptionModel.updateOne(
      { endpoint: sub.endpoint },
      { $set: { uid, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) }, userAgent: String(req.headers["user-agent"] || "").slice(0, 200) } },
      { upsert: true },
    );
    res.json({ success: true });
  }),
);

router.post(
  "/push/unsubscribe",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const uid = (req as AuthenticatedRequest).user!.uid;
    const endpoint = req.body?.endpoint;
    if (typeof endpoint === "string") await PushSubscriptionModel.deleteOne({ endpoint, uid });
    res.json({ success: true });
  }),
);

export default router;
