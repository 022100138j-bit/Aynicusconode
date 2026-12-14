import 'dotenv/config';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { SignJWT, jwtVerify } from 'jose';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from './generated/client.ts';
import { validatedDatabaseUrl } from './database-url.js';

const dbUrl = validatedDatabaseUrl(process.env.DATABASE_URL);
export const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: dbUrl.hostname,
    port: Number(dbUrl.port || 3306),
    user: decodeURIComponent(dbUrl.username),
    password: decodeURIComponent(dbUrl.password),
    database: dbUrl.pathname.slice(1),
    timezone: 'Z',
    connectionLimit: 8,
    ...(dbUrl.searchParams.get('sslaccept') === 'strict' ? { ssl: true } : {}),
  }),
});

export const appOrigin = new URL(process.env.APP_ORIGIN || 'http://localhost:5173').origin;
export const uploadsPath = fileURLToPath(new URL('../uploads/', import.meta.url));
export const sessionCookie = 'ayni_v2_session';
export const cookieOptions = {
  httpOnly: true, secure: appOrigin.startsWith('https:'), sameSite: 'lax', path: '/',
};
const sessionAge = 12 * 60 * 60 * 1000;
const jwtSecret = process.env.JWT_SECRET || '';
if (!/^[a-f0-9]{64}$/i.test(jwtSecret)) {
  throw new Error('JWT_SECRET debe contener 64 caracteres hexadecimales aleatorios.');
}
const jwtKey = Buffer.from(jwtSecret, 'hex');
const jwtAudience = 'ayni-cusco-api';
export const legacyRoles = { ADMIN: 'administrador', PROVIDER: 'organizador', CLIENT: 'usuario' };
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function ok(res, data, status = 200) {
  return res.status(status).json({ data });
}

export function bigint(value) {
  if (!/^[1-9][0-9]{0,19}$/.test(String(value))) throw new HttpError(400, 'Identificador no válido.');
  const id = BigInt(value);
  if (id > 18446744073709551615n) throw new HttpError(400, 'Identificador no válido.');
  return id;
}

export function integer(value, name = 'Identificador', min = 1, max = 4294967295) {
  if (!/^\d+$/.test(String(value)) || Number(value) < min || Number(value) > max) {
    throw new HttpError(422, name + ' fuera de rango.');
  }
  return Number(value);
}

export function mediaUrl(value) {
  if (!value) return null;
  const path = String(value);
  if (path.startsWith('assets/')) return '/legacy/' + path.slice(7);
  if (path.startsWith('uploads/')) return '/' + path;
  return path;
}

export function userView(user, method) {
  const { id, name, email, avatar, phone, district, bio, public_name, whatsapp, state, created_at } = user;
  const role_code = user.role_code || user.role?.code;
  return {
    id, name, email, avatar: mediaUrl(avatar), phone, district, bio, public_name, whatsapp,
    state, created_at, role: legacyRoles[role_code] || user.role,
    role_code, auth_method: method || user.auth_method,
    google_linked: Boolean(user.google_sub), has_password: Boolean(user.password_hash),
  };
}

export async function roleId(code) {
  const role = await prisma.role.findUnique({ where: { code }, select: { id: true } });
  if (!role) throw new HttpError(503, 'Inicializa los roles de la base de datos.');
  return role.id;
}

async function claimsFrom(req) {
  const authorization = req.get('Authorization');
  const token = authorization ? authorization.match(/^Bearer (\S+)$/i)?.[1] : req.cookies?.[sessionCookie];
  if (typeof token !== 'string' || token.length > 900) return null;
  try {
    const { payload } = await jwtVerify(token, jwtKey, {
      algorithms: ['HS256'], issuer: appOrigin, audience: jwtAudience,
      requiredClaims: ['sub', 'jti', 'exp'],
    });
    return typeof payload.jti === 'string' && /^[a-f0-9]{64}$/.test(payload.jti) ? payload : null;
  } catch {
    return null;
  }
}

