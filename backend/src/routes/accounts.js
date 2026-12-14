import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import nodemailer from "nodemailer";
import { z } from "zod";
import {
  appOrigin, auth, bigint, discardImages, endSession, HttpError, ok, optionalAuth, prisma,
  publicationRelations, publicationView, roleId, sha256, startSession,
  storeImage, upload, userView
} from "../core.js";
import googleRoutes, { googleEnabled } from "./auth-google.js";
import { companyServiceView, publicService, servicePreview } from "./service-catalog.js";

const router = Router();
const roleRelation = { role: true };
const hashRounds = 12;
const dummyHash = await bcrypt.hash(randomBytes(32).toString("hex"), hashRounds);

const email = z.string().trim().max(190).email().transform((value) => value.toLowerCase());
const loginPassword = z.string().min(1).max(128).refine((value) => Buffer.byteLength(value) <= 72);
const newPassword = z.string().min(10, "La contraseña debe tener al menos diez caracteres.").max(72)
  .refine((value) => Buffer.byteLength(value) <= 72, "La contraseña no puede superar 72 bytes.");
const passwords = { password: newPassword, password_confirmation: z.string().max(128) };
const confirmPassword = (data) => data.password === data.password_confirmation;
const confirmError = { path: ["password_confirmation"], message: "Las contraseñas no coinciden." };
const loginInput = z.object({ email, password: loginPassword });
const registerInput = z.object({
  name: z.string().trim().min(2).max(150),
  email,
  role: z.enum(["usuario", "organizador", "CLIENT", "PROVIDER"]).default("usuario"),
  ...passwords
}).refine(confirmPassword, confirmError);
const resetInput = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), ...passwords })
  .refine(confirmPassword, confirmError);
const changeInput = z.object({ current_password: loginPassword, ...passwords })
  .refine(confirmPassword, confirmError);
const optionalText = (length) => z.string().trim().max(length).nullable()
  .transform((value) => value || null).optional();
const profileInput = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  district: z.string().trim().min(1).max(100).optional(),
  phone: optionalText(25),
  public_name: optionalText(150),
  whatsapp: optionalText(25),
  bio: optionalText(3000)
}).strict();

const smtpEnabled = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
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

function noCache(_req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}

function limit(windowMs, max, options = {}) {
  return rateLimit({
    windowMs, limit: max, standardHeaders: "draft-8", legacyHeaders: false,
    ...options,
    handler: (_req, res, next) => {
      const retryAfter = Number(res.getHeader("Retry-After"));
      const minutes = Number.isFinite(retryAfter) ? Math.max(1, Math.ceil(retryAfter / 60)) : Math.ceil(windowMs / 60_000);
      const wait = minutes === 1 ? "1 minuto" : minutes + " minutos";
      next(new HttpError(429, "Demasiados intentos. Vuelve a intentarlo en " + wait + "."));
    }
  });
}

const loginLimit = limit(15 * 60_000, 20, {
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode < 400 || res.statusCode >= 500
});
const registerLimit = limit(60 * 60_000, 15);
const passwordLimit = limit(60 * 60_000, 15);
const recoveryLimit = limit(60 * 60_000, 8);
const validUser = { state: "active" };

async function compares(password, hash) {
  return bcrypt.compare(password, hash?.replace(/^\$2y\$/, "$2b$") || dummyHash);
}

async function sessionResponse(req, res, user, status = 200) {
  const token = await startSession(req, res, user.id, "local");
  const data = userView(user, "local");
  return ok(res, req.query.bearer === "1" && token ? { ...data, token } : data, status);
}

router.use(["/auth", "/me", "/usuarios/perfil", "/usuarios/avatar", "/usuarios/organizador", "/favoritos"], noCache);
router.use(googleRoutes);

router.get(["/auth/capabilities", "/auth/capacidades"], (_req, res) => {
  return ok(res, { password_enabled: true, google_enabled: googleEnabled, smtp_enabled: smtpEnabled });
});

router.get("/auth/me", optionalAuth, (req, res) => {
  return ok(res, req.user ? userView(req.user) : null);
});

router.post("/auth/login", loginLimit, async (req, res) => {
  const { email: address, password } = loginInput.parse(req.body ?? {});
  const user = await prisma.user.findUnique({ where: { email: address }, include: roleRelation });
  const valid = await compares(password, user?.password_hash);
  if (!user?.password_hash || !valid || user.state !== "active") {
    throw new HttpError(401, "El correo o la contraseña no son válidos.");
  }
  return sessionResponse(req, res, user);
});

