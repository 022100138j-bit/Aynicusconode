import { bigint, discardImages, HttpError, integer, mediaUrl, prisma, storeImage } from "../core.js";
import { makeSlug } from "../validators/company-input.js";
import {
  publicCategory, publicCompany, publicCompanyServiceFilter, publicService,
  savedServiceIds, serviceCoverImage, serviceImageOrder, servicePreview, validPublicSlug,
} from "./service-catalog.js";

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

function accessView(requestedView, user) {
  if (requestedView === "public") return "public";
  if (user?.role === "administrador") return "admin";
  if (user?.role === "organizador") return "owner";
  return "public";
}

function companyScope(user, view) {
  if (view === "admin") return {};
  if (view === "owner") return { owner_id: user.id };
  return publicCompany;
}

function serviceScope(user, view) {
  if (view === "admin") return {};
  if (view === "owner") return { company: { owner_id: user.id } };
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

async function withSavedImages(uploadsByField, callback) {
  const stored = [];
  const files = { logo: [], cover: [], images: [] };
  try {
    for (const [field, uploads] of Object.entries(uploadsByField ?? {})) {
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

export async function listCompanies(query, user) {
  const view = accessView(query.view, user);
  const q = textFilter(query.q);
  const district = textFilter(query.district);
  const hasServices = view === "public" && query.has_services === "1";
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
      ...companyScope(user, view),
      district: district || undefined,
      services: hasServices ? { some: publicCompanyServiceFilter } : undefined,
      OR: q ? matches : undefined
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    include: companyInclude(view === "public")
  });
  return companies;
}

export async function getCompany(id, requestedView, user) {
  const view = accessView(requestedView, user);
  const company = await prisma.company.findFirst({
    where: { id, ...companyScope(user, view) },
    include: companyInclude(view === "public")
  });
  if (!company) throw missing("Empresa no encontrada.");
  return company;
}

export async function getMicrosite(slug, user) {
  if (!validPublicSlug(slug)) throw missing("Micrositio no encontrado.");
  const company = await prisma.company.findFirst({
    where: { slug, ...publicCompany },
    include: companyInclude(true)
  });
  if (!company) throw missing("Micrositio no encontrado.");
  const saved = await savedServiceIds(user, company.services.map((service) => service.id));
  return {
    ...company,
    services: company.services.map((service) => ({
      ...service,
      image: mediaUrl(service.images[0]?.url || company.cover || company.logo),
      saved: saved.has(service.id),
    })),
  };
}

export async function createCompany(ownerId, input, uploads) {
  const { keep_image_ids: keepIds, ...fields } = input;
  providerState(fields, "SUSPENDED");
  const data = withSlug(fields, "name");
  galleryData([], keepIds, uploads?.images ?? []);
  const company = await withSavedImages(uploads, (files) => transaction(async (tx) => {
    const owner = await tx.user.findFirst({
      where: { id: ownerId, ...publicCompany.owner }, select: { id: true }
    });
    if (!owner) throw new HttpError(403, "Necesitas permiso de proveedor para crear una empresa.");
    return tx.company.create({
      data: { ...companyValues(data, files), owner_id: owner.id, ...galleryData([], keepIds, files.images) },
      include: companyInclude(false)
    });
  }));
  return company;
}

export async function moderateCompany(id, data) {
  return prisma.company.update({ where: { id }, data, include: companyInclude(false) });
}

export async function updateCompany(id, ownerId, input, uploads) {
  const { keep_image_ids: keepIds, ...data } = input;
  providerState(data, "SUSPENDED");
  const current = await ownedCompany(prisma, id, ownerId);
  galleryData(current.images, keepIds, uploads?.images ?? []);
  const company = await withSavedImages(uploads, (files) => transaction(async (tx) => {
    const latest = await ownedCompany(tx, id, ownerId);
    return tx.company.update({
      where: { id },
      data: { ...companyValues(data, files), ...galleryData(latest.images, keepIds, files.images) },
      include: companyInclude(false)
    });
  }));
  return company;
}

export async function deleteCompany(id, ownerId) {
  await transaction(async (tx) => {
    await ownedCompany(tx, id, ownerId);
    if (await tx.service.count({ where: { company_id: id } })) {
      throw new HttpError(409, "Elimina primero los servicios de esta empresa.");
    }
    await tx.company.delete({ where: { id } });
  });
}

export async function listServices(query, user) {
  const view = accessView(query.view, user);
  const q = textFilter(query.q);
  const company = query.company_id ? { company_id: bigint(query.company_id) } : {};
  const category = query.category_id ? { category_id: integer(query.category_id, "Categoría") } : {};
  const services = await prisma.service.findMany({
    where: {
      ...serviceScope(user, view),
      ...company,
      ...category,
      OR: q ? [{ title: { contains: q } }, { description: { contains: q } }] : undefined
    },
    orderBy: { id: "desc" },
    include: view === "public" ? servicePreview : serviceInclude
  });
  return services;
}

export async function getService(id, requestedView, user) {
  const view = accessView(requestedView, user);
  const service = await prisma.service.findFirst({
    where: { id, ...serviceScope(user, view) },
    include: view === "public" ? servicePreview : serviceInclude
  });
  if (!service) throw missing("Servicio no encontrado.");
  return service;
}

export async function createService(ownerId, input, uploads) {
  const { keep_image_ids: keepIds, ...fields } = input;
  providerState(fields, "HIDDEN");
  const data = withSlug(fields, "title");
  await ownedCompany(prisma, data.company_id, ownerId);
  await activeCategory(prisma, data.category_id);
  galleryData([], keepIds, uploads?.images ?? []);
  const service = await withSavedImages(uploads, (files) => transaction(async (tx) => {
    await ownedCompany(tx, data.company_id, ownerId);
    await activeCategory(tx, data.category_id);
    return tx.service.create({
      data: { ...data, ...galleryData([], keepIds, files.images) },
      include: serviceInclude
    });
  }));
  return service;
}

function checkServiceChange(current, data) {
  providerState(data, "HIDDEN");
  if (current.state === "HIDDEN" && data.state !== undefined) {
    throw new HttpError(403, "La moderación debe reactivar este servicio.");
  }
}

export async function moderateService(id, data) {
  return prisma.service.update({ where: { id }, data, include: serviceInclude });
}

export async function updateService(id, ownerId, input, uploads) {
  const { keep_image_ids: keepIds, ...data } = input;
  const current = await ownedService(prisma, id, ownerId);
  checkServiceChange(current, data);
  galleryData(current.images, keepIds, uploads?.images ?? []);
  if (data.company_id !== undefined) await ownedCompany(prisma, data.company_id, ownerId);
  if (data.category_id !== undefined) await activeCategory(prisma, data.category_id);
  const service = await withSavedImages(uploads, (files) => transaction(async (tx) => {
    const latest = await ownedService(tx, id, ownerId);
    checkServiceChange(latest, data);
    if (data.company_id !== undefined) await ownedCompany(tx, data.company_id, ownerId);
    if (data.category_id !== undefined) await activeCategory(tx, data.category_id);
    return tx.service.update({
      where: { id },
      data: { ...data, ...galleryData(latest.images, keepIds, files.images) },
      include: serviceInclude
    });
  }));
  return service;
}

export async function deleteService(id, ownerId) {
  await transaction(async (tx) => {
    await ownedService(tx, id, ownerId);
    await tx.service.delete({ where: { id } });
  });
}
