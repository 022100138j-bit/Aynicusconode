import mariadb from 'mariadb';
import { prisma, legacyRoles } from '../src/core.js';

const tables = [
  ['categories', 'category'],
  ['subcategories', 'subcategory'],
  ['occasions', 'occasion'],
  ['users', 'user'],
  ['publications', 'publication'],
  ['publication_images', 'publicationImage'],
  ['publication_occasions', 'publicationOccasion'],
  ['favorites', 'favorite'],
  ['comments', 'comment'],
  ['reports', 'report'],
  ['interactions', 'interaction'],
];
const timestampFields = ['created_at', 'updated_at'];
function convertDate(value, zone) {
  if (value == null) return null;
  const date = new Date(String(value).replace(' ', 'T') + zone);
  if (Number.isNaN(date.getTime())) throw new Error('Encontré una fecha heredada no válida.');
  return date;
}

function transform(table, item, roleIds) {
  const row = { ...item };
  for (const field of timestampFields) {
    if (row[field] !== undefined) row[field] = convertDate(row[field], 'Z');
  }
  if (table === 'users') {
    row.role_id = roleIds[row.role];
    if (!row.role_id) throw new Error('Rol de usuario heredado desconocido.');
    delete row.role;
  }
  if (table === 'publications') {
    row.starts_at = convertDate(row.starts_at, '-05:00');
    row.ends_at = convertDate(row.ends_at, '-05:00');
  }
  if (table === 'categories' || table === 'subcategories') row.active = Boolean(Number(row.active));
  return row;
}

async function main() {
  if (!process.env.LEGACY_DATABASE_URL) throw new Error('Establece LEGACY_DATABASE_URL con una cuenta de solo lectura.');
  const source = new URL(process.env.LEGACY_DATABASE_URL);
  if (source.protocol !== 'mysql:' || source.pathname !== '/ayni_cusco_final') {
    throw new Error('El origen debe ser mysql://…/ayni_cusco_final.');
  }
  const connection = await mariadb.createConnection({
    host: source.hostname, port: Number(source.port || 3306), database: 'ayni_cusco_final',
    user: decodeURIComponent(source.username), password: decodeURIComponent(source.password),
    ...(source.searchParams.get('sslaccept') === 'strict' ? { ssl: true } : {}),
    dateStrings: true, decimalAsNumber: false, bigIntAsNumber: false,
  });

  const roles = await prisma.role.findMany();
  const roleIds = Object.fromEntries(roles.map((role) => [legacyRoles[role.code], role.id]));
  try {
    await connection.query("SET time_zone = '+00:00'");
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const counts = await prisma.$transaction(async (target) => {
      for (const [, model] of tables) {
        if (await target[model].count()) throw new Error('La base de destino ya contiene datos. Importa antes de cargar el catálogo inicial y crear cuentas.');
      }
      const imported = {};
      for (const [table, model] of tables) {
        const rows = await connection.query('SELECT * FROM ' + table);
        for (let offset = 0; offset < rows.length; offset += 250) {
          const data = rows.slice(offset, offset + 250).map((row) => transform(table, row, roleIds));
          await target[model].createMany({ data });
        }
        imported[table] = rows.length;
      }
      return imported;
    }, { isolationLevel: 'Serializable', timeout: 90000 });
    await connection.commit();
    console.table(counts);
  } finally {
    await connection.end();
  }
}

try {
  await main();
} catch (error) {
  console.error('Importación cancelada. ' + error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
