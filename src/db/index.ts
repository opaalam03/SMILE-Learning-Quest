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

export function isDatabaseConnectionError(err: unknown): boolean {
  if (!err) return false;
  const code = String((err as { code?: unknown })?.code || '');
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (
    [
      'ECONNREFUSED',
      'ENOTFOUND',
      'ETIMEDOUT',
      'ECONNRESET',
      'EPIPE',
      'EHOSTUNREACH',
      'ENETUNREACH',
      '57P01',
      '57P02',
      '57P03',
      '08000',
      '08001',
      '08003',
      '08004',
      '08006',
      '28P01',
      '3D000',
      '42P01',
    ].includes(code)
  ) {
    return true;
  }
  return (
    msg.includes('connection terminated') ||
    msg.includes('connection refused') ||
    msg.includes('econnrefused') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('enotfound') ||
    msg.includes('timeout exceeded') ||
    msg.includes('getaddrinfo') ||
    msg.includes('self-signed certificate') ||
    msg.includes('ssl') ||
    msg.includes('does not exist') ||
    msg.includes('password authentication failed') ||
    msg.includes('too many clients') ||
    msg.includes('remaining connection slots')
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
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      const code = (err as { code?: string })?.code || '';
      const isTransientIdleDrop =
        msg.includes('Connection terminated') ||
        msg.includes('ECONNRESET') ||
        msg.includes('EPIPE') ||
        code === '57P01' ||
        code === 'ECONNRESET';
      if (isTransientIdleDrop) {
        console.warn('SQL idle pool client recycled after remote close:', msg);
        return;
      }
      console.warn('SQL pool client error (client will be replaced):', msg);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
