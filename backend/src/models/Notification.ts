import { Schema, model } from "mongoose";

/** One in-app notification for one player (shown in the bell on the dashboard). */
const notificationSchema = new Schema(
  {
    uid: { type: String, required: true, index: true },
    type: { type: String, enum: ["credentials", "info"], default: "info" },
    title: { type: String, required: true },
    body: { type: String, default: "" },
    url: { type: String, default: "/dashboard" },
    matchId: { type: String, default: "" },
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);
notificationSchema.index({ uid: 1, createdAt: -1 });
/* one credentials notification per player per match: a re-send updates it instead of piling up */
notificationSchema.index({ uid: 1, type: 1, matchId: 1 }, { unique: true, partialFilterExpression: { matchId: { $gt: "" } } });

export const NotificationModel = model("Notification", notificationSchema);
