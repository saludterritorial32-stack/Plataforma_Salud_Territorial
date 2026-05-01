/**
 * runSeed.ts — Nuevo schema (Supabase / PostgreSQL)
 * Crea dependencias, super_usuario y usuarios con bcrypt.
 *
 * Uso:
 *   npx ts-node src/scripts/runSeed.ts [--reset]
 */

import path from 'path';
import fs from 'fs';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { Pool, PoolClient } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const DEFAULT_PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ClinicalSlate2024!';
const SALT_ROUNDS = 10;

// ─── Datos a sembrar ────────────────────────────────────────
const DEPENDENCIAS = [
  // ── Internas Secretaría de Salud ─────────────────────────
  'Vigilancia en Salud Pública',
  'Salud Mental Comunitaria',
  'Prevención de Violencias',
  'Sustancias Psicoactivas y Adicciones',
  // ── Entidades externas notificadas ───────────────────────
  'Policía Nacional',
  'IPS / Clínica',
  'EAPB / EPS',
  'Comisaría de Familia - Zona Norte',
  'Comisaría de Familia - Zona Sur',
  'Comisaría de Familia - Zona Oriente',
  'Comisaría de Familia - Zona Occidente',
  'Comisaría de Familia - Zona Centro',
  'Comisaría de Familia - Zona Rural',
  'Medicina Legal',
  'Fiscalía Seccional',
  'Secretaría de la Mujer',
];

const SUPER_USUARIO = {
  nombre: 'Administrador General',
  correo: 'superadmin@secretariasalud.gov.co',
  telefono: '6016001234',
};

// Usuarios internos: id_superusuario = idSuperusuario (acceso admin)
const USUARIOS_INTERNOS = [
  { nombre: 'Admin Secretaría de Salud', correo: 'admin@secretariasalud.gov.co', dependencia: 'Vigilancia en Salud Pública' },
  { nombre: 'Ana Salud Mental', correo: 'ana@secretariasalud.gov.co', dependencia: 'Salud Mental Comunitaria' },
  { nombre: 'Carlos Prevención', correo: 'carlos@secretariasalud.gov.co', dependencia: 'Prevención de Violencias' },
  { nombre: 'María Sustancias', correo: 'maria@secretariasalud.gov.co', dependencia: 'Sustancias Psicoactivas y Adicciones' },
];

// Usuarios entidades externas: id_superusuario = null (sin acceso admin)
const USUARIOS_EXTERNOS = [
  { nombre: 'Policía Nacional', correo: 'policia@notificaciones.gov.co', dependencia: 'Policía Nacional' },
  { nombre: 'IPS Centro Médico Municipal', correo: 'ips@centromedico.gov.co', dependencia: 'IPS / Clínica' },
  { nombre: 'EAPB Salud Total', correo: 'eapb@saludtotal.com.co', dependencia: 'EAPB / EPS' },
  { nombre: 'Comisaría Zona Norte', correo: 'comisaria.norte@alcaldia.gov.co', dependencia: 'Comisaría de Familia - Zona Norte' },
  { nombre: 'Comisaría Zona Sur', correo: 'comisaria.sur@alcaldia.gov.co', dependencia: 'Comisaría de Familia - Zona Sur' },
  { nombre: 'Comisaría Zona Oriente', correo: 'comisaria.oriente@alcaldia.gov.co', dependencia: 'Comisaría de Familia - Zona Oriente' },
  { nombre: 'Comisaría Zona Occidente', correo: 'comisaria.occidente@alcaldia.gov.co', dependencia: 'Comisaría de Familia - Zona Occidente' },
  { nombre: 'Comisaría Zona Centro', correo: 'comisaria.centro@alcaldia.gov.co', dependencia: 'Comisaría de Familia - Zona Centro' },
  { nombre: 'Comisaría Zona Rural', correo: 'comisaria.rural@alcaldia.gov.co', dependencia: 'Comisaría de Familia - Zona Rural' },
  { nombre: 'Medicina Legal', correo: 'medicinalegal@notificaciones.gov.co', dependencia: 'Medicina Legal' },
  { nombre: 'Fiscalía Seccional', correo: 'fiscalia@notificaciones.gov.co', dependencia: 'Fiscalía Seccional' },
  { nombre: 'Secretaría de la Mujer', correo: 'secretariamujer@alcaldia.gov.co', dependencia: 'Secretaría de la Mujer' },
];


