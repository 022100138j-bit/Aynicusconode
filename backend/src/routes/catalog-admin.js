import { Router } from 'express';
import { prisma, auth, requireRole, ok, HttpError, bigint, integer, slugify, mediaUrl, userView, roleId, upload, storeImage, discardImages, publicationRelations, publicationView } from '../core.js';
import { option, text } from './legacy-input.js';
import { publicService } from './service-catalog.js';

const routes = Router();
const byTaxonomy = [{ sort_order: 'asc' }, { name: 'asc' }, { id: 'asc' }];
const catalogView = (row) => ({ ...row, image: mediaUrl(row.image) });

routes.get(['/categories', '/categorias'], async (req, res) => {
  if (req.query.kind && req.query.kind !== 'service') throw new HttpError(404, 'Categoría no disponible.');
  const rows = await prisma.category.findMany({
    where: { active: true, kind: 'service' },
    orderBy: byTaxonomy, include: { subcategories: { where: { active: true }, orderBy: byTaxonomy } },
  });
  ok(res, rows.map(catalogView));
});

routes.get(['/occasions', '/ocasiones'], async (req, res) => {
  ok(res, await prisma.occasion.findMany({ orderBy: { id: 'asc' } }));
});

routes.use('/admin', auth, requireRole('administrador'));

routes.get('/admin/summary', async (req, res) => {
  const [users, services, company_services, published_company_services, reports] = await Promise.all([
    prisma.user.count(),
    prisma.publication.count({ where: { kind: 'service' } }),
    prisma.service.count(),
    prisma.service.count({ where: publicService }),
    prisma.report.count({ where: { state: 'open', publication: { kind: 'service' } } }),
  ]);
  ok(res, { users, services, company_services, published_company_services, reports });
});

routes.get('/admin/users', async (req, res) => {
  const users = await prisma.user.findMany({ include: { role: true }, orderBy: { created_at: 'desc' } });
  ok(res, users.map((user) => userView(user)));
});

routes.patch('/admin/users/:id', async (req, res) => {
  const id = bigint(req.params.id);
  const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!target) throw new HttpError(404, 'Esta cuenta no existe.');
  if (target.role.code === 'ADMIN' || id === req.user.id) throw new HttpError(403, 'Las cuentas administrativas se gestionan desde consola.');
  const data = {};
  if (req.body?.state !== undefined) data.state = option(req.body.state, ['active', 'suspended'], 'Estado');
  if (req.body?.role !== undefined || req.body?.role_code !== undefined) {
    const input = req.body.role_code ?? req.body.role;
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
  ok(res, userView(saved));
});

routes.get('/admin/publications', async (req, res) => {
  const rows = await prisma.publication.findMany({
    where: { kind: 'service' },
    include: { ...publicationRelations, interactions: { select: { kind: true } } },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  ok(res, rows.map((row) => ({ ...publicationView(row), user_name: row.user.public_name || row.user.name })));
});

const moderationRelations = {
  user: { select: { id: true, name: true, email: true } },
  publication: { select: { id: true, title: true, kind: true, state: true } },
};
routes.get('/admin/reports', async (req, res) => {
  const rows = await prisma.report.findMany({
    where: { publication: { kind: 'service' } },
    include: moderationRelations, orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  ok(res, rows.map((row) => ({ ...row, publication_title: row.publication.title, user_name: row.user.name })));
});

routes.patch('/admin/reports/:id', async (req, res) => {
  const id = bigint(req.params.id);
  const where = { id, publication: { kind: 'service' } };
  if (!await prisma.report.findFirst({ where, select: { id: true } })) {
    throw new HttpError(404, 'Este reporte no está disponible.');
  }
  const state = option(req.body?.state, ['open', 'resolved'], 'Estado');
  ok(res, await prisma.report.update({ where, data: { state } }));
});

routes.get('/admin/categories', async (req, res) => {
  const rows = await prisma.category.findMany({ where: { kind: 'service' }, orderBy: byTaxonomy, include: { subcategories: { orderBy: byTaxonomy } } });
  ok(res, rows.map(catalogView));
});

function boolean(value) {
  if ([true, 'true', '1', 1].includes(value)) return true;
  if ([false, 'false', '0', 0].includes(value)) return false;
  throw new HttpError(422, 'Visibilidad no válida.');
}

async function saveTaxonomy(req, res, child) {
  const model = child ? prisma.subcategory : prisma.category;
  const id = req.params.id ? integer(req.params.id) : undefined;
  const matchesService = child ? { category: { kind: 'service' } } : { kind: 'service' };
  const old = id ? await model.findFirst({ where: { id, ...matchesService } }) : null;
  if (id && !old) throw new HttpError(404, 'La categoría no existe.');
  const body = req.body || {};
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
  if (!child && req.file) data.image = await storeImage(req.file);
  try {
    const saved = old ? await model.update({ where: { id }, data }) : await model.create({ data });
    ok(res, child ? saved : catalogView(saved), old ? 200 : 201);
  } catch (error) {
    await discardImages([data.image]);
    throw error;
  }
}

routes.post('/admin/categories', upload.single('image'), (req, res) => saveTaxonomy(req, res, false));
routes.patch('/admin/categories/:id', upload.single('image'), (req, res) => saveTaxonomy(req, res, false));
routes.post('/admin/subcategories', (req, res) => saveTaxonomy(req, res, true));
routes.patch('/admin/subcategories/:id', (req, res) => saveTaxonomy(req, res, true));

async function deleteTaxonomy(req, res, child) {
  const id = integer(req.params.id);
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
  res.status(204).end();
}

routes.delete('/admin/categories/:id', (req, res) => deleteTaxonomy(req, res, false));
routes.delete('/admin/subcategories/:id', (req, res) => deleteTaxonomy(req, res, true));

export default routes;
