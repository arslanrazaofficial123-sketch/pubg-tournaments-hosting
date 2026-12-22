import mongoose, { Schema } from "mongoose";

/** failed panel-login counter per (kind + client address); a lock lasts until lockedUntil */
const schema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    updatedAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 },
  },
  { versionKey: false },
);
export const LoginAttemptModel = mongoose.model("LoginAttempt", schema);
