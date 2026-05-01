/**
 * routes/casos.ts
 * Flujo multi-paso para registro y gestión de casos.
 * Solo secretaria_salud puede crear y modificar casos.
 */

import { Router, Request, Response } from 'express';
import { query, querySingle }         from '../config/db';
import { authenticateToken }          from '../middleware/auth';
import { requireAdmin, requireRol, ROL } from '../middleware/roles';
import { cifrar, descifrar }           from '../services/encryptionService';
import { procesarNotificacionesCaso, DatosNotificacion } from '../services/notificacionService';

const router = Router();
router.use(authenticateToken);

// ════════════════════════════════════════════════════════════════
// GET /api/casos — Lista paginada (solo secretaria_salud)
// ════════════════════════════════════════════════════════════════
router.get('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const {
      estado, tipo_evento, fecha_desde, fecha_hasta,
      buscar, page = '1', limit = '20',
    } = req.query;

    const pageNum  = Math.max(1, parseInt(page as string));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string)));
    const offset   = (pageNum - 1) * limitNum;

    const params: unknown[]   = [];
    const conditions: string[] = [];

    if (estado)      { params.push(estado);      conditions.push(`c.estado = $${params.length}`); }
    if (tipo_evento) { params.push(tipo_evento);  conditions.push(`c.tipo_evento = $${params.length}`); }
    if (fecha_desde) { params.push(fecha_desde);  conditions.push(`c.fecha_registro >= $${params.length}`); }
    if (fecha_hasta) { params.push(fecha_hasta);  conditions.push(`c.fecha_registro <= $${params.length}::date + 1`); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    // Total para paginación
    const totalRow = await querySingle<{ total: string }>(
      `SELECT COUNT(*) AS total FROM caso c ${where}`,
      params
    );

    params.push(limitNum, offset);
    const rows = await query<any>(
      `SELECT c.id, c.codigo, c.nombre, c.tipo_evento, c.estado,
              c.sector_ciudad, c.ciudad, c.fecha_registro,
              c.finalizado,
              u.nombre AS registrado_por,
              -- Notificaciones pendientes asociadas al caso
              (SELECT COUNT(*) FROM notificacion n
               WHERE n.id_caso = c.id AND n.estado = 'pendiente') AS notif_pendientes
       FROM   caso c
       LEFT JOIN usuario u ON u.id = c.id_usuario
       ${where}
       ORDER BY c.fecha_registro DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return res.json({
      data:  rows,
      meta: {
        total:  parseInt(totalRow?.total ?? '0'),
        page:   pageNum,
        limit:  limitNum,
        pages:  Math.ceil(parseInt(totalRow?.total ?? '0') / limitNum),
      },
    });
  } catch (err) {
    console.error('[Casos] GET /:', err);
    return res.status(500).json({ error: 'Error al listar casos' });
  }
});

// ════════════════════════════════════════════════════════════════
// GET /api/casos/:id — Detalle completo
// ════════════════════════════════════════════════════════════════
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // Control de acceso: admin ve todo; otras entidades solo si tienen notif del caso
    const user = req.user!;
    if (user.rol_entidad !== ROL.SECRETARIA_SALUD) {
      const tieneAcceso = await querySingle<{ id: number }>(
        `SELECT id FROM notificacion WHERE id_caso = $1 AND id_entidad = $2 LIMIT 1`,
        [id, user.id_entidad]
      );
      if (!tieneAcceso) {
        return res.status(403).json({ error: 'Sin acceso a este caso' });
      }
    }

    const caso = await querySingle<any>(
      `SELECT c.*, u.nombre AS registrado_por, d.nombre AS dependencia
       FROM   caso c
       LEFT JOIN usuario    u ON u.id = c.id_usuario
       LEFT JOIN dependencia d ON d.id = c.id_dependencia
       WHERE  c.id = $1`,
      [id]
    );
    if (!caso) return res.status(404).json({ error: 'Caso no encontrado' });

    // Persona (con descifrado AES-256-GCM)
    let persona: any = null;
    if (caso.id_persona) {
      persona = await querySingle<any>(
        `SELECT * FROM persona WHERE id = $1`,
        [caso.id_persona]
      );
      if (persona?.nombre_cifrado) {
        persona.nombre = descifrar(persona.nombre_cifrado);
        delete persona.nombre_cifrado;
      }
      if (persona?.numero_documento_cifrado) {
        persona.numero_documento = descifrar(persona.numero_documento_cifrado);
        delete persona.numero_documento_cifrado;
      }
    }

    // Acudiente, agresor
    const [acudientes, agresores, violencia, sustancias, suicidio,
           atenciones, notificaciones, seguimientos] = await Promise.all([
      query(`SELECT * FROM acudiente WHERE id_caso = $1`, [id]),
      query(`SELECT * FROM agresor   WHERE id_caso = $1`, [id]),
      querySingle(`SELECT * FROM violencia  WHERE id_caso = $1`, [id]),
      querySingle(`SELECT * FROM sustancias WHERE id_caso = $1`, [id]),
      querySingle(`SELECT * FROM suicidio   WHERE id_caso = $1`, [id]),
      query(
        `SELECT a.*, u.nombre AS registrado_por FROM atencion_salud a
         LEFT JOIN usuario u ON u.id = a.id_usuario WHERE a.id_caso = $1 ORDER BY a.fecha_atencion DESC`,
        [id]
      ),
      query(
        `SELECT n.*, e.nombre AS entidad_nombre, e.rol AS entidad_rol,
                u.nombre AS confirmado_por
         FROM notificacion n
         JOIN entidad e ON e.id = n.id_entidad
         LEFT JOIN usuario u ON u.id = n.id_usuario_confirma
         WHERE n.id_caso = $1 ORDER BY n.fecha_generacion DESC`,
        [id]
      ),
      query(
        `SELECT s.*, u.nombre AS registrado_por FROM seguimiento s
         JOIN usuario u ON u.id = s.id_usuario
         WHERE s.id_caso = $1 ORDER BY s.fecha_seguimiento DESC`,
        [id]
      ),
    ]);

    return res.json({
      caso,
      persona,
      acudientes,
      agresores,
      evento_especifico: {
        violencia:  violencia  ?? null,
        sustancias: sustancias ?? null,
        suicidio:   suicidio   ?? null,
      },
      atenciones,
      notificaciones,
      seguimientos,
    });
  } catch (err) {
    console.error('[Casos] GET /:id:', err);
    return res.status(500).json({ error: 'Error al obtener caso' });
  }
});

// ════════════════════════════════════════════════════════════════
// POST /api/casos — Paso 1: Crear caso (solo secretaria_salud)
// ════════════════════════════════════════════════════════════════
router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const {
      nombre, tipo_evento, departamento, ciudad, sector_ciudad,
      direccion, entidad_responsable, id_dependencia,
    } = req.body;

    if (!nombre || !tipo_evento || !sector_ciudad) {
      return res.status(400).json({
        error: 'nombre, tipo_evento y sector_ciudad son requeridos',
      });
    }

    // Generar código temporal (el trigger lo sobreescribirá con el ID real)
    const result = await querySingle<{ id: number; codigo: string }>(
      `INSERT INTO caso
         (codigo, nombre, tipo_evento, departamento, ciudad, sector_ciudad,
          direccion, entidad_responsable, id_usuario, id_dependencia, estado)
       VALUES
         ('PENDIENTE', $1, $2, $3, $4, $5, $6, $7, $8, $9, 'pendiente')
       RETURNING id, codigo`,
      [
        nombre, tipo_evento, departamento ?? null, ciudad ?? null,
        sector_ciudad, direccion ?? null, entidad_responsable ?? null,
        req.user!.id_usuario, id_dependencia ?? null,
      ]
    );

    return res.status(201).json({
      id_caso: result!.id,
      codigo:  result!.codigo,
      message: 'Caso creado. Continúe con el registro de la persona afectada.',
    });
  } catch (err) {
    console.error('[Casos] POST /:', err);
    return res.status(500).json({ error: 'Error al crear caso' });
  }
});

// ════════════════════════════════════════════════════════════════
// PATCH /api/casos/:id/persona — Paso 2: Persona afectada
// ════════════════════════════════════════════════════════════════
router.patch('/:id/persona', requireAdmin, async (req: Request, res: Response) => {
  try {
    const {
      nombre, numero_documento, tipo_documento, fecha_nacimiento,
      etapa_vida, sexo, identidad_genero, especificacion_identidad_genero,
      orientacion_sexual, nacionalidad, departamento_nacimiento, ciudad_nacimiento,
      ciudad_residencia, sector_residencia, direccion_residencia, ocupacion,
      telefono1, telefono2, tipo_regimen_salud, estrato, eapb,
      estado_civil, escolaridad, discapacidad, tipo_discapacidad,
      patologia, pertenencia_etnica, grupo_poblacional, estado_vital,
    } = req.body;

    if (!nombre || !tipo_documento || !fecha_nacimiento) {
      return res.status(400).json({
        error: 'nombre, tipo_documento y fecha_nacimiento son requeridos',
      });
    }

    // Cifrar nombre con AES-256-GCM (formato iv:tag:datos en una sola columna)
    const nombreCifrado    = cifrar(nombre);
    const docCifrado       = numero_documento ? cifrar(numero_documento) : null;

    // Verificar si el caso ya tiene persona vinculada
    const caso = await querySingle<{ id_persona: number | null }>(
      `SELECT id_persona FROM caso WHERE id = $1`,
      [req.params.id]
    );
    if (!caso) return res.status(404).json({ error: 'Caso no encontrado' });

    let idPersona: number;

    if (caso.id_persona) {
      // Actualizar persona existente — columnas únicas por campo cifrado
      await querySingle(
        `UPDATE persona SET
           nombre_cifrado = $1,
           numero_documento_cifrado = $2,
           tipo_documento = $3, fecha_nacimiento = $4,
           etapa_vida = $5, sexo = $6, identidad_genero = $7,
           especificacion_identidad_genero = $8, orientacion_sexual = $9,
           nacionalidad = $10, departamento_nacimiento = $11, ciudad_nacimiento = $12,
           ciudad_residencia = $13, sector_residencia = $14, direccion_residencia = $15,
           ocupacion = $16, telefono1 = $17, telefono2 = $18,
           tipo_regimen_salud = $19, estrato = $20, eapb = $21,
           estado_civil = $22, escolaridad = $23, discapacidad = $24,
           tipo_discapacidad = $25, patologia = $26, pertenencia_etnica = $27,
           grupo_poblacional = $28, estado_vital = $29
         WHERE id = $30`,
        [
          nombreCifrado, docCifrado,
          tipo_documento, fecha_nacimiento,
          etapa_vida ?? null, sexo ?? null, identidad_genero ?? null,
          especificacion_identidad_genero ?? null, orientacion_sexual ?? null,
          nacionalidad ?? 'Colombiana', departamento_nacimiento ?? null, ciudad_nacimiento ?? null,
          ciudad_residencia ?? null, sector_residencia ?? null, direccion_residencia ?? null,
          ocupacion ?? null, telefono1 ?? null, telefono2 ?? null,
          tipo_regimen_salud ?? null, estrato ?? null, eapb ?? null,
          estado_civil ?? null, escolaridad ?? null, discapacidad ?? false,
          tipo_discapacidad ?? null, patologia ?? null, pertenencia_etnica ?? null,
          grupo_poblacional ?? null, estado_vital ?? 'vivo',
          caso.id_persona,
        ]
      );
      idPersona = caso.id_persona;
    } else {
      // Crear nueva persona — columna única por campo cifrado
      const personaResult = await querySingle<{ id: number }>(
        `INSERT INTO persona (
           nombre_cifrado,
           numero_documento_cifrado,
           tipo_documento, fecha_nacimiento,
           etapa_vida, sexo, identidad_genero,
           especificacion_identidad_genero, orientacion_sexual,
           nacionalidad, departamento_nacimiento, ciudad_nacimiento,
           ciudad_residencia, sector_residencia, direccion_residencia,
           ocupacion, telefono1, telefono2,
           tipo_regimen_salud, estrato, eapb,
           estado_civil, escolaridad, discapacidad,
           tipo_discapacidad, patologia, pertenencia_etnica,
           grupo_poblacional, estado_vital
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
           $17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29
         ) RETURNING id`,
        [
          nombreCifrado, docCifrado,
          tipo_documento, fecha_nacimiento,
          etapa_vida ?? null, sexo ?? null, identidad_genero ?? null,
          especificacion_identidad_genero ?? null, orientacion_sexual ?? null,
          nacionalidad ?? 'Colombiana', departamento_nacimiento ?? null, ciudad_nacimiento ?? null,
          ciudad_residencia ?? null, sector_residencia ?? null, direccion_residencia ?? null,
          ocupacion ?? null, telefono1 ?? null, telefono2 ?? null,
          tipo_regimen_salud ?? null, estrato ?? null, eapb ?? null,
          estado_civil ?? null, escolaridad ?? null, discapacidad ?? false,
          tipo_discapacidad ?? null, patologia ?? null, pertenencia_etnica ?? null,
          grupo_poblacional ?? null, estado_vital ?? 'vivo',
        ]
      );
      idPersona = personaResult!.id;

      // Vincular persona al caso
      await querySingle(
        `UPDATE caso SET id_persona = $1, updated_at = NOW() WHERE id = $2`,
        [idPersona, req.params.id]
      );
    }

    return res.json({ message: 'Persona afectada guardada', id_persona: idPersona });
  } catch (err) {
    console.error('[Casos] PATCH /:id/persona:', err);
    return res.status(500).json({ error: 'Error al guardar persona afectada' });
  }
});

// ════════════════════════════════════════════════════════════════
// PATCH /api/casos/:id/acudiente-agresor — Paso 3
// ════════════════════════════════════════════════════════════════
router.patch('/:id/acudiente-agresor', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { acudiente, agresor } = req.body;
    const idCaso = req.params.id;

    if (acudiente) {
      await querySingle(
        `INSERT INTO acudiente (id_caso, nombre, cedula, relacion, telefono1, telefono2, correo, direccion)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT DO NOTHING`,
        [
          idCaso, acudiente.nombre, acudiente.cedula ?? null,
          acudiente.relacion ?? null, acudiente.telefono1 ?? null,
          acudiente.telefono2 ?? null, acudiente.correo ?? null,
          acudiente.direccion ?? null,
        ]
      );
    }

    if (agresor) {
      await querySingle(
        `INSERT INTO agresor
           (id_caso, nombre, relacion_victima, telefono, sexo,
            conflicto_armado, estado_legal, es_pareja_actual)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT DO NOTHING`,
        [
          idCaso, agresor.nombre, agresor.relacion_victima ?? null,
          agresor.telefono ?? null, agresor.sexo ?? null,
          agresor.conflicto_armado ?? false,
          agresor.estado_legal ?? null,
          agresor.es_pareja_actual ?? false,
        ]
      );
    }

    return res.json({ message: 'Acudiente y/o agresor registrados' });
  } catch (err) {
    console.error('[Casos] PATCH /:id/acudiente-agresor:', err);
    return res.status(500).json({ error: 'Error al registrar acudiente/agresor' });
  }
});

// ════════════════════════════════════════════════════════════════
// PATCH /api/casos/:id/evento-especifico — Paso 4
// ════════════════════════════════════════════════════════════════
router.patch('/:id/evento-especifico', requireAdmin, async (req: Request, res: Response) => {
  try {
    const idCaso = req.params.id;

    const casoRow = await querySingle<{ tipo_evento: string }>(
      `SELECT tipo_evento FROM caso WHERE id = $1`,
      [idCaso]
    );
    if (!casoRow) return res.status(404).json({ error: 'Caso no encontrado' });

    const tipo = casoRow.tipo_evento;

    if (tipo === 'violencia') {
      const {
        tipos_violencia, ambito_hecho, mecanismo_agresion,
        tipo_lesion, descripcion_detallada, es_feminicidio,
      } = req.body;

      await querySingle(
        `INSERT INTO violencia
           (id_caso, tipos_violencia, ambito_hecho, mecanismo_agresion,
            tipo_lesion, descripcion_detallada, es_feminicidio)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id_caso) DO UPDATE SET
           tipos_violencia = EXCLUDED.tipos_violencia,
           ambito_hecho = EXCLUDED.ambito_hecho,
           mecanismo_agresion = EXCLUDED.mecanismo_agresion,
           tipo_lesion = EXCLUDED.tipo_lesion,
           descripcion_detallada = EXCLUDED.descripcion_detallada,
           es_feminicidio = EXCLUDED.es_feminicidio`,
        [
          idCaso, tipos_violencia ?? [], ambito_hecho ?? null,
          mecanismo_agresion ?? null, tipo_lesion ?? null,
          descripcion_detallada ?? null, es_feminicidio ?? false,
        ]
      );

    } else if (tipo === 'sustancias') {
      const {
        tipos_sustancia, edad_inicio, frecuencia_consumo, forma_acceso,
        sintomas, observaciones_clinicas, en_tratamiento, nombre_programa,
      } = req.body;

      await querySingle(
        `INSERT INTO sustancias
           (id_caso, tipos_sustancia, edad_inicio, frecuencia_consumo,
            forma_acceso, sintomas, observaciones_clinicas, en_tratamiento, nombre_programa)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id_caso) DO UPDATE SET
           tipos_sustancia = EXCLUDED.tipos_sustancia,
           edad_inicio = EXCLUDED.edad_inicio,
           frecuencia_consumo = EXCLUDED.frecuencia_consumo,
           forma_acceso = EXCLUDED.forma_acceso,
           sintomas = EXCLUDED.sintomas,
           observaciones_clinicas = EXCLUDED.observaciones_clinicas,
           en_tratamiento = EXCLUDED.en_tratamiento,
           nombre_programa = EXCLUDED.nombre_programa`,
        [
          idCaso, tipos_sustancia ?? [], edad_inicio ?? null,
          frecuencia_consumo ?? null, forma_acceso ?? null,
          sintomas ?? [], observaciones_clinicas ?? null,
          en_tratamiento ?? false, nombre_programa ?? null,
        ]
      );

    } else if (tipo === 'suicidio') {
      const {
        tipo_conducta, mecanismo_utilizado, historial_intentos,
        numero_intentos, factores_riesgo, requiere_hospitalizacion, observaciones,
      } = req.body;

      await querySingle(
        `INSERT INTO suicidio
           (id_caso, tipo_conducta, mecanismo_utilizado, historial_intentos,
            numero_intentos, factores_riesgo, requiere_hospitalizacion, observaciones)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id_caso) DO UPDATE SET
           tipo_conducta = EXCLUDED.tipo_conducta,
           mecanismo_utilizado = EXCLUDED.mecanismo_utilizado,
           historial_intentos = EXCLUDED.historial_intentos,
           numero_intentos = EXCLUDED.numero_intentos,
           factores_riesgo = EXCLUDED.factores_riesgo,
           requiere_hospitalizacion = EXCLUDED.requiere_hospitalizacion,
           observaciones = EXCLUDED.observaciones`,
        [
          idCaso, tipo_conducta, mecanismo_utilizado ?? null,
          historial_intentos ?? false, numero_intentos ?? 0,
          factores_riesgo ?? [], requiere_hospitalizacion ?? false,
          observaciones ?? null,
        ]
      );
    } else {
      return res.status(400).json({ error: `Tipo de evento no reconocido: ${tipo}` });
    }

    return res.json({ message: 'Evento específico guardado' });
  } catch (err) {
    console.error('[Casos] PATCH /:id/evento-especifico:', err);
    return res.status(500).json({ error: 'Error al guardar evento específico' });
  }
});

// ════════════════════════════════════════════════════════════════
// POST /api/casos/:id/finalizar — Paso 5: Generar notificaciones
// ════════════════════════════════════════════════════════════════
router.post('/:id/finalizar', requireAdmin, async (req: Request, res: Response) => {
  try {
    const idCaso = parseInt(req.params.id);

    // Cargar caso + persona + evento específico
    const caso = await querySingle<any>(
      `SELECT c.*, p.fecha_nacimiento, p.sexo, p.sector_residencia
       FROM caso c
       LEFT JOIN persona p ON p.id = c.id_persona
       WHERE c.id = $1`,
      [idCaso]
    );
    if (!caso) return res.status(404).json({ error: 'Caso no encontrado' });
    if (caso.finalizado) return res.status(409).json({ error: 'El caso ya fue finalizado' });
    if (!caso.id_persona) return res.status(422).json({ error: 'El caso no tiene persona afectada registrada' });

    // Cargar datos del evento específico
    const violencia  = await querySingle<any>(`SELECT * FROM violencia  WHERE id_caso = $1`, [idCaso]);
    const sustancias = await querySingle<any>(`SELECT * FROM sustancias WHERE id_caso = $1`, [idCaso]);
    const suicidio   = await querySingle<any>(`SELECT * FROM suicidio   WHERE id_caso = $1`, [idCaso]);
    const agresor    = await querySingle<any>(`SELECT * FROM agresor    WHERE id_caso = $1 LIMIT 1`, [idCaso]);

    // Construir objeto para el motor de reglas
    const datosNotif: DatosNotificacion = {
      tipo_evento: caso.tipo_evento as 'violencia' | 'sustancias' | 'suicidio',
      persona: {
        fecha_nacimiento: new Date(caso.fecha_nacimiento),
        sexo: caso.sexo as 'masculino' | 'femenino' | 'intersexual',
        sector_residencia: caso.sector_residencia ?? 'centro',
      },
      sector_caso: caso.sector_ciudad ?? 'centro',
      ...(violencia && {
        violencia: {
          tipos_violencia:   violencia.tipos_violencia ?? [],
          ambito_hecho:      violencia.ambito_hecho ?? '',
          es_feminicidio:    violencia.es_feminicidio ?? false,
          agresor_es_pareja: agresor
            ? ['conyugue','exconyugue','pareja','expareja']
                .includes(agresor.relacion_victima ?? '')
            : false,
        },
      }),
      ...(sustancias && {
        sustancias: {
          tipos_sustancia: sustancias.tipos_sustancia ?? [],
          en_tratamiento:  sustancias.en_tratamiento ?? false,
        },
      }),
      ...(suicidio && {
        suicidio: {
          tipo_conducta:            suicidio.tipo_conducta,
          historial_intentos:       suicidio.historial_intentos ?? false,
          requiere_hospitalizacion: suicidio.requiere_hospitalizacion ?? false,
          numero_intentos:          suicidio.numero_intentos ?? 0,
        },
      }),
    };

    // Ejecutar motor de notificaciones
    const totalInsertadas = await procesarNotificacionesCaso(idCaso, datosNotif);

    // Marcar caso como finalizado
    await querySingle(
      `UPDATE caso
       SET finalizado = true, estado = 'en_proceso',
           fecha_finalizacion = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [idCaso]
    );

    // Devolver notificaciones generadas con datos de entidad
    const notificaciones = await query<any>(
      `SELECT n.id, n.motivo, n.tipo_notificacion, n.estado,
              e.nombre AS entidad_nombre, e.rol AS entidad_rol,
              e.correo AS entidad_correo, e.sector AS entidad_sector
       FROM notificacion n
       JOIN entidad e ON e.id = n.id_entidad
       WHERE n.id_caso = $1
       ORDER BY n.tipo_notificacion DESC`,
      [idCaso]
    );

    return res.json({
      message: `Caso finalizado. ${totalInsertadas} notificaciones generadas.`,
      notificaciones,
    });
  } catch (err) {
    console.error('[Casos] POST /:id/finalizar:', err);
    return res.status(500).json({ error: 'Error al finalizar caso' });
  }
});

