import { z } from "zod";
import { bigint, integer } from "../core.js";

const identifierInput = z.union([z.number().int().positive(), z.string().regex(/^[1-9]\d*$/)]);
const identifier = identifierInput.transform(bigint);
const categoryId = identifierInput.transform((value) => integer(value, "Categoría"));
const optionalText = (max) => z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? null : value,
  z.string().trim().max(max).nullable().optional()
);
const googleMapsUrl = optionalText(2048).refine((value) => {
  if (!value) return true;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;

  const { hostname, pathname } = url;
  if (hostname === "maps.app.goo.gl") return /^\/[A-Za-z0-9_-]+\/?$/.test(pathname);

  const mapsPath = /^\/maps(?:\/|$)/.test(pathname);
  if (hostname === "maps.google.com" || hostname === "maps.google.com.pe") return pathname === "/" || mapsPath;

  const mapsHosts = ["goo.gl", "google.com", "www.google.com", "google.com.pe", "www.google.com.pe"];
  return mapsPath && mapsHosts.includes(hostname);
}, "Introduce un enlace HTTPS de Google Maps válido.");

const media = optionalText(500).refine((value) => {
  if (!value) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}, "La URL de imagen debe comenzar con https://.");

const imageIds = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}, z.array(identifier).max(10).optional()).refine(
  (value) => !value || new Set(value).size === value.length,
  "Una imagen solo puede aparecer una vez."
);

export function makeSlug(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").slice(0, 100).replace(/^-+|-+$/g, "");
}

const slug = z.preprocess(
  (value) => typeof value === "string" && !value.trim() ? undefined : value,
  z.string().trim().max(100).transform(makeSlug).pipe(z.string().min(1)).optional()
);

export const companyState = z.enum(["DRAFT", "PUBLISHED", "SUSPENDED"]);
export const serviceState = z.enum(["DRAFT", "PUBLISHED", "HIDDEN"]);

const coordinate = (limit, message) => z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const input = value.trim();
  if (!input) return null;
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(input) ? Number(input) : value;
}, z.number({ error: message }).min(-limit, message).max(limit, message).nullish());

function locationPair({ latitude, longitude }) {
  if (latitude === undefined || longitude === undefined) return latitude === longitude;
  if (latitude === null || longitude === null) return latitude === longitude;
  return true;
}

const locationMessage = "Introduce la latitud y la longitud juntas o deja ambos campos vacíos.";

const companyInput = z.object({
  name: z.string().trim().min(1).max(150),
  slug,
  description: z.string().trim().min(1).max(10000),
  whatsapp: optionalText(25).refine(
    (value) => !value || /^\+?[\d().\s-]+$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g, "")),
    "Introduce un número de WhatsApp válido."
  ),
  district: z.preprocess(
    (value) => typeof value === "string" && !value.trim() ? undefined : value,
    z.string().trim().min(1).max(100).optional()
  ),
  address: optionalText(250),
  google_maps_url: googleMapsUrl,
  latitude: coordinate(90, "La latitud debe estar entre -90 y 90."),
  longitude: coordinate(180, "La longitud debe estar entre -180 y 180."),
  logo: media,
  cover: media,
  keep_image_ids: imageIds,
  state: companyState.optional()
}).strict();

export const newCompany = companyInput.refine(locationPair, locationMessage);
export const companyPatch = companyInput.partial().refine(locationPair, locationMessage);

const price = z.preprocess((value) => {
  if (typeof value === "number") return String(value);
  if (typeof value === "string" && !value.trim()) return null;
  return value;
}, z.string().trim().regex(/^\d{1,8}(?:[.,]\d{1,2})?$/, "Introduce un precio de cero o más con hasta dos decimales.")
  .transform((value) => value.replace(",", ".")).nullable().optional());

export const newService = z.object({
  company_id: identifier,
  category_id: categoryId,
  title: z.string().trim().min(1).max(150),
  slug,
  description: z.string().trim().min(1).max(10000),
  price,
  keep_image_ids: imageIds,
  state: serviceState.optional()
}).strict();
