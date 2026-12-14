import { bigint, HttpError, integer, ok } from '../core.js';
import * as service from '../services/catalog-admin.js';

export async function categories(req, res) {
  if (req.query.kind && req.query.kind !== 'service') throw new HttpError(404, 'Categoría no disponible.');
  return ok(res, await service.listCategories());
}

export async function occasions(_req, res) {
  return ok(res, await service.listOccasions());
}

export async function summary(_req, res) {
  return ok(res, await service.summarize());
}

export async function users(_req, res) {
  return ok(res, await service.listUsers());
}

export async function updateUser(req, res) {
  return ok(res, await service.updateUser(bigint(req.params.id), req.user.id, req.body));
}

export async function archivedPublications(_req, res) {
  return ok(res, await service.listArchivedPublications());
}

export async function reports(_req, res) {
  return ok(res, await service.listReports());
}

export async function updateReport(req, res) {
  return ok(res, await service.updateReport(bigint(req.params.id), req.body?.state));
}

export async function adminCategories(_req, res) {
  return ok(res, await service.listAdminCategories());
}

export function saveTaxonomy(child) {
  return async (req, res) => {
    const id = req.params.id ? integer(req.params.id) : undefined;
    const row = await service.saveTaxonomy(child, id, req.body ?? {}, req.file);
    return ok(res, row, id ? 200 : 201);
  };
}

export function deleteTaxonomy(child) {
  return async (req, res) => {
    await service.deleteTaxonomy(child, integer(req.params.id));
    return res.status(204).end();
  };
}
