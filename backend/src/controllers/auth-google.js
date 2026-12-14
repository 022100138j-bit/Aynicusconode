import { appOrigin, cookieOptions, startSession } from "../core.js";
import { beginGoogle, finishGoogle, maxAge } from "../services/auth-google.js";

const pendingCookie = "ayni_v2_google_pending";
const pendingOptions = { ...cookieOptions, path: "/api/auth/google/callback" };

function fail(res, mode, code) {
  const target = new URL(mode === "link" ? "/mi-perfil" : "/ingresar", appOrigin);
  target.searchParams.set("error", code);
  return res.redirect(302, target.href);
}

export function privateResponse(_req, res, next) {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  next();
}

export function google(req, res) {
  const result = beginGoogle(req.query, req.user);
  if (result.error) return fail(res, result.mode, result.error);
  res.cookie(pendingCookie, result.pending, { ...pendingOptions, maxAge });
  return res.redirect(302, result.authorizationUrl);
}

export async function callback(req, res) {
  res.clearCookie(pendingCookie, pendingOptions);
  const result = await finishGoogle(req.query, req.user, req.cookies?.[pendingCookie]);
  if (result.error) return fail(res, result.mode, result.error);
  try {
    await startSession(req, res, result.userId, "google");
    return res.redirect(302, new URL(result.returnTo, appOrigin).href);
  } catch {
    return fail(res, result.mode, "google_error");
  }
}
