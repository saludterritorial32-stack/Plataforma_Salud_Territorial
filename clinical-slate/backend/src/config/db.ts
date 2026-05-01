/**
 * config/db.ts
 * Pool de conexiones PostgreSQL — Supabase
 * Siempre usa DATABASE_URL (con SSL) independiente del entorno.
 */

import path from 'path';
import dotenv from 'dotenv';
import { Pool, PoolClient, PoolConfig } from 'pg';

// Cargar .env ANTES de crear el Pool (se instancia a nivel de módulo)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const poolConfig: PoolConfig = {
  connectionString:        process.env.DATABASE_URL,
  max:                     10,
  idleTimeoutMillis:       30_000,
  connectionTimeoutMillis: 10_000,
  ssl: { rejectUnauthorized: false }, // necesario para Supabase
};

export const pool = new Pool(poolConfig);

pool.on('error', (err: Error) => {
  console.error('[DB] Error inesperado en cliente inactivo:', err.message);
});

// ─── Helper: múltiples filas ──────────────────────────────────
export async function query<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const res = await pool.query(text, params as unknown[]);
  return res.rows as T[];
}

// ─── Helper: una sola fila ────────────────────────────────────
export async function querySingle<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

// ─── Verificar conexión al arranque ──────────────────────────
export async function testConnection(): Promise<void> {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const result = await client.query<{ now: string }>('SELECT NOW() AS now');
    console.log('[DB] Conexión a Supabase establecida —', result.rows[0].now);
  } catch (err) {
    console.error('[DB] Error al conectar con Supabase:', err);
    throw err;
  } finally {
    client?.release();
  }
}

// ─── Auto-migración: crea tablas nuevas si no existen ────────
export async function runMigrations(): Promise<void> {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();

    await client.query(`
      CREATE TABLE IF NOT EXISTS public.seguimiento (
        id               SERIAL PRIMARY KEY,
        id_caso          INTEGER REFERENCES public.caso(id) ON DELETE CASCADE,
        tipo_seguimiento VARCHAR(100) NOT NULL,
        descripcion      TEXT         NOT NULL,
        resultado        TEXT,
        proxima_cita     DATE,
        id_usuario       INTEGER REFERENCES public.usuario(id),
        created_at       TIMESTAMPTZ  DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS public.atencion (
        id                 SERIAL PRIMARY KEY,
        id_caso            INTEGER REFERENCES public.caso(id) ON DELETE CASCADE,
        tipo_atencion      VARCHAR(100)  NOT NULL,
        diagnostico_cie10  VARCHAR(20),
        descripcion        TEXT          NOT NULL,
        medico_responsable VARCHAR(100),
        remision_a         VARCHAR(100),
        id_usuario         INTEGER REFERENCES public.usuario(id),
        created_at         TIMESTAMPTZ   DEFAULT NOW()
      );
    `);

    console.log('[DB] Migraciones ejecutadas correctamente');
  } catch (err) {
    console.error('[DB] Error durante migraciones:', err);
    // No lanzar — permite arrancar aunque la migración falle
  } finally {
    client?.release();
  }
}
