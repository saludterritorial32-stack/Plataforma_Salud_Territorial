/**
 * config/db.ts
 * ─────────────────────────────────────────────────────────────
 * Pool de conexiones PostgreSQL con:
 * - SSL automático en producción (rejectUnauthorized: false para
 *   compatibilidad con RDS, Cloud SQL, Supabase, Railway, Render)
 * - Helpers query<T> y querySingle<T> tipados
 * - Reconexión automática vía pool.on('error')
 * ─────────────────────────────────────────────────────────────
 */

import path from 'path';
import dotenv from 'dotenv';
import { Pool, PoolClient, PoolConfig } from 'pg';

// Cargar .env ANTES de que el Pool sea instanciado
// (el Pool se crea a nivel de módulo, por eso dotenv debe ir aquí)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });


const isProduction = process.env.NODE_ENV === 'production';

// En producción: DATABASE_URL completa (Supabase, Railway, Render, RDS…)
// En desarrollo:  variables individuales DB_HOST/PORT/NAME/USER/PASSWORD
const poolConfig: PoolConfig = isProduction
  ? {
      connectionString:      process.env.DATABASE_URL,
      max:                   20,
      idleTimeoutMillis:     30_000,
      connectionTimeoutMillis: 5_000,
      ssl: { rejectUnauthorized: false },
    }
  : {
      host:     process.env.DB_HOST     ?? 'localhost',
      port:     Number(process.env.DB_PORT ?? 5432),
      database: process.env.DB_NAME     ?? 'clinical_slate',
      user:     process.env.DB_USER     ?? 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      max:                   20,
      idleTimeoutMillis:     30_000,
      connectionTimeoutMillis: 5_000,
      ssl: false,
    };


export const pool = new Pool(poolConfig);

pool.on('connect', () => {
  if (!isProduction) {
    console.log('[DB] Nueva conexión al pool PostgreSQL');
  }
});

pool.on('error', (err: Error) => {
  console.error('[DB] Error inesperado en cliente inactivo:', err.message);
  // No terminar el proceso — el pool se recupera automáticamente
});

// ─── Helper genérico: múltiples filas ────────────────────────
export async function query<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const start = Date.now();
  const res = await pool.query(text, params as unknown[]);
  const duration = Date.now() - start;

  if (process.env.NODE_ENV === 'development') {
    console.log('[DB]', {
      sql:      text.replace(/\s+/g, ' ').slice(0, 100),
      duration: `${duration}ms`,
      rows:     res.rowCount,
    });
  }

  return res.rows as T[];
}

// ─── Helper genérico: una sola fila ──────────────────────────
export async function querySingle<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

// ─── Verificar conexión al arranque ─────────────────────────
export async function testConnection(): Promise<void> {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const result = await client.query<{ now: string }>('SELECT NOW() AS now');
    console.log('[DB] Conexión a PostgreSQL establecida —', result.rows[0].now);
  } catch (err) {
    console.error('[DB] Error al conectar con PostgreSQL:', err);
    throw err;
  } finally {
    client?.release();
  }
}
