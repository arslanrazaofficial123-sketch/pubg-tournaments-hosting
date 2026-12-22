import { Router } from "express";
import { requireAuth, requireAdmin, requireStaff } from "../middleware/auth.js";
import {
  myReferral, myExtras, createDispute, myDisputes,
  adminGetExtras, adminSaveExtras, adminSavePayouts, adminPayoutToWallet,
  adminListSponsors, adminSaveSponsor, adminDeleteSponsor,
  adminListDisputes, adminUpdateDispute, adminReferralSettings,
  adminWhatsAppStatus, adminWhatsAppTest, adminWhatsAppMessage,
} from "../controllers/extrasController.js";
import { downloadBackup } from "../controllers/backupController.js";

/** mounted at /api */
const router = Router();

// signed-in players
router.get("/referrals/me", requireAuth, myReferral);
router.get("/extras/:tournamentId/mine", requireAuth, myExtras);
router.post("/disputes", requireAuth, createDispute);
router.get("/disputes/mine", requireAuth, myDisputes);

// admin (partners may answer complaints)
router.get("/admin/extras/:tournamentId", requireAdmin, adminGetExtras);
router.put("/admin/extras/:tournamentId", requireAdmin, adminSaveExtras);
router.put("/admin/extras/:tournamentId/payouts", requireAdmin, adminSavePayouts);
router.post("/admin/extras/:tournamentId/payouts/:payoutId/wallet", requireAdmin, adminPayoutToWallet);
router.get("/admin/sponsors", requireAdmin, adminListSponsors);
router.post("/admin/sponsors", requireAdmin, adminSaveSponsor);
router.put("/admin/sponsors/:id", requireAdmin, adminSaveSponsor);
router.delete("/admin/sponsors/:id", requireAdmin, adminDeleteSponsor);
router.get("/admin/disputes", requireStaff, adminListDisputes);
router.patch("/admin/disputes/:id", requireStaff, adminUpdateDispute);
router.get("/admin/referral-settings", requireAdmin, adminReferralSettings);
router.put("/admin/referral-settings", requireAdmin, adminReferralSettings);
router.get("/admin/whatsapp/status", requireAdmin, adminWhatsAppStatus);
router.post("/admin/whatsapp/test", requireAdmin, adminWhatsAppTest);
router.get("/admin/whatsapp/message/:id", requireAdmin, adminWhatsAppMessage);
router.get("/admin/backup", requireAdmin, downloadBackup);

export default router;
