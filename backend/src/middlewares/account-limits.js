import { rateLimit } from "express-rate-limit";
import { HttpError } from "../core.js";

export function noCache(_req, res, next) {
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

export const loginLimit = limit(15 * 60_000, 20, {
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode < 400 || res.statusCode >= 500
});
export const registerLimit = limit(60 * 60_000, 15);
export const passwordLimit = limit(60 * 60_000, 15);
export const recoveryLimit = limit(60 * 60_000, 8);
