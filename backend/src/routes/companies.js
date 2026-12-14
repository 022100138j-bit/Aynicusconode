import { Router } from "express";
import { z } from "zod";
import {
  auth, bigint, discardImages, HttpError, integer, mediaUrl, ok, optionalAuth, prisma, requireRole, storeImage, upload
} from "../core.js";
import { companyPatch, companyState, makeSlug, newCompany, newService, serviceState } from "./company-input.js";

import {
  companyServiceContact, publicCategory, publicCompany, publicCompanyService, publicCompanyServiceFilter,
  publicService, savedServiceIds, serviceCoverImage, serviceImageOrder, servicePreview, validPublicSlug,
} from "./service-catalog.js";

const router = Router();
const provider = requireRole("organizador");
const moderatorOrProvider = requireRole("administrador", "organizador");
const companyFiles = upload.fields([
  { name: "logo", maxCount: 1 },
  { name: "cover", maxCount: 1 },
  { name: "images", maxCount: 10 }
]);
const serviceFiles = upload.fields([{ name: "images", maxCount: 10 }]);
const servicePatch = newService.partial();
const companyModeration = z.object({ state: companyState }).strict();
const serviceModeration = z.object({ state: serviceState }).strict();


const imageOrder = serviceImageOrder;
const serviceDetails = { category: true, images: imageOrder };
const companyDetails = {
  owner: { select: { id: true, name: true, public_name: true } },
  images: imageOrder
};
const serviceInclude = { ...serviceDetails, company: { include: companyDetails } };

function companyInclude(publicView) {
  return {
    ...companyDetails,
    services: {
      where: publicView ? publicCompanyServiceFilter : undefined,
      orderBy: { id: "desc" },
      include: publicView ? { ...serviceDetails, images: serviceCoverImage } : serviceDetails
    }
  };
}

function accessView(req) {
  if (req.query.view === "public") return "public";
  if (req.user?.role === "administrador") return "admin";
  if (req.user?.role === "organizador") return "owner";
  return "public";
}

function companyScope(req, view) {
  if (view === "admin") return {};
  if (view === "owner") return { owner_id: req.user.id };
  return publicCompany;
}

function serviceScope(req, view) {
  if (view === "admin") return {};
  if (view === "owner") return { company: { owner_id: req.user.id } };
  return publicService;
}

function textFilter(value) {
  return typeof value === "string" ? value.trim().slice(0, 150) : "";
}

function missing(message) {
  return new HttpError(404, message);
}

function withSlug(data, nameField) {
  const slug = data.slug || makeSlug(data[nameField]);
  if (!slug) throw new HttpError(400, "Introduce un nombre o una dirección con letras o números.");
  return { ...data, slug };
}

function providerState(data, forbidden) {
  if (data.state === forbidden) throw new HttpError(403, "Ese estado se reserva para la moderación.");
}

function transaction(callback) {
  return prisma.$transaction(callback, { isolationLevel: "Serializable" });
}

async function ownedCompany(db, id, ownerId) {
  const company = await db.company.findFirst({
    where: { id, owner_id: ownerId, owner: publicCompany.owner },
    include: { images: imageOrder }
  });
  if (!company) throw new HttpError(403, "No tienes permiso para gestionar esta empresa.");
  if (company.state === "SUSPENDED") throw new HttpError(403, "La empresa está suspendida.");
  return company;
}

async function ownedService(db, id, ownerId) {
  const service = await db.service.findFirst({
    where: { id, company: { owner_id: ownerId, owner: publicCompany.owner } },
    include: { images: imageOrder, company: { select: { state: true } } }
  });
  if (!service) throw new HttpError(403, "No tienes permiso para gestionar este servicio.");
  if (service.company.state === "SUSPENDED") throw new HttpError(403, "La empresa está suspendida.");
  return service;
}

async function activeCategory(db, id) {
  const category = await db.category.findFirst({ where: { id, ...publicCategory }, select: { id: true } });
  if (!category) throw new HttpError(422, "Selecciona una categoría activa de servicios.");
}

function galleryData(current, keepIds, paths) {
  const keep = keepIds === undefined ? null : new Set(keepIds);
  const retained = keep ? current.filter(({ id }) => keep.has(id)) : current;
  if (keep && keep.size !== retained.length) {
    throw new HttpError(400, "La galería contiene una imagen que no pertenece al registro.");
  }
  if (retained.length + paths.length > 10) {
    throw new HttpError(400, "Cada galería admite hasta diez imágenes.");
  }
  const deleted = keep ? current.filter(({ id }) => !keep.has(id)).map(({ id }) => id) : [];
  const lastOrder = retained.reduce((last, image) => Math.max(last, image.sort_order), 0);
  if (!deleted.length && !paths.length) return {};
  return {
    images: {
      deleteMany: deleted.length ? { id: { in: deleted } } : undefined,
      create: paths.length ? paths.map((url, index) => ({ url, sort_order: lastOrder + index + 1 })) : undefined
    }
  };
}

