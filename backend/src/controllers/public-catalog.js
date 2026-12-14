import { bigint, HttpError, integer, ok } from '../core.js';
import { getPublicProvider, getPublicService, getServiceWhatsApp, listPublicServices } from '../services/service-catalog.js';

export async function publicCatalog(req, res) {
  if (req.query.kind && req.query.kind !== 'service') {
    throw new HttpError(404, 'Ruta de API no encontrada.');
  }
  const size = integer(req.query.size || req.query.limit || '9', 'Tamaño de página', 1, 100);
  const page = integer(req.query.page || '1', 'Página', 1, 1000000);
  return res.json(await listPublicServices(req.query, size, page));
}

export async function publicProvider(req, res) {
  return ok(res, await getPublicProvider(bigint(req.params.id)));
}

export async function publicServiceDetail(req, res) {
  return ok(res, await getPublicService(req.params, req.user));
}

export async function serviceWhatsAppLink(req, res) {
  return res.set('Referrer-Policy', 'no-referrer').redirect(302, await getServiceWhatsApp(req.params));
}
