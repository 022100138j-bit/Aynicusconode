import { prisma, HttpError, integer, slugify, mediaUrl, userView, roleId, storeImage, discardImages, publicationRelations, publicationView } from '../core.js';
import { option, text } from '../validators/legacy-input.js';
import { publicService } from './service-catalog.js';

const byTaxonomy = [{ sort_order: 'asc' }, { name: 'asc' }, { id: 'asc' }];
const catalogView = (row) => ({ ...row, image: mediaUrl(row.image) });

export async function listCategories() {
  const rows = await prisma.category.findMany({
    where: { active: true, kind: 'service' },
    orderBy: byTaxonomy, include: { subcategories: { where: { active: true }, orderBy: byTaxonomy } },
  });
  return rows.map(catalogView);
}

export async function listOccasions() {
  return prisma.occasion.findMany({ orderBy: { id: 'asc' } });
}

export async function summarize() {
  const [users, services, company_services, published_company_services, reports] = await Promise.all([
    prisma.user.count(),
    prisma.publication.count({ where: { kind: 'service' } }),
    prisma.service.count(),
    prisma.service.count({ where: publicService }),
    prisma.report.count({ where: { state: 'open', publication: { kind: 'service' } } }),
  ]);
  return { users, services, company_services, published_company_services, reports };
}

export async function listUsers() {
  const users = await prisma.user.findMany({ include: { role: true }, orderBy: { created_at: 'desc' } });
  return users.map((user) => userView(user));
}

export async function updateUser(id, actorId, body) {
  const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!target) throw new HttpError(404, 'Esta cuenta no existe.');
  if (target.role.code === 'ADMIN' || id === actorId) throw new HttpError(403, 'Las cuentas administrativas se gestionan desde consola.');
  const data = {};
  if (body?.state !== undefined) data.state = option(body.state, ['active', 'suspended'], 'Estado');
  if (body?.role !== undefined || body?.role_code !== undefined) {
    const input = body.role_code ?? body.role;
    const code = option({ usuario: 'CLIENT', organizador: 'PROVIDER' }[input] ?? input, ['CLIENT', 'PROVIDER'], 'Rol');
    if (code === 'PROVIDER' && target.role.code !== 'PROVIDER') {
      throw new HttpError(409, 'Aprueba la solicitud de proveedor desde el panel de solicitudes.');
    }
    if (code !== target.role.code) data.role_id = await roleId(code);
  }
  const saved = await prisma.$transaction(async (db) => {
    const result = await db.user.update({ where: { id, role_id: target.role_id }, data, include: { role: true } });
    if (data.state === 'suspended') await db.authSession.deleteMany({ where: { user_id: id } });
    return result;
  });
  return userView(saved);
}

export async function listArchivedPublications() {
  const rows = await prisma.publication.findMany({
    where: { kind: 'service' },
    include: { ...publicationRelations, interactions: { select: { kind: true } } },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  return rows.map((row) => ({ ...publicationView(row), user_name: row.user.public_name || row.user.name }));
}

const moderationRelations = {
  user: { select: { id: true, name: true, email: true } },
  publication: { select: { id: true, title: true, kind: true, state: true } },
};
export async function listReports() {
  const rows = await prisma.report.findMany({
    where: { publication: { kind: 'service' } },
    include: moderationRelations, orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  return rows.map((row) => ({ ...row, publication_title: row.publication.title, user_name: row.user.name }));
}

export async function updateReport(id, inputState) {
  const where = { id, publication: { kind: 'service' } };
  if (!await prisma.report.findFirst({ where, select: { id: true } })) {
    throw new HttpError(404, 'Este reporte no está disponible.');
  }
  const state = option(inputState, ['open', 'resolved'], 'Estado');
  return prisma.report.update({ where, data: { state } });
}

export async function listAdminCategories() {
  const rows = await prisma.category.findMany({ where: { kind: 'service' }, orderBy: byTaxonomy, include: { subcategories: { orderBy: byTaxonomy } } });
  return rows.map(catalogView);
}

function boolean(value) {
  if ([true, 'true', '1', 1].includes(value)) return true;
  if ([false, 'false', '0', 0].includes(value)) return false;
  throw new HttpError(422, 'Visibilidad no válida.');
}

export async function saveTaxonomy(child, id, body, imageFile) {
  const model = child ? prisma.subcategory : prisma.category;
  const matchesService = child ? { category: { kind: 'service' } } : { kind: 'service' };
  const old = id ? await model.findFirst({ where: { id, ...matchesService } }) : null;
  if (id && !old) throw new HttpError(404, 'La categoría no existe.');
  const data = {};
  if (body.name !== undefined || !old) {
    data.name = text(body.name, child ? 'Subcategoría' : 'Categoría', child ? 110 : 100, { required: true });
    data.slug = slugify(data.name);
    if (!data.slug) throw new HttpError(422, 'El nombre debe incluir alguna letra o cifra.');
  }
  if (body.sort_order !== undefined) data.sort_order = integer(body.sort_order, 'Orden', 0, 999);
  if (body.active !== undefined) data.active = boolean(body.active);
  if (child && (body.category_id !== undefined || !old)) {
    const category_id = integer(body.category_id, 'Categoría principal');
    if (old && old.category_id !== category_id) throw new HttpError(422, 'La categoría principal es permanente.');
    if (!await prisma.category.findFirst({ where: { id: category_id, kind: 'service' }, select: { id: true } })) throw new HttpError(422, 'La categoría principal no existe.');
    data.category_id = category_id;
  }
  if (!child && (body.kind !== undefined || !old)) {
    data.kind = option(body.kind ?? 'service', ['service'], 'Tipo de categoría');
  }
  if (!child && imageFile) data.image = await storeImage(imageFile);
  try {
    const saved = old ? await model.update({ where: { id }, data }) : await model.create({ data });
    return child ? saved : catalogView(saved);
  } catch (error) {
    await discardImages([data.image]);
    throw error;
  }
}

export async function deleteTaxonomy(child, id) {
  const model = child ? prisma.subcategory : prisma.category;
  const scope = child ? { category: { kind: 'service' } } : { kind: 'service' };
  try {
    await model.delete({ where: { id, ...scope }, select: { id: true } });
  } catch (error) {
    if (error.code === 'P2003') {
      throw new HttpError(409, child
        ? 'La subcategoría tiene publicaciones vinculadas. Puedes ocultarla.'
        : 'La categoría tiene subcategorías o registros vinculados. Puedes ocultarla.');
    }
    if (error.code === 'P2025') {
      throw new HttpError(404, child ? 'La subcategoría no existe.' : 'La categoría no existe.');
    }
    throw error;
  }
}