// ════════════════════════════════════════════════════════════════
// PATCH /api/casos/:id/estado — Cambiar estado
// ════════════════════════════════════════════════════════════════
router.patch('/:id/estado', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { estado } = req.body;
    const estadosValidos = ['en_proceso', 'cerrado'];

    if (!estadosValidos.includes(estado)) {
      return res.status(400).json({ error: `Estado inválido. Válidos: ${estadosValidos.join(', ')}` });
    }

    const result = await querySingle<{ id: number }>(
      `UPDATE caso SET estado = $1, updated_at = NOW() WHERE id = $2 RETURNING id`,
      [estado, req.params.id]
    );
    if (!result) return res.status(404).json({ error: 'Caso no encontrado' });

    return res.json({ message: `Estado actualizado a '${estado}'` });
  } catch (err) {
    console.error('[Casos] PATCH /:id/estado:', err);
    return res.status(500).json({ error: 'Error al actualizar estado' });
  }
});

// ════════════════════════════════════════════════════════════════
// GET /api/casos/:id/notificaciones — Notificaciones del caso
// ════════════════════════════════════════════════════════════════
router.get('/:id/notificaciones', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const user = req.user!;

    // Verificar acceso
    if (user.rol_entidad !== ROL.SECRETARIA_SALUD) {
      const tieneAcceso = await querySingle<{ id: number }>(
        `SELECT id FROM notificacion WHERE id_caso = $1 AND id_entidad = $2 LIMIT 1`,
        [id, user.id_entidad]
      );
      if (!tieneAcceso) return res.status(403).json({ error: 'Sin acceso a este caso' });
    }

    const rows = await query<any>(
      `SELECT n.id, n.motivo, n.tipo_notificacion, n.estado,
              n.observaciones_receptor, n.fecha_generacion,
              n.fecha_envio, n.fecha_confirmacion,
              e.nombre AS entidad_nombre, e.rol AS entidad_rol,
              e.correo AS entidad_correo, e.sector AS entidad_sector,
              u.nombre AS confirmado_por
       FROM notificacion n
       JOIN entidad e ON e.id = n.id_entidad
       LEFT JOIN usuario u ON u.id = n.id_usuario_confirma
       WHERE n.id_caso = $1
       ORDER BY n.tipo_notificacion DESC, n.fecha_generacion DESC`,
      [id]
    );

    return res.json({ data: rows });
  } catch (err) {
    console.error('[Casos] GET /:id/notificaciones:', err);
    return res.status(500).json({ error: 'Error al obtener notificaciones del caso' });
  }
});

