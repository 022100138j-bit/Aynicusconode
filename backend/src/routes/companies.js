import { Router } from "express";
import { auth, optionalAuth, requireRole, upload } from "../core.js";
import * as controller from "../controllers/company-management.js";
import { publicServiceDetail, serviceWhatsAppLink } from "../controllers/public-catalog.js";

const router = Router();
const provider = requireRole("organizador");
const moderatorOrProvider = requireRole("administrador", "organizador");
const companyFiles = upload.fields([
  { name: "logo", maxCount: 1 },
  { name: "cover", maxCount: 1 },
  { name: "images", maxCount: 10 }
]);
const serviceFiles = upload.fields([{ name: "images", maxCount: 10 }]);

router.get("/companies", optionalAuth, controller.companies);
router.get("/companies/:id", optionalAuth, controller.company);
router.post("/companies", auth, provider, companyFiles, controller.createCompany);
router.put("/companies/:id", auth, moderatorOrProvider, companyFiles, controller.updateCompany);
router.delete("/companies/:id", auth, provider, controller.deleteCompany);

router.get("/microsites/:slug", optionalAuth, controller.microsite);
router.get("/microsites/:companySlug/services/:serviceSlug", optionalAuth, publicServiceDetail);
router.get("/microsites/:companySlug/services/:serviceSlug/outbound/whatsapp", serviceWhatsAppLink);

router.get("/services", optionalAuth, controller.services);
router.get("/services/:id/public", optionalAuth, publicServiceDetail);
router.get("/services/:id/public/outbound/whatsapp", serviceWhatsAppLink);
router.get("/services/:id", optionalAuth, controller.service);
router.post("/services", auth, provider, serviceFiles, controller.createService);
router.put("/services/:id", auth, moderatorOrProvider, serviceFiles, controller.updateService);
router.delete("/services/:id", auth, provider, controller.deleteService);

export default router;
