import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import { appOrigin, discardImages, HttpError, prisma, publicationRelations, publicationView, roleId, sha256, storeImage } from "../core.js";
import { companyServiceView, publicService, servicePreview } from "./service-catalog.js";

const roleRelation = { role: true };
const hashRounds = 12;
const dummyHash = await bcrypt.hash(randomBytes(32).toString("hex"), hashRounds);

export const smtpEnabled = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
const smtpPort = Number(process.env.SMTP_PORT || "587");
const useSmtps = process.env.SMTP_SECURE === "true" || smtpPort === 465;
const smtp = smtpEnabled ? nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: smtpPort,
  secure: useSmtps,
  requireTLS: !useSmtps && Boolean(process.env.SMTP_USER),
  ...(process.env.SMTP_USER && {
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
  }),
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000
}) : null;

const validUser = { state: "active" };

async function compares(password, hash) {
  return bcrypt.compare(password, hash?.replace(/^\$2y\$/, "$2b$") || dummyHash);
}

export async function authenticate(address, password) {
  const user = await prisma.user.findUnique({ where: { email: address }, include: roleRelation });
  const valid = await compares(password, user?.password_hash);
  if (!user?.password_hash || !valid || user.state !== "active") {
    throw new HttpError(401, "El correo o la contraseña no son válidos.");
  }
  return user;
}

export async function register(data) {
  const wantsProvider = data.role === "organizador" || data.role === "PROVIDER";
  const [role_id, password_hash] = await Promise.all([
    roleId("CLIENT"),
    bcrypt.hash(data.password, hashRounds)
  ]);
  return prisma.$transaction(async (db) => {
    const account = await db.user.create({
      data: { role_id, password_hash, name: data.name, email: data.email },
      include: roleRelation
    });
    if (wantsProvider) {
      await db.providerRequest.create({
        data: { user_id: account.id, pending_user_id: account.id }
      });
    }
    return account;
  });
}

async function deliverReset(user, reset, token) {
  const url = new URL("/restablecer", appOrigin);
  url.searchParams.set("token", token);
  try {
    await smtp.sendMail({
      from: process.env.SMTP_FROM,
      to: user.email,
      subject: "Restablece tu contraseña de Ayni Cusco",
      text: "Abre este enlace para restablecer tu contraseña de Ayni Cusco durante los próximos 30 minutos:\n\n"
        + url.href + "\n\nSi no solicitaste restablecer tu contraseña, puedes ignorar este correo."
    });
  } catch {
    console.error("No se pudo enviar el correo de recuperación de Ayni Cusco.");
    await prisma.passwordReset.updateMany({ where: { id: reset.id, used_at: null }, data: { used_at: new Date() } });
  }
}

export async function requestPasswordReset(address) {
  const user = await prisma.user.findFirst({ where: { email: address, ...validUser } });
  if (user?.password_hash) {
    const recent = await prisma.passwordReset.count({
      where: { user_id: user.id, created_at: { gte: new Date(Date.now() - 60 * 60_000) } }
    });
    if (recent < 3) {
      const token = randomBytes(32).toString("hex");
      const reset = await prisma.passwordReset.create({
        data: { user_id: user.id, token_hash: sha256(token), expires_at: new Date(Date.now() + 30 * 60_000) }
      });
      void deliverReset(user, reset, token).catch(() => console.error("No se pudo invalidar el enlace de recuperación."));
    }
  }
}

async function replacePassword(tx, userId, passwordHash, previousHash, date) {
  const updated = await tx.user.updateMany({
    where: { id: userId, ...validUser, password_hash: previousHash },
    data: { password_hash: passwordHash }
  });
  if (!updated.count) throw new HttpError(409, "La cuenta cambió. Inicia sesión e inténtalo de nuevo.");
  await tx.passwordReset.updateMany({ where: { user_id: userId, used_at: null }, data: { used_at: date } });
  await tx.authSession.deleteMany({ where: { user_id: userId } });
}

export async function resetPassword(token, password) {
  const token_hash = sha256(token);
  const reset = await prisma.passwordReset.findFirst({
    where: { token_hash, used_at: null, expires_at: { gt: new Date() }, user: validUser },
    include: { user: { select: { password_hash: true } } }
  });
  if (!reset?.user.password_hash) throw new HttpError(400, "El enlace no es válido o ha caducado.");
  const passwordHash = await bcrypt.hash(password, hashRounds);
  await prisma.$transaction(async (tx) => {
    const date = new Date();
    const claimed = await tx.passwordReset.updateMany({
      where: { id: reset.id, used_at: null, expires_at: { gt: date } },
      data: { used_at: date }
    });
    if (!claimed.count) throw new HttpError(400, "El enlace no es válido o ha caducado.");
    await replacePassword(tx, reset.user_id, passwordHash, reset.user.password_hash, date);
  });
}

export async function updateProfile(userId, avatarFile, data) {
  const avatar = await storeImage(avatarFile);
  let user;
  try {
    user = await prisma.user.update({
      where: { id: userId, ...validUser },
      data: { ...data, ...(avatar && { avatar }) },
      include: roleRelation
    });
  } catch (error) {
    if (avatar) await discardImages([avatar]);
    throw error;
  }
  return user;
}

export async function changePassword(user, currentPassword, password) {
  if (!user.password_hash || !await compares(currentPassword, user.password_hash)) {
    throw new HttpError(400, "La contraseña actual no es correcta.");
  }
  const passwordHash = await bcrypt.hash(password, hashRounds);
  await prisma.$transaction((tx) => replacePassword(tx, user.id, passwordHash, user.password_hash, new Date()));
}

export async function legacyFavorites(userId) {
  const favorites = await prisma.favorite.findMany({
    where: { user_id: userId, publication: { kind: "service" } },
    orderBy: [{ created_at: "desc" }, { publication_id: "desc" }],
    include: { publication: { include: publicationRelations } }
  });
  return favorites.map(({ publication }) => ({
    ...publicationView(publication),
    origin: "legacy",
    archived: true,
  }));
}

export async function removeLegacyFavorite(userId, id) {
  await prisma.favorite.deleteMany({ where: { user_id: userId, publication_id: id, publication: { kind: "service" } } });
}

export async function serviceFavorites(userId) {
  const favorites = await prisma.serviceFavorite.findMany({
    where: { user_id: userId, service: publicService },
    orderBy: [{ created_at: "desc" }, { service_id: "desc" }],
    include: { service: { include: servicePreview } },
  });
  return favorites.map(({ service }) => companyServiceView(service, { saved: true }));
}

export async function saveFavorite(userId, id) {
  await prisma.$transaction(async (tx) => {
    const service = await tx.service.findFirst({ where: { id, ...publicService }, select: { id: true } });
    if (!service) throw new HttpError(404, "Este servicio no está disponible.");
    await tx.serviceFavorite.createMany({
      data: [{ user_id: userId, service_id: id }],
      skipDuplicates: true,
    });
  }, { isolationLevel: "Serializable" });
}

export async function removeFavorite(userId, id) {
  await prisma.serviceFavorite.deleteMany({ where: { user_id: userId, service_id: id } });
}