async function withSavedImages(req, callback) {
  const stored = [];
  const files = { logo: [], cover: [], images: [] };
  try {
    for (const [field, uploads] of Object.entries(req.files ?? {})) {
      for (const file of uploads) {
        const path = await storeImage(file);
        stored.push(path);
        files[field].push(path);
      }
    }
    return await callback(files);
  } catch (error) {
    if (stored.length) await discardImages(stored);
    throw error;
  }
}

function companyValues(data, files) {
  return { ...data, logo: files.logo[0] ?? data.logo, cover: files.cover[0] ?? data.cover };
}

router.get("/companies", optionalAuth, async (req, res) => {
  const view = accessView(req);
  const q = textFilter(req.query.q);
  const district = textFilter(req.query.district);
  const hasServices = view === "public" && req.query.has_services === "1";
  const matches = [{ name: { contains: q } }, { description: { contains: q } }];
  if (q && hasServices) {
    matches.push({ services: { some: {
      ...publicCompanyServiceFilter,
      OR: [
        { title: { contains: q } },
        { description: { contains: q } },
        { category: { name: { contains: q } } }
      ]
    } } });
  }
  const companies = await prisma.company.findMany({
    where: {
      ...companyScope(req, view),
      district: district || undefined,
      services: hasServices ? { some: publicCompanyServiceFilter } : undefined,
      OR: q ? matches : undefined
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: companyInclude(view === "public")
  });
  return ok(res, companies);
});

router.get("/companies/:id", optionalAuth, async (req, res) => {
  const view = accessView(req);
  const company = await prisma.company.findFirst({
    where: { id: bigint(req.params.id), ...companyScope(req, view) },
    include: companyInclude(view === "public")
  });
  if (!company) throw missing("Empresa no encontrada.");
  return ok(res, company);
});

router.get("/microsites/:slug", optionalAuth, async (req, res) => {
  const { slug } = req.params;
  if (!validPublicSlug(slug)) throw missing("Micrositio no encontrado.");
  const company = await prisma.company.findFirst({
    where: { slug, ...publicCompany },
    include: companyInclude(true)
  });
  if (!company) throw missing("Micrositio no encontrado.");
  const saved = await savedServiceIds(req.user, company.services.map((service) => service.id));
  return ok(res, {
    ...company,
    services: company.services.map((service) => ({
      ...service,
      image: mediaUrl(service.images[0]?.url || company.cover || company.logo),
      saved: saved.has(service.id),
    })),
  });
});
router.get("/microsites/:companySlug/services/:serviceSlug", optionalAuth, publicCompanyService);
router.get("/microsites/:companySlug/services/:serviceSlug/outbound/whatsapp", companyServiceContact);

router.post("/companies", auth, provider, companyFiles, async (req, res) => {
  const { keep_image_ids: keepIds, ...input } = newCompany.parse(req.body ?? {});
  providerState(input, "SUSPENDED");
  const data = withSlug(input, "name");
  galleryData([], keepIds, req.files?.images ?? []);
  const company = await withSavedImages(req, (files) => transaction(async (tx) => {
    const owner = await tx.user.findFirst({
      where: { id: req.user.id, ...publicCompany.owner }, select: { id: true }
    });
    if (!owner) throw new HttpError(403, "Necesitas permiso de proveedor para crear una empresa.");
    return tx.company.create({
      data: { ...companyValues(data, files), owner_id: owner.id, ...galleryData([], keepIds, files.images) },
      include: companyInclude(false)
    });
  }));
  return ok(res, company, 201);
});

router.put("/companies/:id", auth, moderatorOrProvider, companyFiles, async (req, res) => {
  const id = bigint(req.params.id);
  if (req.user.role === "administrador") {
    const data = companyModeration.parse(req.body ?? {});
    if (Object.keys(req.files ?? {}).length) {
      throw new HttpError(403, "La moderación solo puede modificar el estado.");
    }
    const company = await prisma.company.update({ where: { id }, data, include: companyInclude(false) });
    return ok(res, company);
  }
  const { keep_image_ids: keepIds, ...data } = companyPatch.parse(req.body ?? {});
  providerState(data, "SUSPENDED");
  const current = await ownedCompany(prisma, id, req.user.id);
  galleryData(current.images, keepIds, req.files?.images ?? []);
  const company = await withSavedImages(req, (files) => transaction(async (tx) => {
    const latest = await ownedCompany(tx, id, req.user.id);
    return tx.company.update({
      where: { id },
      data: { ...companyValues(data, files), ...galleryData(latest.images, keepIds, files.images) },
      include: companyInclude(false)
    });
  }));
  return ok(res, company);
});

router.delete("/companies/:id", auth, provider, async (req, res) => {
  const id = bigint(req.params.id);
  await transaction(async (tx) => {
    await ownedCompany(tx, id, req.user.id);
    if (await tx.service.count({ where: { company_id: id } })) {
      throw new HttpError(409, "Elimina primero los servicios de esta empresa.");
    }
    await tx.company.delete({ where: { id } });
  });
  return res.status(204).end();
});

router.get("/services", optionalAuth, async (req, res) => {
  const view = accessView(req);
  const q = textFilter(req.query.q);
  const company = req.query.company_id ? { company_id: bigint(req.query.company_id) } : {};
  const category = req.query.category_id ? { category_id: integer(req.query.category_id, "Categoría") } : {};
  const services = await prisma.service.findMany({
    where: {
      ...serviceScope(req, view),
      ...company,
      ...category,
      OR: q ? [{ title: { contains: q } }, { description: { contains: q } }] : undefined
    },
    orderBy: { id: "desc" },
    include: view === "public" ? servicePreview : serviceInclude
  });
  return ok(res, services);
});

router.get("/services/:id/public", optionalAuth, publicCompanyService);
router.get("/services/:id/public/outbound/whatsapp", companyServiceContact);

router.get("/services/:id", optionalAuth, async (req, res) => {
  const view = accessView(req);
  const service = await prisma.service.findFirst({
    where: { id: bigint(req.params.id), ...serviceScope(req, view) },
    include: view === "public" ? servicePreview : serviceInclude
  });
  if (!service) throw missing("Servicio no encontrado.");
  return ok(res, service);
});

router.post("/services", auth, provider, serviceFiles, async (req, res) => {
  const { keep_image_ids: keepIds, ...input } = newService.parse(req.body ?? {});
  providerState(input, "HIDDEN");
  const data = withSlug(input, "title");
  await ownedCompany(prisma, data.company_id, req.user.id);
  await activeCategory(prisma, data.category_id);
  galleryData([], keepIds, req.files?.images ?? []);
  const service = await withSavedImages(req, (files) => transaction(async (tx) => {
    await ownedCompany(tx, data.company_id, req.user.id);
    await activeCategory(tx, data.category_id);
    return tx.service.create({
      data: { ...data, ...galleryData([], keepIds, files.images) },
      include: serviceInclude
    });
  }));
  return ok(res, service, 201);
});

function checkServiceChange(current, data) {
  providerState(data, "HIDDEN");
  if (current.state === "HIDDEN" && data.state !== undefined) {
    throw new HttpError(403, "La moderación debe reactivar este servicio.");
  }
}

router.put("/services/:id", auth, moderatorOrProvider, serviceFiles, async (req, res) => {
  const id = bigint(req.params.id);
  if (req.user.role === "administrador") {
    const data = serviceModeration.parse(req.body ?? {});
    if (Object.keys(req.files ?? {}).length) {
      throw new HttpError(403, "La moderación solo puede modificar el estado.");
    }
    const service = await prisma.service.update({ where: { id }, data, include: serviceInclude });
    return ok(res, service);
  }
  const { keep_image_ids: keepIds, ...data } = servicePatch.parse(req.body ?? {});
  const current = await ownedService(prisma, id, req.user.id);
  checkServiceChange(current, data);
  galleryData(current.images, keepIds, req.files?.images ?? []);
  if (data.company_id !== undefined) await ownedCompany(prisma, data.company_id, req.user.id);
  if (data.category_id !== undefined) await activeCategory(prisma, data.category_id);
  const service = await withSavedImages(req, (files) => transaction(async (tx) => {
    const latest = await ownedService(tx, id, req.user.id);
    checkServiceChange(latest, data);
    if (data.company_id !== undefined) await ownedCompany(tx, data.company_id, req.user.id);
    if (data.category_id !== undefined) await activeCategory(tx, data.category_id);
    return tx.service.update({
      where: { id },
      data: { ...data, ...galleryData(latest.images, keepIds, files.images) },
      include: serviceInclude
    });
  }));
  return ok(res, service);
});

router.delete("/services/:id", auth, provider, async (req, res) => {
  const id = bigint(req.params.id);
  await transaction(async (tx) => {
    await ownedService(tx, id, req.user.id);
    await tx.service.delete({ where: { id } });
  });
  return res.status(204).end();
});

export default router;