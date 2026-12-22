import { Schema, model } from "mongoose";

/** A phone / browser that agreed to receive push notifications. */
const pushSubscriptionSchema = new Schema(
  {
    uid: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String, default: "" },
  },
  { timestamps: true },
);

export const PushSubscriptionModel = model("PushSubscription", pushSubscriptionSchema);
