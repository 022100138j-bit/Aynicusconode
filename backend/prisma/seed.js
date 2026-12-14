import { readFile } from 'node:fs/promises';
import { prisma } from '../src/core.js';

try {
  const catalog = await readFile(new URL('./catalog.sql', import.meta.url), 'utf8');
  const inserts = catalog.split(';').map((statement) => statement.trim()).filter(Boolean);
  await prisma.$transaction(inserts.map((statement) => prisma.$executeRawUnsafe(statement)));
  console.log('Catálogo inicial disponible.');
} finally {
  await prisma.$disconnect();
}
