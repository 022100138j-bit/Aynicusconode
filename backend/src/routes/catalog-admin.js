import { Router } from 'express';
import { auth, requireRole, upload } from '../core.js';
import * as controller from '../controllers/catalog-admin.js';

const routes = Router();
const saveCategory = controller.saveTaxonomy(false);
const saveSubcategory = controller.saveTaxonomy(true);

routes.get(['/categories', '/categorias'], controller.categories);
routes.get(['/occasions', '/ocasiones'], controller.occasions);

routes.use('/admin', auth, requireRole('administrador'));
routes.get('/admin/summary', controller.summary);
routes.get('/admin/users', controller.users);
routes.patch('/admin/users/:id', controller.updateUser);
routes.get('/admin/publications', controller.archivedPublications);
routes.get('/admin/reports', controller.reports);
routes.patch('/admin/reports/:id', controller.updateReport);
routes.get('/admin/categories', controller.adminCategories);
routes.post('/admin/categories', upload.single('image'), saveCategory);
routes.patch('/admin/categories/:id', upload.single('image'), saveCategory);
routes.delete('/admin/categories/:id', controller.deleteTaxonomy(false));
routes.post('/admin/subcategories', saveSubcategory);
routes.patch('/admin/subcategories/:id', saveSubcategory);
routes.delete('/admin/subcategories/:id', controller.deleteTaxonomy(true));

export default routes;
