import { z } from "zod";
import { bigint, endSession, HttpError, ok, startSession, userView } from "../core.js";
import { googleEnabled } from "../services/auth-google.js";
import * as service from "../services/accounts.js";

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

async function sessionResponse(req, res, user, status = 200) {
  const token = await startSession(req, res, user.id, "local");
  const data = userView(user, "local");
  return ok(res, req.query.bearer === "1" && token ? { ...data, token } : data, status);
}

export function capabilities(_req, res) {
  return ok(res, { password_enabled: true, google_enabled: googleEnabled, smtp_enabled: service.smtpEnabled });
}

export function session(req, res) {
  return ok(res, req.user ? userView(req.user) : null);
}

export async function login(req, res) {
  const { email: address, password } = loginInput.parse(req.body ?? {});
  return sessionResponse(req, res, await service.authenticate(address, password));
}

export async function register(req, res) {
  const data = registerInput.parse(req.body ?? {});
  return sessionResponse(req, res, await service.register(data), 201);
}

export async function logout(req, res) {
  await endSession(req, res);
  return res.status(204).end();
}

export async function forgotPassword(req, res) {
  if (!service.smtpEnabled) throw new HttpError(503, "El envío de correos de recuperación no está configurado.");
  await service.requestPasswordReset(email.parse(req.body?.email));
  return ok(res, { message: "Si existe una cuenta con contraseña para ese correo, recibirás un enlace." }, 202);
}

export async function resetPassword(req, res) {
  const { token, password } = resetInput.parse(req.body ?? {});
  await service.resetPassword(token, password);
  await endSession(req, res);
  return res.status(204).end();
}

export function profile(req, res) {
  return ok(res, userView(req.user));
}

export async function updateProfile(req, res) {
  const data = profileInput.parse(req.body ?? {});
  const user = await service.updateProfile(req.user.id, req.file, data);
  return ok(res, userView(user, req.user.auth_method));
}

export async function updateAvatar(req, res) {
  if (!req.file) throw new HttpError(422, "Selecciona una imagen de perfil.");
  const user = await service.updateProfile(req.user.id, req.file, {});
  return ok(res, userView(user, req.user.auth_method), 201);
}

export async function changePassword(req, res) {
  const { current_password, password } = changeInput.parse(req.body ?? {});
  await service.changePassword(req.user, current_password, password);
  await startSession(req, res, req.user.id, req.user.auth_method);
  return res.status(204).end();
}

export async function legacyFavorites(req, res) {
  return ok(res, await service.legacyFavorites(req.user.id));
}

export async function removeLegacyFavorite(req, res) {
  await service.removeLegacyFavorite(req.user.id, bigint(req.params.id));
  return ok(res, { saved: false });
}

export async function serviceFavorites(req, res) {
  return ok(res, await service.serviceFavorites(req.user.id));
}

export async function saveFavorite(req, res) {
  const id = bigint(req.params.id);
  await service.saveFavorite(req.user.id, id);
  return ok(res, { id, saved: true });
}

export async function removeFavorite(req, res) {
  const id = bigint(req.params.id);
  await service.removeFavorite(req.user.id, id);
  return ok(res, { id, saved: false });
}
