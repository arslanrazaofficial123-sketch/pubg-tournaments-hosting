import { Router } from "express";
import {
  getMatchesList,
  createNewMatch,
  deleteMatch,
  updateExistingMatch,
  sendMatchCredentials,
  runCredentialsCron,
} from "../controllers/matchController.js";
import { requireStaff } from "../middleware/auth.js";

const router = Router();

router.get("/", getMatchesList);
router.get("/cron/run", runCredentialsCron);
router.post("/", requireStaff, createNewMatch);
router.post("/:id/send-credentials", requireStaff, sendMatchCredentials);
router.put("/:id", requireStaff, updateExistingMatch);
router.delete("/:id", requireStaff, deleteMatch);

export default router;
