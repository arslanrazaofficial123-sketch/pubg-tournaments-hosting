import mongoose, { Schema } from "mongoose";

export const ALERT_TYPES = ["registration", "order", "credentials", "contact", "error"] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

/** An extra inbox the admin added from the panel, with the alert kinds it should receive. */
const alertRecipientSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    label: { type: String, default: "", trim: true },
    types: { type: [String], enum: ALERT_TYPES, default: [] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const AlertRecipientModel = mongoose.models.AlertRecipient || mongoose.model("AlertRecipient", alertRecipientSchema);
