import { Router } from 'express';
import { z } from 'zod';
import { auth, bigint, HttpError, ok, prisma, requireRole, roleId } from '../core.js';

const routes = Router();
const administrator = requireRole('administrador');
const personalFields = {
  id: true, user_id: true, state: true, requested_at: true, decided_at: true, reason: true,
};
const reviewFields = {
  ...personalFields,
  user: { select: { id: true, name: true, email: true, role: { select: { code: true } }, state: true } },
  reviewer: { select: { id: true, name: true } },
};
const queryInput = z.object({
  state: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'all']).default('PENDING'),
  q: z.string().trim().max(150).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const decisionInput = z.object({
  state: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().trim().max(500).nullable().optional(),
}).strict();

function reviewView({ user, ...request }) {
  const { role, ...applicant } = user;
  return { ...request, user: { ...applicant, role_code: role.code } };
}

async function lockApplicant(db, userId) {
  // Submission and review take this lock before inspecting or changing a pending request.
  await db.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
}

routes.get('/me/provider-request', auth, async (req, res) => {
  const request = await prisma.providerRequest.findFirst({
    where: { user_id: req.user.id },
    select: personalFields,
    orderBy: { id: 'desc' },
  });
  return ok(res, request);
});

routes.post(['/me/provider-request', '/me/upgrade', '/usuarios/organizador'], auth, async (req, res) => {
  const userId = req.user.id;
  const { request, created } = await prisma.$transaction(async (db) => {
    await lockApplicant(db, userId);
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { state: true, role: { select: { code: true } } },
    });
    if (!user || user.state !== 'active' || user.role.code !== 'CLIENT') {
      throw new HttpError(403, 'Solo una cuenta de usuario activa puede solicitar permiso de proveedor.');
    }
    const pending = await db.providerRequest.findUnique({
      where: { pending_user_id: userId }, select: personalFields,
    });
    if (pending) return { request: pending, created: false };
    const request = await db.providerRequest.create({
      data: { user_id: userId, pending_user_id: userId }, select: personalFields,
    });
    return { request, created: true };
  });
  return ok(res, request, created ? 201 : 200);
});

routes.get('/admin/provider-requests', auth, administrator, async (req, res) => {
  const { state, q, page, limit } = queryInput.parse(req.query);
  const where = {
    ...(state !== 'all' && { state }),
    ...(q && { user: { OR: [{ name: { contains: q } }, { email: { contains: q } }] } }),
  };
  const [total, requests] = await prisma.$transaction([
    prisma.providerRequest.count({ where }),
    prisma.providerRequest.findMany({
      where, select: reviewFields, orderBy: { id: 'desc' }, skip: (page - 1) * limit, take: limit,
    }),
  ]);
  return res.json({ data: requests.map(reviewView), meta: { total, page, limit, pages: Math.ceil(total / limit) } });
});

routes.patch('/admin/provider-requests/:id', auth, administrator, async (req, res) => {
  const id = bigint(req.params.id);
  const { state, reason } = decisionInput.parse(req.body ?? {});
  const existing = await prisma.providerRequest.findUnique({ where: { id }, select: { user_id: true } });
  if (!existing) throw new HttpError(404, 'No se encontró la solicitud.');
  const providerRole = state === 'APPROVED' ? await roleId('PROVIDER') : null;

  const reviewed = await prisma.$transaction(async (db) => {
    await lockApplicant(db, existing.user_id);
    const request = await db.providerRequest.findUnique({
      where: { id },
      select: {
        state: true,
        user: { select: { id: true, name: true, public_name: true, state: true, role: { select: { code: true } } } },
      },
    });
    if (!request) throw new HttpError(404, 'No se encontró la solicitud.');
    if (request.state !== 'PENDING') throw new HttpError(409, 'La solicitud ya fue revisada.');

    if (state === 'APPROVED') {
      const user = request.user;
      if (user.role.code !== 'CLIENT' || user.state !== 'active') {
        throw new HttpError(409, 'Solo puedes aprobar una solicitud de una cuenta de usuario activa.');
      }
      await db.user.update({
        where: { id: user.id }, data: { role_id: providerRole, public_name: user.public_name || user.name },
      });
    }

    return db.providerRequest.update({
      where: { id },
      data: { state, reason: reason || null, pending_user_id: null, decided_at: new Date(), decided_by_id: req.user.id },
      select: reviewFields,
    });
  });
  return ok(res, reviewView(reviewed));
});

export default routes;