import { Router } from 'express';
import { prisma, ok, HttpError, bigint, integer, mediaUrl } from '../core.js';
import { listPublicServices } from './service-catalog.js';

const routes = Router();

routes.get(['/publications', '/servicios'], (req, res) => {
  if (req.query.kind && req.query.kind !== 'service') {
    throw new HttpError(404, 'Ruta de API no encontrada.');
  }
  const size = integer(req.query.size || req.query.limit || '9', 'Tamaño de página', 1, 100);
  const page = integer(req.query.page || '1', 'Página', 1, 1000000);
  return listPublicServices(req, res, size, page);
});

routes.get(['/users/:id', '/usuarios/:id/perfil'], async (req, res) => {
  const owner = await prisma.user.findFirst({
    where: { id: bigint(req.params.id), state: 'active', role: { code: { in: ['ADMIN', 'PROVIDER'] } } },
    select: { id: true, name: true, public_name: true, bio: true, district: true, avatar: true },
  });
  if (!owner) throw new HttpError(404, 'Este perfil no está disponible.');
  ok(res, { ...owner, avatar: mediaUrl(owner.avatar) });
});

export default routes;
