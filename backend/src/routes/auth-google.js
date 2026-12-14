import { Router } from "express";
import { optionalAuth } from "../core.js";
import { callback, google, privateResponse } from "../controllers/auth-google.js";

const router = Router();
router.get("/auth/google", privateResponse, optionalAuth, google);
router.get("/auth/google/callback", privateResponse, optionalAuth, callback);

export default router;