// ════════════════════════════════════════════════════════════════
// POST /api/casos/:id/seguimiento
// ════════════════════════════════════════════════════════════════
router.post('/:id/seguimiento', async (req: Request, res: Response) => {
  try {
    const { tipo_contacto, descripcion, proxima_cita } = req.body;
    const idCaso = req.params.id;
    const user   = req.user!;

    if (!descripcion) return res.status(400).json({ error: 'La descripción es requerida' });

    // Verificar acceso (secretaria_salud o entidades con notif del caso)
    if (user.rol_entidad !== ROL.SECRETARIA_SALUD) {
      const tieneAcceso = await querySingle<{ id: number }>(
        `SELECT id FROM notificacion WHERE id_caso = $1 AND id_entidad = $2 LIMIT 1`,
        [idCaso, user.id_entidad]
      );
      if (!tieneAcceso) return res.status(403).json({ error: 'Sin acceso a este caso' });
    }

    const result = await querySingle<{ id: number }>(
      `INSERT INTO seguimiento (id_caso, id_usuario, tipo_contacto, descripcion, proxima_cita)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [idCaso, user.id_usuario, tipo_contacto ?? null, descripcion, proxima_cita ?? null]
    );

    return res.status(201).json({ id: result!.id, message: 'Seguimiento registrado' });
  } catch (err) {
    console.error('[Casos] POST /:id/seguimiento:', err);
    return res.status(500).json({ error: 'Error al registrar seguimiento' });
  }
});

// ════════════════════════════════════════════════════════════════
// GET /api/casos/:id/seguimiento
// ════════════════════════════════════════════════════════════════
router.get('/:id/seguimiento', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const user   = req.user!;

    if (user.rol_entidad !== ROL.SECRETARIA_SALUD) {
      const tieneAcceso = await querySingle<{ id: number }>(
        `SELECT id FROM notificacion WHERE id_caso = $1 AND id_entidad = $2 LIMIT 1`,
        [id, user.id_entidad]
      );
      if (!tieneAcceso) return res.status(403).json({ error: 'Sin acceso a este caso' });
    }

    const rows = await query<any>(
      `SELECT s.*, u.nombre AS registrado_por
       FROM seguimiento s
       JOIN usuario u ON u.id = s.id_usuario
       WHERE s.id_caso = $1
       ORDER BY s.fecha_seguimiento DESC`,
      [id]
    );

    return res.json({ data: rows });
  } catch (err) {
    console.error('[Casos] GET /:id/seguimiento:', err);
    return res.status(500).json({ error: 'Error al obtener seguimiento' });
  }
});

// ════════════════════════════════════════════════════════════════
// POST /api/casos/:id/atencion
// ════════════════════════════════════════════════════════════════
router.post(
  '/:id/atencion',
  requireRol(ROL.SECRETARIA_SALUD, ROL.IPS),
  async (req: Request, res: Response) => {
    try {
      const {
        fecha_atencion, tipo_atencion, institucion,
        profesional, diagnostico, tratamiento, observaciones,
      } = req.body;

      if (!tipo_atencion) return res.status(400).json({ error: 'tipo_atencion es requerido' });

      const result = await querySingle<{ id: number }>(
        `INSERT INTO atencion_salud
           (id_caso, fecha_atencion, tipo_atencion, institucion, profesional,
            diagnostico, tratamiento, observaciones, id_usuario)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          req.params.id,
          fecha_atencion ?? new Date().toISOString().split('T')[0],
          tipo_atencion, institucion ?? null, profesional ?? null,
          diagnostico ?? null, tratamiento ?? null, observaciones ?? null,
          req.user!.id_usuario,
        ]
      );

      return res.status(201).json({ id: result!.id, message: 'Atención registrada' });
    } catch (err) {
      console.error('[Casos] POST /:id/atencion:', err);
      return res.status(500).json({ error: 'Error al registrar atención' });
    }
  }
);

// ════════════════════════════════════════════════════════════════
// GET /api/casos/:id/atencion
// ════════════════════════════════════════════════════════════════
router.get(
  '/:id/atencion',
  requireRol(ROL.SECRETARIA_SALUD, ROL.IPS, ROL.EAPB),
  async (req: Request, res: Response) => {
    try {
      const rows = await query<any>(
        `SELECT a.*, u.nombre AS registrado_por
         FROM atencion_salud a
         LEFT JOIN usuario u ON u.id = a.id_usuario
         WHERE a.id_caso = $1
         ORDER BY a.fecha_atencion DESC`,
        [req.params.id]
      );
      return res.json({ data: rows });
    } catch (err) {
      console.error('[Casos] GET /:id/atencion:', err);
      return res.status(500).json({ error: 'Error al obtener atenciones' });
    }
  }
);

export default router;
