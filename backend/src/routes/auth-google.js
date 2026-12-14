import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { appOrigin, cookieOptions, optionalAuth, prisma, roleId, startSession } from "../core.js";

const router = Router();
const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI || appOrigin + "/api/auth/google/callback";
export const googleEnabled = Boolean(clientId && clientSecret);
const googleClient = googleEnabled ? new OAuth2Client(clientId, clientSecret, redirectUri) : null;
const pendingCookie = "ayni_v2_google_pending";
const maxAge = 10 * 60_000;
const pendingOptions = { ...cookieOptions, path: "/api/auth/google/callback" };
const verifiedEmail = z.string().trim().max(190).email().transform((value) => value.toLowerCase());

function equal(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sign(value) {
  return createHmac("sha256", clientSecret).update("ayni-v2-google-state:").update(value).digest("base64url");
}

function encodePending(pending) {
  const data = Buffer.from(JSON.stringify(pending)).toString("base64url");
  return data + "." + sign(data);
}

function decodePending(cookie) {
  if (typeof cookie !== "string" || cookie.length > 3000) return null;
  const [data, signature, extra] = cookie.split(".");
  if (!data || extra !== undefined || !equal(signature, sign(data))) return null;
  try {
    const pending = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    return pending.expiresAt > Date.now() ? pending : null;
  } catch {
    return null;
  }
}

function returnPath(value, fallback) {
  if (typeof value !== "string" || value.length > 512 || !value.startsWith("/")) return fallback;
  try {
    const url = new URL(value, appOrigin);
    if (url.origin === appOrigin && !url.pathname.startsWith("//") && !url.pathname.startsWith("/api/")) {
      return url.pathname + url.search + url.hash;
    }
  } catch {
    // The fallback is a React route on the same origin.
  }
  return fallback;
}

function fail(res, mode, code) {
  const target = new URL(mode === "link" ? "/mi-perfil" : "/ingresar", appOrigin);
  target.searchParams.set("error", code);
  return res.redirect(302, target.href);
}

function privateResponse(_req, res, next) {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  next();
}

function pictureUrl(picture) {
  if (typeof picture !== "string" || picture.length > 500) return null;
  try {
    return new URL(picture).protocol === "https:" ? picture : null;
  } catch {
    return null;
  }
}

router.get("/auth/google", privateResponse, optionalAuth, (req, res) => {
  const mode = req.query.mode === "link" || req.query.link === "1" ? "link" : "login";
  if (!googleEnabled) return fail(res, mode, "google_no_disponible");
  if (mode === "link" && !req.user) return fail(res, mode, "google_sesion_requerida");
  const pending = {
    mode,
    userId: mode === "link" ? String(req.user.id) : null,
    state: randomBytes(32).toString("base64url"),
    nonce: randomBytes(32).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
    returnTo: returnPath(req.query.return, mode === "link" ? "/mi-perfil" : "/panel"),
    expiresAt: Date.now() + maxAge
  };
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: createHash("sha256").update(pending.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account"
  });
  res.cookie(pendingCookie, encodePending(pending), { ...pendingOptions, maxAge });
  return res.redirect(302, "https://accounts.google.com/o/oauth2/v2/auth?" + query.toString());
});

async function linkGoogle(user, sub) {
  if (user.google_sub && user.google_sub !== sub) return false;
  try {
    const result = await prisma.user.updateMany({
      where: { id: user.id, state: "active", OR: [{ google_sub: null }, { google_sub: sub }] },
      data: { google_sub: sub }
    });
    return result.count === 1;
  } catch (error) {
    if (error.code === "P2002") return false;
    throw error;
  }
}

async function loginGoogle(identity, email) {
  const linked = await prisma.user.findUnique({ where: { google_sub: identity.sub } });
  if (linked) return linked;
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) return null;
  try {
    return await prisma.user.create({
      data: {
        role_id: await roleId("CLIENT"),
        name: String(identity.name ?? "").trim().slice(0, 150) || "Usuario",
        email,
        google_sub: identity.sub,
        avatar: pictureUrl(identity.picture)
      }
    });
  } catch (error) {
    if (error.code === "P2002") {
      return prisma.user.findUnique({ where: { google_sub: identity.sub } });
    }
    throw error;
  }
}

router.get("/auth/google/callback", privateResponse, optionalAuth, async (req, res) => {
  res.clearCookie(pendingCookie, pendingOptions);
  if (!googleEnabled) return fail(res, "login", "google_no_disponible");
  const pending = decodePending(req.cookies?.[pendingCookie]);
  const mode = pending?.mode || "login";
  if (!pending || !equal(req.query.state, pending.state)) return fail(res, mode, "google_expirado");
  if (req.query.error) return fail(res, mode, "google_cancelado");
  if (typeof req.query.code !== "string" || req.query.code.length > 4096) {
    return fail(res, mode, "google_error");
  }
  if (mode === "link" && (!req.user || String(req.user.id) !== pending.userId)) {
    return fail(res, mode, "google_sesion_requerida");
  }

  try {
    const { tokens } = await googleClient.getToken({ code: req.query.code, codeVerifier: pending.verifier });
    if (!tokens.id_token) return fail(res, mode, "google_error");
    const ticket = await googleClient.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
    const identity = ticket.getPayload();
    const email = verifiedEmail.safeParse(identity?.email);
    if (!identity?.sub || identity.sub.length > 255 || identity.email_verified !== true || !email.success
        || !equal(identity.nonce, pending.nonce)) {
      return fail(res, mode, "google_error");
    }
    if (mode === "link") {
      if (!await linkGoogle(req.user, identity.sub)) return fail(res, mode, "google_ya_vinculado");
      await startSession(req, res, req.user.id, "google");
    } else {
      const user = await loginGoogle(identity, email.data);
      if (!user) return fail(res, mode, "google_correo_existente");
      if (user.state !== "active") return fail(res, mode, "google_cuenta_suspendida");
      await startSession(req, res, user.id, "google");
    }
    return res.redirect(302, new URL(pending.returnTo, appOrigin).href);
  } catch {
    return fail(res, mode, "google_error");
  }
});

export default router;