import { Router } from "express";
import { requireAdmin } from "../middleware/auth.js";
import { addAlertRecipient, sendAlertTest, getDatabaseStats, listAlertRecipients, removeAlertRecipient, updateAlertRecipient } from "../controllers/adminController.js";

const router = Router();

router.get("/db-stats", requireAdmin, getDatabaseStats);

router.get("/alert-recipients", requireAdmin, listAlertRecipients);
router.post("/alert-recipients/test", requireAdmin, sendAlertTest);
router.post("/alert-recipients", requireAdmin, addAlertRecipient);
router.patch("/alert-recipients/:id", requireAdmin, updateAlertRecipient);
router.delete("/alert-recipients/:id", requireAdmin, removeAlertRecipient);

export default router;