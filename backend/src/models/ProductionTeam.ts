import { Schema, model } from "mongoose";

const productionPlayerSchema = new Schema(
  {
    uid: { type: String, required: true },
    photo: { type: String, required: true },
    bytes: { type: Number, default: 0 },
  },
  { _id: false },
);

const productionTeamSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    tournamentId: { type: String, required: true, index: true },
    teamName: { type: String, required: true },
    // the team's clan tag (e.g. "DKx E"); flows into the NodeCG roster / Team Slots
    teamTag: { type: String, default: "" },
    // WhatsApp number of the team contact (required on every submission)
    whatsapp: { type: String, default: "" },
    teamLogo: { type: String, required: true },
    logoBytes: { type: Number, default: 0 },
    // "A", "B"... when the tournament has groups, "" otherwise
    group: { type: String, default: "" },
    players: { type: [productionPlayerSchema], default: [] },
    // "organizer" = added from the production desk, "link" = submitted via the public share link
    source: { type: String, enum: ["organizer", "link"], default: "organizer" },
    // where the team lands on each map: { Erangel: {x, y}, ... } (x, y = 0..1 of the map picture)
    drops: { type: Schema.Types.Mixed, default: {} },
    // sha256 of the team's private edit token (link submissions only)
    editTokenHash: { type: String, default: null, index: true },
  },
  { timestamps: true },
);

export const ProductionTeamModel = model("ProductionTeam", productionTeamSchema);
