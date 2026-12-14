import { z } from "zod";
import { bigint, HttpError, ok } from "../core.js";
import { companyPatch, companyState, newCompany, newService, serviceState } from "../validators/company-input.js";
import * as management from "../services/company-management.js";

const servicePatch = newService.partial();
const companyModeration = z.object({ state: companyState }).strict();
const serviceModeration = z.object({ state: serviceState }).strict();

function moderationInput(req, schema) {
  const data = schema.parse(req.body ?? {});
  if (Object.keys(req.files ?? {}).length) {
    throw new HttpError(403, "La moderación solo puede modificar el estado.");
  }
  return data;
}

export async function companies(req, res) {
  return ok(res, await management.listCompanies(req.query, req.user));
}

export async function company(req, res) {
  return ok(res, await management.getCompany(bigint(req.params.id), req.query.view, req.user));
}

export async function microsite(req, res) {
  return ok(res, await management.getMicrosite(req.params.slug, req.user));
}

export async function createCompany(req, res) {
  const data = newCompany.parse(req.body ?? {});
  return ok(res, await management.createCompany(req.user.id, data, req.files), 201);
}

export async function updateCompany(req, res) {
  const id = bigint(req.params.id);
  if (req.user.role === "administrador") {
    return ok(res, await management.moderateCompany(id, moderationInput(req, companyModeration)));
  }
  const data = companyPatch.parse(req.body ?? {});
  return ok(res, await management.updateCompany(id, req.user.id, data, req.files));
}

export async function deleteCompany(req, res) {
  await management.deleteCompany(bigint(req.params.id), req.user.id);
  return res.status(204).end();
}

export async function services(req, res) {
  return ok(res, await management.listServices(req.query, req.user));
}

export async function service(req, res) {
  return ok(res, await management.getService(bigint(req.params.id), req.query.view, req.user));
}

export async function createService(req, res) {
  const data = newService.parse(req.body ?? {});
  return ok(res, await management.createService(req.user.id, data, req.files), 201);
}

export async function updateService(req, res) {
  const id = bigint(req.params.id);
  if (req.user.role === "administrador") {
    return ok(res, await management.moderateService(id, moderationInput(req, serviceModeration)));
  }
  const data = servicePatch.parse(req.body ?? {});
  return ok(res, await management.updateService(id, req.user.id, data, req.files));
}

export async function deleteService(req, res) {
  await management.deleteService(bigint(req.params.id), req.user.id);
  return res.status(204).end();
}
