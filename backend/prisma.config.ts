import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { validatedDatabaseUrl } from './src/database-url.js';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node prisma/seed.js' },
  datasource: { url: process.env.DATABASE_URL && validatedDatabaseUrl(process.env.DATABASE_URL).href },
});
