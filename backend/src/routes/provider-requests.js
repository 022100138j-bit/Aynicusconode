import { Router } from 'express';
import { auth, requireRole } from '../core.js';
import * as controller from '../controllers/provider-requests.js';

const routes = Router();
const administrator = requireRole('administrador');

routes.get('/me/provider-request', auth, controller.latestRequest);
routes.post(['/me/provider-request', '/me/upgrade', '/usuarios/organizador'], auth, controller.submitRequest);
routes.get('/admin/provider-requests', auth, administrator, controller.listRequests);
routes.patch('/admin/provider-requests/:id', auth, administrator, controller.reviewRequest);

export default routes;
