import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/client.ts';
import { validatedDatabaseUrl } from '../database-url.js';

const dbUrl = validatedDatabaseUrl(process.env.DATABASE_URL);
export const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: dbUrl.hostname,
    port: Number(dbUrl.port || 3306),
    user: decodeURIComponent(dbUrl.username),
    password: decodeURIComponent(dbUrl.password),
    database: dbUrl.pathname.slice(1),
    timezone: 'Z',
    connectionLimit: 8,
    ...(dbUrl.searchParams.get('sslaccept') === 'strict' ? { ssl: true } : {}),
  }),
});
