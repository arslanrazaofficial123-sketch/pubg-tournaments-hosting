import type { Request, Response } from "express";
import { asyncHandler } from "../middleware/asyncHandler.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { RegistrationModel } from "../models/Registration.js";
import { cleanDrops } from "./productionController.js";
import { isCaptain } from "./extrasController.js";

type Reg = {
  id: string;
  tournamentId: string;
  teamName?: string;
  teamLogo?: string;
  group?: string;
  status: string;
  members?: Array<{ uid: string }>;
  drops?: unknown;
};

function isStaff(req: Request): boolean {
  const role = (req as AuthenticatedRequest).user?.role;
  return role === "admin" || role === "partner";
}

function isMember(req: Request, reg: Reg): boolean {
  const uid = (req as AuthenticatedRequest).user?.uid;
  return Boolean(uid) && (reg.members || []).some((m) => m.uid === uid);
}

/** A player of the team (or staff) sets where the team lands on each map. Replaces the saved spots. */
export const updateRegistrationDrops = asyncHandler(async (req: Request, res: Response) => {
  const reg = (await RegistrationModel.findOne({ id: String(req.params.id) }).lean()) as Reg | null;
  if (!reg) { res.status(404).json({ message: "Registration not found" }); return; }
  if (!isStaff(req) && !isMember(req, reg)) { res.status(403).json({ message: "Only a player of this team can change its drop spots." }); return; }
  if (!isStaff(req) && !isCaptain(reg, (req as AuthenticatedRequest).user?.uid || "")) { res.status(403).json({ message: "Only the team captain (the player who registered the team) can change the drop spots. You can view them." }); return; }
  if (reg.status === "rejected") { res.status(409).json({ message: "This registration was rejected." }); return; }
  const drops = cleanDrops(req.body?.drops);
  await RegistrationModel.updateOne({ id: reg.id }, { $set: { drops } });
  res.json({ id: reg.id, drops });
});

/** Every approved team of a tournament that has marked a spot; visible to players of that tournament and staff. */
export const getTournamentDrops = asyncHandler(async (req: Request, res: Response) => {
  const tournamentId = String(req.params.id);
  const regs = (await RegistrationModel.find({ tournamentId, status: "approved" })
    .select("id teamName teamLogo group status members drops")
    .lean()) as Reg[];
  const mine = isStaff(req) || regs.some((r) => isMember(req, r)) ||
    Boolean(await RegistrationModel.exists({ tournamentId, "members.uid": (req as AuthenticatedRequest).user?.uid }));
  if (!mine) { res.status(403).json({ message: "Register for this tournament to see the drop map." }); return; }
  res.json(
    regs
      .map((r) => ({ id: r.id, teamName: r.teamName || "", teamLogo: r.teamLogo || "", group: r.group || "", drops: cleanDrops(r.drops) }))
      .filter((t) => Object.keys(t.drops).length > 0),
  );
});
