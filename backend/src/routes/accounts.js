import { Router } from "express";
import { auth, optionalAuth, upload } from "../core.js";
import * as controller from "../controllers/accounts.js";
import { loginLimit, noCache, passwordLimit, recoveryLimit, registerLimit } from "../middlewares/account-limits.js";
import googleRoutes from "./auth-google.js";

const router = Router();
const profileRoutes = ["/me", "/usuarios/perfil"];

router.use(["/auth", "/me", "/usuarios/perfil", "/usuarios/avatar", "/usuarios/organizador", "/favoritos"], noCache);
router.use(googleRoutes);
router.get(["/auth/capabilities", "/auth/capacidades"], controller.capabilities);
router.get("/auth/me", optionalAuth, controller.session);
router.post("/auth/login", loginLimit, controller.login);
router.post(["/auth/register", "/auth/registro"], registerLimit, controller.register);
router.post("/auth/logout", controller.logout);
router.post(["/auth/forgot-password", "/auth/recuperar"], recoveryLimit, controller.forgotPassword);
router.post(["/auth/reset-password", "/auth/restablecer"], passwordLimit, controller.resetPassword);
router.get(profileRoutes, auth, controller.profile);
router.patch(profileRoutes, auth, upload.single("avatar"), controller.updateProfile);
router.post("/usuarios/avatar", auth, upload.single("imagen"), controller.updateAvatar);
router.post("/me/password", auth, passwordLimit, controller.changePassword);
router.get(["/me/favorites", "/favoritos"], auth, controller.legacyFavorites);
router.delete(["/me/favorites/:id", "/favoritos/:id"], auth, controller.removeLegacyFavorite);
router.get("/me/service-favorites", auth, controller.serviceFavorites);
router.put("/me/service-favorites/:id", auth, controller.saveFavorite);
router.delete("/me/service-favorites/:id", auth, controller.removeFavorite);

export default router;
