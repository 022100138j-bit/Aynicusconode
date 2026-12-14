import { Router } from 'express';
import accounts from './accounts.js';
import providerRequests from './provider-requests.js';
import companies from './companies.js';
import catalog from './catalog-admin.js';
import publications from './publications.js';
import integrations from './integrations.js';

const routes = Router();
routes.use(accounts, providerRequests, publications, companies, catalog, integrations);

export default routes;