export async function optionalAuth(req, res, next) {
  if (req.user !== undefined) return next();
  const claims = await claimsFrom(req);
  const session = claims && await prisma.authSession.findUnique({
    where: { token_hash: sha256(claims.jti) },
    include: { user: { include: { role: true } } },
  });
  req.user = session && session.expires_at > new Date() && session.user.state === 'active' && String(session.user.id) === claims.sub
    ? { ...session.user, role_code: session.user.role.code, role: legacyRoles[session.user.role.code], auth_method: session.method }
    : null;
  next();
}

export async function auth(req, res, next) {
  await optionalAuth(req, res, () => {
    if (!req.user) throw new HttpError(401, 'Inicia sesión para continuar.');
    next();
  });
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) throw new HttpError(401, 'Inicia sesión para continuar.');
    if (!roles.includes(req.user.role)) throw new HttpError(403, 'No tienes permiso para realizar esta acción.');
    next();
  };
}

export async function startSession(req, res, userId, method) {
  const id = randomBytes(32).toString('hex');
  const previous = await claimsFrom(req);
  const expires_at = new Date(Date.now() + sessionAge);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(appOrigin).setAudience(jwtAudience).setSubject(String(userId)).setJti(id)
    .setIssuedAt().setExpirationTime(Math.floor(expires_at.getTime() / 1000))
    .sign(jwtKey);
  await prisma.$transaction([
    prisma.authSession.deleteMany({
      where: { OR: [{ expires_at: { lte: new Date() } }, ...(previous ? [{ token_hash: sha256(previous.jti) }] : [])] },
    }),
    prisma.authSession.create({
      data: { user_id: BigInt(userId), token_hash: sha256(id), method, expires_at },
    }),
  ]);
  res.cookie(sessionCookie, token, { ...cookieOptions, maxAge: sessionAge });
  return token;
}

export async function endSession(req, res) {
  const claims = await claimsFrom(req);
  if (claims) await prisma.authSession.deleteMany({ where: { token_hash: sha256(claims.jti) } });
  res.clearCookie(sessionCookie, cookieOptions);
}

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 13, fields: 45, fieldSize: 25_000 },
});

function imageExtension(buffer) {
  if (buffer.length < 12) return null;
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export async function storeImage(file) {
  if (!file) return null;
  const ext = imageExtension(file.buffer);
  if (!ext) throw new HttpError(422, 'La imagen debe ser JPG, PNG o WebP.');
  const name = randomUUID() + '.' + ext;
  await mkdir(uploadsPath, { recursive: true });
  await writeFile(join(uploadsPath, name), file.buffer, { flag: 'wx' });
  return '/uploads/' + name;
}

export async function discardImages(paths) {
  await Promise.allSettled(paths
    .filter((path) => typeof path === 'string' && /^\/uploads\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(path))
    .map((path) => unlink(join(uploadsPath, path.slice(9)))));
}

export function slugify(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export const publicationRelations = { category: true, subcategory: true, user: { select: { id: true, name: true, public_name: true, avatar: true } } };

export function publicationView(row) {
  const { category, subcategory, user, images, occasions, interactions, ...data } = row;
  return {
    ...data, image: mediaUrl(data.image),
    category_name: category?.name,
    category_slug: category?.slug,
    subcategory_name: subcategory?.name,
    organizer_name: user?.public_name || user?.name,
    organizer_avatar: mediaUrl(user?.avatar),
    ...(images && { images: images.map((image) => ({ ...image, url: mediaUrl(image.url) })) }),
    ...(occasions && { occasions: occasions.map(({ occasion }) => occasion) }),
    ...(interactions && {
      clicks: interactions.length,
      ticket_clicks: interactions.filter(({ kind }) => kind === 'ticket').length,
      whatsapp_clicks: interactions.filter(({ kind }) => kind === 'whatsapp').length,
    }),
  };
}
