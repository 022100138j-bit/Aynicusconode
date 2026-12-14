import { z } from 'zod';
import { bigint, ok } from '../core.js';
import * as service from '../services/provider-requests.js';

const queryInput = z.object({
  state: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'all']).default('PENDING'),
  q: z.string().trim().max(150).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const decisionInput = z.object({
  state: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().trim().max(500).nullable().optional(),
}).strict();

export async function latestRequest(req, res) {
  return ok(res, await service.latestRequest(req.user.id));
}

export async function submitRequest(req, res) {
  const { request, created } = await service.submitRequest(req.user.id);
  return ok(res, request, created ? 201 : 200);
}

export async function listRequests(req, res) {
  return res.json(await service.listRequests(queryInput.parse(req.query)));
}

export async function reviewRequest(req, res) {
  const id = bigint(req.params.id);
  return ok(res, await service.reviewRequest(id, req.user.id, decisionInput.parse(req.body ?? {})));
}
