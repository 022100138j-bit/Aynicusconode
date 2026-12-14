import app from './app.js';
import { prisma } from './config/prisma.js';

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
