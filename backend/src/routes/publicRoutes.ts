import { Router } from "express";
import { publicLive, publicTeam, publicPlayer, publicSponsors, sponsorClick, publicOrder } from "../controllers/extrasController.js";

const router = Router();
router.get("/live/:tournamentId", publicLive);
router.get("/teams/:regId", publicTeam);
router.get("/players/:uid", publicPlayer);
router.get("/sponsors", publicSponsors);
router.post("/sponsors/:id/click", sponsorClick);
router.get("/order/:id", publicOrder);
export default router;
