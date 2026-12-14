import { HttpError, bigint, integer, mediaUrl, ok, prisma } from '../core.js';
import { text } from './legacy-input.js';

export const publicCompany = { state: 'PUBLISHED', owner: { state: 'active', role: { code: 'PROVIDER' } } };
export const publicCategory = { active: true, kind: 'service' };
export const publicCompanyServiceFilter = { state: 'PUBLISHED', category: publicCategory };
export const publicService = { ...publicCompanyServiceFilter, company: publicCompany };

export const serviceImageOrder = { orderBy: [{ sort_order: 'asc' }, { id: 'asc' }] };
export const serviceCoverImage = { ...serviceImageOrder, take: 1 };

const serviceDetails = {
  images: serviceImageOrder,
  category: { select: { name: true, slug: true } },
  company: {
    select: {
      id: true, owner_id: true, name: true, slug: true, description: true,
      logo: true, cover: true, whatsapp: true, address: true, district: true,
    },
  },
};
export const servicePreview = { ...serviceDetails, images: serviceCoverImage };
const newest = [{ created_at: 'desc' }, { id: 'desc' }];

export function companyServiceView(service, { withGallery = false, saved = false } = {}) {
  const { company, category } = service;
  return {
    id: service.id, slug: service.slug, origin: 'company', kind: 'service', title: service.title, description: service.description,
    category_id: service.category_id, category_name: category.name, category_slug: category.slug,
    created_at: service.created_at, updated_at: service.updated_at,
    price_from: service.price, access_type: 'tbc', state: 'published',
    district: company.district, address: company.address, whatsapp: company.whatsapp,
    image: mediaUrl(service.images[0]?.url || company.cover || company.logo),
    ...(withGallery && { images: service.images.map((item) => ({ ...item, url: mediaUrl(item.url) })) }),
    saved, user_id: company.owner_id, organizer_name: company.name, organizer_avatar: mediaUrl(company.logo),
    company_id: company.id, company_name: company.name, company_slug: company.slug, company_description: company.description,
    company_logo: mediaUrl(company.logo), company_cover: mediaUrl(company.cover),
  };
}

export async function listPublicServices(req, res, size, requestedPage) {
  const q = text(req.query.q, 'Búsqueda', 120);
  const category = req.query.category_id || req.query.cat;
  const district = text(req.query.district, 'Distrito de la empresa', 120);
  const where = {
    ...publicService,
    ...(category && { category_id: integer(category, 'Categoría') }),
    ...(district && { company: { ...publicCompany, district } }),
    ...(q && { OR: [
      { title: { contains: q } }, { description: { contains: q } },
      { company: { name: { contains: q } } }, { category: { name: { contains: q } } },
    ] }),
  };
  const results = await prisma.$transaction(async (db) => {
    const [total, districts] = await Promise.all([
      db.service.count({ where }),
      db.company.groupBy({
        by: ['district'],
        where: { ...publicCompany, district: { not: '' }, services: { some: publicCompanyServiceFilter } },
        orderBy: { district: 'asc' },
      }),
    ]);
    const pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(pages, requestedPage);
    const rows = await db.service.findMany({
      where, include: servicePreview, orderBy: newest, take: size, skip: (page - 1) * size,
    });
    return {
      data: rows.map((row) => companyServiceView(row)),
      meta: { page, pages, total, districts: districts.map(({ district }) => district) },
    };
  }, { isolationLevel: 'RepeatableRead' });
  res.json(results);
}

export function validPublicSlug(value) {
  return typeof value === 'string' && value.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

async function findCompanyService(params, include) {
  const { companySlug, serviceSlug, id } = params;
  let where = publicService;
  if (id !== undefined) {
    where = { ...where, id: bigint(id) };
  } else {
    if (!validPublicSlug(companySlug) || !validPublicSlug(serviceSlug)) {
      throw new HttpError(404, 'Este servicio no está disponible.');
    }
    where = { ...where, slug: serviceSlug, company: { ...publicCompany, slug: companySlug } };
  }
  const service = await prisma.service.findFirst({ where, include });
  if (!service) throw new HttpError(404, 'Este servicio no está disponible.');
  return service;
}

export async function savedServiceIds(user, ids) {
  if (!user || !ids.length) return new Set();
  const rows = await prisma.serviceFavorite.findMany({
    where: { user_id: user.id, service_id: { in: ids } }, select: { service_id: true },
  });
  return new Set(rows.map(({ service_id }) => service_id));
}

export async function publicCompanyService(req, res) {
  const service = await findCompanyService(req.params, serviceDetails);
  const [related, saved] = await Promise.all([
    prisma.service.findMany({
      where: { ...publicService, company_id: service.company_id, id: { not: service.id } },
      include: servicePreview, orderBy: newest, take: 3,
    }),
    savedServiceIds(req.user, [service.id]),
  ]);
  ok(res, {
    ...companyServiceView(service, { withGallery: true, saved: saved.has(service.id) }),
    related: related.map((item) => companyServiceView(item)),
  });
}

export async function companyServiceContact(req, res) {
  const service = await findCompanyService(req.params, { company: { select: { whatsapp: true } } });
  let phone = (service.company.whatsapp || '').replace(/\D/g, '');
  if (phone.length === 9) phone = '51' + phone;
  if (!/^[1-9]\d{7,14}$/.test(phone)) throw new HttpError(404, 'Esta empresa todavía no tiene un WhatsApp de contacto.');
  const message = 'Hola, me interesa el servicio «' + service.title + '» publicado en Ayni Cusco. ¿Pueden enviarme más información?';
  res.set('Referrer-Policy', 'no-referrer').redirect(302, 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message));
}
