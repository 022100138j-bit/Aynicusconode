import { Router } from 'express';
import { weather } from '../controllers/weather.js';

const routes = Router();
routes.get(['/weather', '/clima'], weather);

export default routes;
