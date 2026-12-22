import { Router } from "express";
import { requireAdmin } from "../middleware/auth.js";
import { addAlertRecipient, sendAlertTest, getDatabaseStats, listAlertRecipients, removeAlertRecipient, updateAlertRecipient } from "../controllers/adminController.js";

import { listAuditLog, securityStatus, signOutEverywhere, twoFactorDisable, twoFactorEnable, twoFactorSetup } from "../controllers/securityController.js";

const router = Router();

router.get("/security/status", requireAdmin, securityStatus);
router.post("/security/2fa/setup", requireAdmin, twoFactorSetup);
router.post("/security/2fa/enable", requireAdmin, twoFactorEnable);
router.post("/security/2fa/disable", requireAdmin, twoFactorDisable);
router.post("/security/sign-out-everywhere", requireAdmin, signOutEverywhere);
router.get("/audit-log", requireAdmin, listAuditLog);

router.get("/db-stats", requireAdmin, getDatabaseStats);

router.get("/alert-recipients", requireAdmin, listAlertRecipients);
router.post("/alert-recipients/test", requireAdmin, sendAlertTest);
router.post("/alert-recipients", requireAdmin, addAlertRecipient);
router.patch("/alert-recipients/:id", requireAdmin, updateAlertRecipient);
router.delete("/alert-recipients/:id", requireAdmin, removeAlertRecipient);

export default router;