// ─── Helpers ─────────────────────────────────────────────────
function readSql(filename: string): string {
  const filepath = path.resolve(__dirname, '../../', filename);
  if (!fs.existsSync(filepath)) throw new Error(`SQL no encontrado: ${filepath}`);
  return fs.readFileSync(filepath, 'utf-8');
}

async function dropAll(client: PoolClient): Promise<void> {
  console.log('⚠  [reset] Eliminando tablas...');
  await client.query(`
    DROP TABLE IF EXISTS
      agresor, acudiente, caso, usuario,
      persona, dependencia, super_usuario
    CASCADE;
    DROP TYPE IF EXISTS
      tipo_documento, sexo_tipo, estado_persona
    CASCADE;
    DROP FUNCTION IF EXISTS generar_codigo_caso() CASCADE;
    DROP FUNCTION IF EXISTS update_updated_at() CASCADE;
  `);
  console.log('✓  Tablas eliminadas');
}

// ─── Main ─────────────────────────────────────────────────────
async function main(): Promise<void> {
  const shouldReset = process.argv.includes('--reset');
  const client: PoolClient = await pool.connect();

  try {
    await client.query('BEGIN');

    if (shouldReset) await dropAll(client);

    // 1. Schema
    console.log('📐 Aplicando schema.sql...');
    const schema = readSql('schema.sql');
    await client.query(schema);
    console.log('✓  Schema aplicado');

    // 2. Dependencias
    console.log('🏢 Insertando dependencias...');
    for (const dep of DEPENDENCIAS) {
      await client.query(
        `INSERT INTO public.dependencia (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING`,
        [dep]
      );
    }
    console.log(`✓  ${DEPENDENCIAS.length} dependencias`);

    // 3. Super usuario
    console.log('👑 Insertando super_usuario...');
    await client.query(
      `INSERT INTO public.super_usuario (nombre, correo, telefono)
       VALUES ($1, $2, $3) ON CONFLICT (correo) DO NOTHING`,
      [SUPER_USUARIO.nombre, SUPER_USUARIO.correo, SUPER_USUARIO.telefono]
    );
    const superRow = await client.query<{ id: number }>(
      `SELECT id FROM public.super_usuario WHERE correo = $1`,
      [SUPER_USUARIO.correo]
    );
    const idSuperusuario = superRow.rows[0].id;
    console.log('✓  Super usuario');

    // 4. Usuarios con bcrypt
    console.log(`🔐 Hasheando contraseña (rounds=${SALT_ROUNDS})...`);
    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, SALT_ROUNDS);
    console.log('✓  Hash generado');

    // ── Usuarios internos (con acceso admin) ──────────────────
    console.log('👤 Insertando usuarios internos...');
    for (const u of USUARIOS_INTERNOS) {
      const depRow = await client.query<{ id: number }>(
        `SELECT id FROM public.dependencia WHERE nombre = $1`,
        [u.dependencia]
      );
      if (!depRow.rowCount) {
        console.warn(`  ⚠ Dependencia no encontrada: ${u.dependencia}`);
        continue;
      }
      await client.query(
        `INSERT INTO public.usuario (nombre, correo, password_hash, id_dependencia, id_superusuario)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (correo) DO NOTHING`,
        [u.nombre, u.correo, passwordHash, depRow.rows[0].id, idSuperusuario]
      );
      console.log(`  ✓  ${u.nombre} <${u.correo}> [ADMIN]`);
    }

    // ── Usuarios entidades externas (sin acceso admin) ────────
    console.log('🏢 Insertando usuarios de entidades externas...');
    for (const u of USUARIOS_EXTERNOS) {
      const depRow = await client.query<{ id: number }>(
        `SELECT id FROM public.dependencia WHERE nombre = $1`,
        [u.dependencia]
      );
      if (!depRow.rowCount) {
        console.warn(`  ⚠ Dependencia no encontrada: ${u.dependencia}`);
        continue;
      }
      await client.query(
        `INSERT INTO public.usuario (nombre, correo, password_hash, id_dependencia, id_superusuario)
         VALUES ($1, $2, $3, $4, NULL) ON CONFLICT (correo) DO NOTHING`,
        [u.nombre, u.correo, passwordHash, depRow.rows[0].id]
      );
      console.log(`  ✓  ${u.nombre} <${u.correo}> [ENTIDAD EXTERNA]`);
    }


    await client.query('COMMIT');
    console.log('\n🎉 Seed completado exitosamente.');
    console.log(`\n⚠  Contraseña por defecto: "${DEFAULT_PASSWORD}"`);

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('\n❌ Error — ROLLBACK:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
