import mongoose, { Schema } from "mongoose";

/** Extra per-tournament information the admin fills in: group link, stream/replays, prize payouts. */
const schema = new Schema(
  {
    tournamentId: { type: String, required: true, unique: true },
    groupLink: { type: String, default: "" },        // WhatsApp / Discord group, shown to approved teams
    streamUrl: { type: String, default: "" },        // live stream
    replays: { type: [new Schema({ title: String, url: String }, { _id: false })], default: [] },
    payouts: {
      type: [
        new Schema(
          {
            id: { type: String, required: true },
            place: { type: String, default: "" },        // "1st", "MVP"...
            registrationId: { type: String, default: "" },
            teamName: { type: String, default: "" },
            amount: { type: Number, default: 0 },
            paid: { type: Boolean, default: false },
            paidAt: { type: Date, default: null },
            method: { type: String, default: "" },       // "EasyPaisa", "wallet"...
            note: { type: String, default: "" },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    livePublic: { type: Boolean, default: true },       // show the public live points table
  },
  { timestamps: true },
);
export const TournamentExtrasModel = mongoose.model("TournamentExtras", schema);