router.post(["/auth/register", "/auth/registro"], registerLimit, async (req, res) => {
  const data = registerInput.parse(req.body ?? {});
  const wantsProvider = data.role === "organizador" || data.role === "PROVIDER";
  const [role_id, password_hash] = await Promise.all([
    roleId("CLIENT"),
    bcrypt.hash(data.password, hashRounds)
  ]);
  const user = await prisma.$transaction(async (db) => {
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
  return sessionResponse(req, res, user, 201);
});

router.post("/auth/logout", async (req, res) => {
  await endSession(req, res);
  return res.status(204).end();
});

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

router.post(["/auth/forgot-password", "/auth/recuperar"], recoveryLimit, async (req, res) => {
  if (!smtp) throw new HttpError(503, "El envío de correos de recuperación no está configurado.");
  const address = email.parse(req.body?.email);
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
  return ok(res, { message: "Si existe una cuenta con contraseña para ese correo, recibirás un enlace." }, 202);
});

async function replacePassword(tx, userId, passwordHash, previousHash, date) {
  const updated = await tx.user.updateMany({
    where: { id: userId, ...validUser, password_hash: previousHash },
    data: { password_hash: passwordHash }
  });
  if (!updated.count) throw new HttpError(409, "La cuenta cambió. Inicia sesión e inténtalo de nuevo.");
  await tx.passwordReset.updateMany({ where: { user_id: userId, used_at: null }, data: { used_at: date } });
  await tx.authSession.deleteMany({ where: { user_id: userId } });
}

router.post(["/auth/reset-password", "/auth/restablecer"], passwordLimit, async (req, res) => {
  const { token, password } = resetInput.parse(req.body ?? {});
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
  await endSession(req, res);
  return res.status(204).end();
});

const profileRoutes = ["/me", "/usuarios/perfil"];
router.get(profileRoutes, auth, (req, res) => ok(res, userView(req.user)));

async function saveProfile(req, res, status, avatarFile, data) {
  const avatar = await storeImage(avatarFile);
  let user;
  try {
    user = await prisma.user.update({
      where: { id: req.user.id, ...validUser },
      data: { ...data, ...(avatar && { avatar }) },
      include: roleRelation
    });
  } catch (error) {
    if (avatar) await discardImages([avatar]);
    throw error;
  }
  return ok(res, userView(user, req.user.auth_method), status);
}

router.patch(profileRoutes, auth, upload.single("avatar"), async (req, res) => {
  const data = profileInput.parse(req.body ?? {});
  return saveProfile(req, res, 200, req.file, data);
});
router.post("/usuarios/avatar", auth, upload.single("imagen"), async (req, res) => {
  if (!req.file) throw new HttpError(422, "Selecciona una imagen de perfil.");
  return saveProfile(req, res, 201, req.file, {});
});

router.post("/me/password", auth, passwordLimit, async (req, res) => {
  const { current_password, password } = changeInput.parse(req.body ?? {});
  if (!req.user.password_hash || !await compares(current_password, req.user.password_hash)) {
    throw new HttpError(400, "La contraseña actual no es correcta.");
  }
  const passwordHash = await bcrypt.hash(password, hashRounds);
  await prisma.$transaction((tx) => replacePassword(tx, req.user.id, passwordHash, req.user.password_hash, new Date()));
  await startSession(req, res, req.user.id, req.user.auth_method);
  return res.status(204).end();
});

router.get(["/me/favorites", "/favoritos"], auth, async (req, res) => {
  const favorites = await prisma.favorite.findMany({
    where: { user_id: req.user.id, publication: { kind: "service" } },
    orderBy: [{ created_at: "desc" }, { publication_id: "desc" }],
    include: { publication: { include: publicationRelations } }
  });
  return ok(res, favorites.map(({ publication }) => ({
    ...publicationView(publication),
    origin: "legacy",
    archived: true,
  })));
});

const favoriteItem = ["/me/favorites/:id", "/favoritos/:id"];
router.delete(favoriteItem, auth, async (req, res) => {
  const id = bigint(req.params.id);
  await prisma.favorite.deleteMany({ where: { user_id: req.user.id, publication_id: id, publication: { kind: "service" } } });
  return ok(res, { saved: false });
});

router.get("/me/service-favorites", auth, async (req, res) => {
  const favorites = await prisma.serviceFavorite.findMany({
    where: { user_id: req.user.id, service: publicService },
    orderBy: [{ created_at: "desc" }, { service_id: "desc" }],
    include: { service: { include: servicePreview } },
  });
  return ok(res, favorites.map(({ service }) => companyServiceView(service, { saved: true })));
});

router.put("/me/service-favorites/:id", auth, async (req, res) => {
  const id = bigint(req.params.id);
  await prisma.$transaction(async (tx) => {
    const service = await tx.service.findFirst({ where: { id, ...publicService }, select: { id: true } });
    if (!service) throw new HttpError(404, "Este servicio no está disponible.");
    await tx.serviceFavorite.createMany({
      data: [{ user_id: req.user.id, service_id: id }],
      skipDuplicates: true,
    });
  }, { isolationLevel: "Serializable" });
  return ok(res, { id, saved: true });
});

router.delete("/me/service-favorites/:id", auth, async (req, res) => {
  const id = bigint(req.params.id);
  await prisma.serviceFavorite.deleteMany({ where: { user_id: req.user.id, service_id: id } });
  return ok(res, { id, saved: false });
});

export default router;