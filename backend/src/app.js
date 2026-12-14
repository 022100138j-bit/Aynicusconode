import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { appOrigin, prisma, HttpError, uploadsPath, ok } from './core.js';
import routes from './routes/index.js';
import { errorMiddleware } from './middlewares/error.middleware.js';

const app = express();
const webBuild = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));

app.disable('x-powered-by');
app.set('json replacer', (key, value) => typeof value === 'bigint' ? value.toString() : value);
app.use(helmet({
  strictTransportSecurity: appOrigin.startsWith('https:'),
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  contentSecurityPolicy: {
    directives: {
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      frameSrc: ['https://www.openstreetmap.org'],
      connectSrc: ["'self'", 'https://nominatim.openstreetmap.org', 'https://tiles.openfreemap.org'],
      workerSrc: ["'self'"],
      upgradeInsecureRequests: appOrigin.startsWith('https:') ? [] : null,
    },
  },
}));
app.use(cookieParser());
app.use('/api', cors({ origin: (origin, done) => done(null, origin === appOrigin), credentials: true }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 360, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Vuelve a intentar en un minuto.' } }));
app.use('/api', (req, res, next) => {
  const origin = req.get('Origin');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    && ((origin && origin !== appOrigin) || req.get('Sec-Fetch-Site') === 'cross-site')) {
    throw new HttpError(403, 'Origen de la solicitud no permitido.');
  }
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api', express.json({ limit: '48kb' }));
app.get(['/api/health', '/api/salud'], async (req, res) => {
  await prisma.$queryRawUnsafe('SELECT 1');
  ok(res, { status: 'ok', database: 'available' });
});
app.use('/api', routes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta de API no encontrada.' }));
app.use('/uploads', express.static(uploadsPath, { index: false, dotfiles: 'deny', maxAge: '1h', fallthrough: false }));

if (existsSync(join(webBuild, 'index.html'))) {
  app.use(express.static(webBuild, { index: false, dotfiles: 'deny' }));
  app.get('/{*path}', (req, res) => {
    if (!req.accepts('html') || (!req.get('Accept')?.includes('text/html') && /\.[^/]+$/.test(req.path))) {
      throw new HttpError(404, 'Recurso no encontrado.');
    }
    res.sendFile(join(webBuild, 'index.html'));
  });
}

app.use(errorMiddleware);

export default app;
