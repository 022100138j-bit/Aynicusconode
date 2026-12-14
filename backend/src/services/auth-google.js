import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { appOrigin, prisma, roleId } from "../core.js";

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI || appOrigin + "/api/auth/google/callback";
export const googleEnabled = Boolean(clientId && clientSecret);
const googleClient = googleEnabled ? new OAuth2Client(clientId, clientSecret, redirectUri) : null;
export const maxAge = 10 * 60_000;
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

function pictureUrl(picture) {
  if (typeof picture !== "string" || picture.length > 500) return null;
  try {
    return new URL(picture).protocol === "https:" ? picture : null;
  } catch {
    return null;
  }
}

export function beginGoogle(parameters, user) {
  const mode = parameters.mode === "link" || parameters.link === "1" ? "link" : "login";
  if (!googleEnabled) return { mode, error: "google_no_disponible" };
  if (mode === "link" && !user) return { mode, error: "google_sesion_requerida" };
  const pending = {
    mode,
    userId: mode === "link" ? String(user.id) : null,
    state: randomBytes(32).toString("base64url"),
    nonce: randomBytes(32).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
    returnTo: returnPath(parameters.return, mode === "link" ? "/mi-perfil" : "/panel"),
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
  return { mode, pending: encodePending(pending), authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth?" + query.toString() };
}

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

export async function finishGoogle(query, user, cookie) {
  if (!googleEnabled) return { mode: "login", error: "google_no_disponible" };
  const pending = decodePending(cookie);
  const mode = pending?.mode || "login";
  if (!pending || !equal(query.state, pending.state)) return { mode, error: "google_expirado" };
  if (query.error) return { mode, error: "google_cancelado" };
  if (typeof query.code !== "string" || query.code.length > 4096) {
    return { mode, error: "google_error" };
  }
  if (mode === "link" && (!user || String(user.id) !== pending.userId)) {
    return { mode, error: "google_sesion_requerida" };
  }

  try {
    const { tokens } = await googleClient.getToken({ code: query.code, codeVerifier: pending.verifier });
    if (!tokens.id_token) return { mode, error: "google_error" };
    const ticket = await googleClient.verifyIdToken({ idToken: tokens.id_token, audience: clientId });
    const identity = ticket.getPayload();
    const email = verifiedEmail.safeParse(identity?.email);
    if (!identity?.sub || identity.sub.length > 255 || identity.email_verified !== true || !email.success
        || !equal(identity.nonce, pending.nonce)) {
      return { mode, error: "google_error" };
    }
    let userId;
    if (mode === "link") {
      if (!await linkGoogle(user, identity.sub)) return { mode, error: "google_ya_vinculado" };
      userId = user.id;
    } else {
      const account = await loginGoogle(identity, email.data);
      if (!account) return { mode, error: "google_correo_existente" };
      if (account.state !== "active") return { mode, error: "google_cuenta_suspendida" };
      userId = account.id;
    }
    return { mode, userId, returnTo: pending.returnTo };
  } catch {
    return { mode, error: "google_error" };
  }
}
