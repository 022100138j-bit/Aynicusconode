import { HttpError, prisma, roleId } from '../core.js';

const personalFields = {
  id: true, user_id: true, state: true, requested_at: true, decided_at: true, reason: true,
};
const reviewFields = {
  ...personalFields,
  user: { select: { id: true, name: true, email: true, role: { select: { code: true } }, state: true } },
  reviewer: { select: { id: true, name: true } },
};

function reviewView({ user, ...request }) {
  const { role, ...applicant } = user;
  return { ...request, user: { ...applicant, role_code: role.code } };
}

async function lockApplicant(db, userId) {
  // Submission and review take this lock before inspecting or changing a pending request.
  await db.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
}


export async function latestRequest(userId) {
  return prisma.providerRequest.findFirst({
    where: { user_id: userId },
    select: personalFields,
    orderBy: { id: 'desc' },
  });
}

export async function submitRequest(userId) {
  return prisma.$transaction(async (db) => {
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
}

export async function listRequests({ state, q, page, limit }) {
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
  return { data: requests.map(reviewView), meta: { total, page, limit, pages: Math.ceil(total / limit) } };
}

export async function reviewRequest(id, reviewerId, { state, reason }) {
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
      data: { state, reason: reason || null, pending_user_id: null, decided_at: new Date(), decided_by_id: reviewerId },
      select: reviewFields,
    });
  });
  return reviewView(reviewed);
}
