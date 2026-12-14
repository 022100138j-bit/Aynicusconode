import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { appOrigin, prisma, HttpError, uploadsPath, ok } from './core.js';
import accounts from './routes/accounts.js';
import providerRequests from './routes/provider-requests.js';
import companies from './routes/companies.js';
import catalog from './routes/catalog-admin.js';
import publications from './routes/publications.js';
import integrations from './routes/integrations.js';

const app = express();
const webBuild = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
const production = process.env.NODE_ENV === 'production';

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
app.use('/api', accounts, providerRequests, publications, companies, catalog, integrations);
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

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error.name === 'ZodError') {
    const issue = error.issues[0];
    const custom = issue?.code === 'custom' || /^(La |Las |Introduce )/.test(issue?.message || '');
    return res.status(422).json({
      error: custom ? issue.message : (issue?.path?.length ? 'Revisa los datos del campo indicado.' : 'Revisa los datos enviados.'),
      ...(issue?.path?.length && { field: issue.path.join('.') }),
    });
  }
  const mapped = {
    P2002: [409, 'Ese valor ya está registrado.'],
    P2003: [409, 'El registro está en uso o falta un registro relacionado.'],
    P2025: [404, 'El registro no existe.'],
    P2034: [409, 'El registro cambió durante la operación. Vuelve a intentarlo.'],
    P1000: [503, 'Revisa las credenciales de la base de datos.'],
    P1001: [503, 'No se pudo conectar a la base de datos.'],
    LIMIT_FILE_SIZE: [413, 'Cada imagen admite hasta 5 MB.'],
    LIMIT_UNEXPECTED_FILE: [422, 'Hay una imagen inesperada o se superó el límite de imágenes.'],
  }[error.code];
  if (mapped) return res.status(mapped[0]).json({ error: mapped[1] });
  if (error.name === 'MulterError') return res.status(422).json({ error: 'El formulario supera el límite permitido.' });
  if (error.status === 404) return res.status(404).json({ error: 'Recurso no encontrado.' });
  if (error.status === 400 || error.status === 413) {
    return res.status(error.status).json({ error: 'El formato o el tamaño de la solicitud es inválido.' });
  }
  console.error(production ? error.name : error);
  return res.status(500).json({ error: 'No se pudo completar la solicitud.' });
});

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3001);
const server = app.listen(port, host, () => {
  console.log('Ayni Cusco API en http://' + host + ':' + port);
});

function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit();
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
