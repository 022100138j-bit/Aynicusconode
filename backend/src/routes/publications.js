import { Router } from 'express';
import { publicCatalog, publicProvider } from '../controllers/public-catalog.js';

const routes = Router();
routes.get(['/publications', '/servicios'], publicCatalog);
routes.get(['/users/:id', '/usuarios/:id/perfil'], publicProvider);

export default routes;
