import type { Request, Response } from "express";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { audit } from "../services/securityService.js";
import { TournamentModel } from "../models/Tournament.js";
import { RegistrationModel } from "../models/Registration.js";
import { MatchModel } from "../models/Match.js";
import { UserModel } from "../models/User.js";
import { ShopOrderModel } from "../models/ShopOrder.js";
import { WalletTransactionModel } from "../models/WalletTransaction.js";
import { TournamentExtrasModel } from "../models/TournamentExtras.js";
import { SponsorModel } from "../models/Sponsor.js";
import { DisputeModel } from "../models/Dispute.js";
import { AlertRecipientModel } from "../models/AlertRecipient.js";

/**
 * One JSON file with the data that matters (tournaments, teams, matches, players, orders, wallet, prizes...).
 * Password hashes, recovery passwords, 2FA secrets, push keys and the admin password are NOT included.
 */
export const downloadBackup = asyncHandler(async (req: Request, res: Response) => {
  const users = await UserModel.find({}).select("-password -recoveryPassword -googleId").lean();
  const data = {
    exportedAt: new Date().toISOString(),
    note: "Passwords, 2FA secrets and push keys are never included in this file.",
    tournaments: await TournamentModel.find({}).lean(),
    registrations: await RegistrationModel.find({}).lean(),
    matches: await MatchModel.find({}).select("-roomPassword").lean(),
    users,
    shopOrders: await ShopOrderModel.find({}).lean(),
    walletTransactions: await WalletTransactionModel.find({}).lean(),
    tournamentExtras: await TournamentExtrasModel.find({}).lean(),
    sponsors: await SponsorModel.find({}).lean(),
    disputes: await DisputeModel.find({}).lean(),
    alertRecipients: await AlertRecipientModel.find({}).lean(),
  };
  await audit(req, { actor: "admin", role: "admin", action: "backup-downloaded", status: 200 });
  const name = `epix-backup-${new Date().toISOString().slice(0, 10)}.json`;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.send(JSON.stringify(data));
});
