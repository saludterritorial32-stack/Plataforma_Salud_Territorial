/**
 * runSeed.ts
 * ─────────────────────────────────────────────────────────────
 * Ejecuta schema.sql + seed.sql contra la base de datos y luego
 * inserta los usuarios con contraseñas hasheadas con bcrypt.
 *
 * Uso:
 *   npx ts-node src/scripts/runSeed.ts [--reset]
 *
 * Flags:
 *   --reset   Elimina y recrea todas las tablas antes de seed.
 *             ⚠ DESTRUYE TODOS LOS DATOS. Solo para desarrollo.
 * ─────────────────────────────────────────────────────────────
 */

import path from 'path';
import fs   from 'fs';
import bcrypt from 'bcryptjs';
import { Pool, PoolClient } from 'pg';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// ─── Conexión directa (sin pool compartido) ──────────────────
const pool = new Pool({
  host:     process.env.DB_HOST     ?? 'localhost',
  port:     Number(process.env.DB_PORT ?? 5432),
  database: process.env.DB_NAME     ?? 'clinical_slate',
  user:     process.env.DB_USER     ?? 'postgres',
  password: process.env.DB_PASSWORD ?? '',
  ssl:      process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

// ─── Contraseña por defecto ───────────────────────────────────
const DEFAULT_PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ClinicalSlate2024!';
const SALT_ROUNDS      = 12;

// ─── Usuarios a crear ────────────────────────────────────────
// id_entidad se resuelve buscando por correo en la tabla entidad.
interface UsuarioSeed {
  nombre: string;
  correo: string; // debe coincidir con correo insertado en entidad
}

const USUARIOS: UsuarioSeed[] = [
  { nombre: 'Admin Secretaría de Salud',   correo: 'admin@secretariasalud.gov.co'       },
  { nombre: 'Policía Nacional',            correo: 'policia@notificaciones.gov.co'       },
  { nombre: 'IPS Centro Médico Municipal', correo: 'ips@centromedico.gov.co'             },
  { nombre: 'EAPB Salud Total',            correo: 'notificaciones@saludtotal.com.co'    },
  { nombre: 'Medicina Legal',              correo: 'medicinalegal@notificaciones.gov.co' },
  { nombre: 'Inspección de Policía',       correo: 'inspeccion@alcaldia.gov.co'          },
  { nombre: 'Comisaría Zona Norte',        correo: 'comisaria.norte@alcaldia.gov.co'     },
  { nombre: 'Comisaría Zona Sur',          correo: 'comisaria.sur@alcaldia.gov.co'       },
  { nombre: 'Comisaría Zona Oriente',      correo: 'comisaria.oriente@alcaldia.gov.co'   },
  { nombre: 'Comisaría Zona Occidente',    correo: 'comisaria.occidente@alcaldia.gov.co' },
  { nombre: 'Comisaría Zona Centro',       correo: 'comisaria.centro@alcaldia.gov.co'    },
  { nombre: 'Comisaría Zona Rural',        correo: 'comisaria.rural@alcaldia.gov.co'     },
  { nombre: 'Fiscalía Seccional',          correo: 'fiscalia@notificaciones.gov.co'      },
  { nombre: 'Secretaría de la Mujer',      correo: 'secretariamujer@alcaldia.gov.co'     },
];

// ─── Helpers ─────────────────────────────────────────────────
function readSql(filename: string): string {
  const filepath = path.resolve(__dirname, '../../', filename);
  if (!fs.existsSync(filepath)) {
    throw new Error(`Archivo SQL no encontrado: ${filepath}`);
  }
  return fs.readFileSync(filepath, 'utf-8');
}

async function dropAllTables(client: PoolClient): Promise<void> {
  console.log('⚠  [reset] Eliminando tablas existentes...');
  await client.query(`
    DROP TABLE IF EXISTS
      seguimiento, notificacion, atencion_salud,
      suicidio, sustancias, violencia,
      agresor, acudiente,
      caso, persona, dependencia, usuario, entidad
    CASCADE;

    DROP TYPE IF EXISTS
      tipo_documento_enum, sexo_enum, estado_caso_enum,
      tipo_evento_enum, rol_entidad_enum,
      estado_notificacion_enum, sector_ciudad_enum
    CASCADE;
  `);
  console.log('✓  [reset] Tablas y tipos eliminados');
}

// ─── Main ─────────────────────────────────────────────────────
async function main(): Promise<void> {
  const shouldReset = process.argv.includes('--reset');
  const client: PoolClient = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Opcional: limpiar todo
    if (shouldReset) {
      await dropAllTables(client);
    }

    // 2. Aplicar schema.sql
    console.log('📐 Aplicando schema.sql...');
    const schemaSql = readSql('schema.sql');
    await client.query(schemaSql);
    console.log('✓  schema.sql aplicado');

    // 3. Ejecutar seed.sql (entidades y dependencias)
    //    Filtramos líneas de comentarios para dejar solo SQL ejecutable.
    console.log('🌱 Insertando entidades y dependencias...');
    const rawSeed = readSql('seed.sql');
    const executableLines = rawSeed
      .split('\n')
      .filter(line => !line.trim().startsWith('--'))
      .join('\n')
      .trim();

    if (executableLines) {
      await client.query(executableLines);
    }
    console.log('✓  Entidades y dependencias insertadas');

    // 4. Hashear la contraseña por defecto una sola vez
    console.log(`🔐 Hasheando contraseña con bcrypt (rounds=${SALT_ROUNDS})…`);
    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, SALT_ROUNDS);
    console.log('✓  Hash generado');

    // 5. Insertar usuarios resolviendo id_entidad por correo
    console.log('👤 Insertando usuarios...');
    let insertedCount = 0;

    for (const u of USUARIOS) {
      const entidadResult = await client.query<{ id: number }>(
        `SELECT id FROM entidad WHERE correo = $1`,
        [u.correo]
      );

      if (entidadResult.rowCount === 0) {
        console.warn(`  ⚠ Entidad no encontrada para "${u.correo}" — omitiendo usuario "${u.nombre}"`);
        continue;
      }

      const idEntidad = entidadResult.rows[0].id;

      await client.query(
        `INSERT INTO usuario (nombre, correo, password_hash, id_entidad)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (correo) DO NOTHING`,
        [u.nombre, u.correo, passwordHash, idEntidad]
      );

      insertedCount++;
      console.log(`  ✓  ${u.nombre}`);
    }

    console.log(`✓  ${insertedCount}/${USUARIOS.length} usuarios insertados`);

    await client.query('COMMIT');
    console.log('\n🎉 Seed completado exitosamente.');
    console.log(`\n⚠  AVISO DE SEGURIDAD:`);
    console.log(`   Contraseña por defecto: "${DEFAULT_PASSWORD}"`);
    console.log(`   Cambiar INMEDIATAMENTE en producción.`);

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('\n❌ Error durante el seed — ROLLBACK ejecutado:');
    console.error(err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
