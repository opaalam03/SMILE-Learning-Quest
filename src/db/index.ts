import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function hasSqlConfig(): boolean {
  return Boolean(
    (process.env.SQL_HOST && process.env.SQL_HOST.trim()) ||
      (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) ||
      (process.env.POSTGRES_URL && process.env.POSTGRES_URL.trim()),
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    const isRemoteConnStr = Boolean(connStr && !/localhost|127\.0\.0\.1/.test(connStr));

    global._postgresPool = new Pool({
      ...(process.env.SQL_HOST
        ? {
            host: process.env.SQL_HOST,
            user: process.env.SQL_USER,
            password: process.env.SQL_PASSWORD,
            database: process.env.SQL_DB_NAME,
          }
        : {
            connectionString: connStr || 'postgres://localhost:5432/postgres',
            ...(isRemoteConnStr && process.env.PGSSLMODE !== 'disable'
              ? { ssl: { rejectUnauthorized: false } }
              : {}),
          }),
      max: 10,
      connectionTimeoutMillis: 8000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
