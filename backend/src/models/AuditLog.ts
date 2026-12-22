import mongoose, { Schema } from "mongoose";

const schema = new Schema(
  {
    at: { type: Date, default: Date.now, index: true },
    actor: { type: String, default: "" },        // admin / partner / a player uid
    role: { type: String, default: "" },
    action: { type: String, required: true },    // e.g. "login", "PUT /tournaments/registrations/:id/status"
    target: { type: String, default: "" },
    status: { type: Number, default: 0 },
    ip: { type: String, default: "" },
    note: { type: String, default: "" },
  },
  { versionKey: false },
);
export const AuditLogModel = mongoose.model("AuditLog", schema);
