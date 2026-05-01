/**
 * routes/casos.ts — Nuevo schema simplificado
 *
 * GET    /api/casos                → lista paginada
 * POST   /api/casos                → crear caso + persona
 * GET    /api/casos/:id            → detalle con persona, acudiente, agresor
 * PATCH  /api/casos/:id            → actualizar estado / datos
 * POST   /api/casos/:id/acudiente  → agregar/actualizar acudiente
 * POST   /api/casos/:id/agresor    → agregar/actualizar agresor
 */

import { Router, Request, Response } from 'express';
import { query, querySingle }        from '../config/db';
import { authenticateToken }         from '../middleware/auth';
import PDFDocument                   from 'pdfkit';

const router = Router();
router.use(authenticateToken);

// ─── GET /api/casos ──────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page  as string) || 1);
    const limit = Math.min(50, parseInt(req.query.limit as string) || 20);
    const offset = (page - 1) * limit;

    const { estado, busqueda } = req.query as Record<string, string>;

    // ── Control de acceso por rol ──────────────────────────────
    // Entidades externas: solo ven casos de su entidad
    const isExterno      = req.user!.is_externo;
    const depNombre      = req.user!.dependencia ?? '';
    const idDependencia  = req.user!.id_dependencia;

    const conditions: string[] = [];
    const params: unknown[]    = [];
    let   pi = 1;

    if (estado) {
      conditions.push(`c.estado = $${pi++}`);
      params.push(estado);
    }
    if (busqueda) {
      conditions.push(`(c.nombre ILIKE $${pi} OR c.codigo ILIKE $${pi} OR p.nombre ILIKE $${pi})`);
      params.push(`%${busqueda}%`);
      pi++;
    }

    // Filtro de entidad externa: casos notificados a su entidad O registrados por ella
    if (isExterno && depNombre) {
      conditions.push(`(c.observaciones ILIKE $${pi} OR c.id_dependencia = $${pi + 1})`);
      params.push(`%${depNombre}%`);
      params.push(idDependencia);
      pi += 2;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countRow] = await query<{ total: string }>(
      `SELECT COUNT(*) AS total
       FROM public.caso c
       LEFT JOIN public.persona p ON p.id = c.id_persona
       ${where}`,
      params
    );

    const casos = await query(
      `SELECT c.id, c.codigo, c.nombre, c.fecha, c.estado,
              c.departamento, c.ciudad, c.direccion,
              c.id_usuario, c.id_dependencia, c.id_persona,
              c.created_at,
              p.nombre  AS persona_nombre,
              d.nombre  AS dependencia_nombre,
              u.nombre  AS usuario_nombre
       FROM   public.caso c
       LEFT JOIN public.persona    p ON p.id = c.id_persona
       LEFT JOIN public.dependencia d ON d.id = c.id_dependencia
       LEFT JOIN public.usuario    u ON u.id = c.id_usuario
       ${where}
       ORDER BY c.created_at DESC
       LIMIT $${pi} OFFSET $${pi + 1}`,
      [...params, limit, offset]
    );

    return res.json({
      data: casos,
      meta: {
        total:  parseInt(countRow?.total ?? '0'),
        page,
        limit,
        pages:  Math.ceil(parseInt(countRow?.total ?? '0') / limit),
      },
    });
  } catch (err) {
    console.error('[Casos] GET /casos:', err);
    return res.status(500).json({ error: 'Error al obtener casos' });
  }
});

// ─── POST /api/casos ──────────────────────────────────────────
router.post('/', async (req: Request, res: Response) => {
  try {
    const b = req.body as Record<string, unknown>;

    // ── Mapeo de campos del frontend ──
    // El formulario envía: tipo_evento, sector_caso, municipio, barrio, fecha_evento
    // El schema espera:    nombre,      departamento, ciudad,    direccion, fecha

    const tipoEvento  = (b.tipo_evento  as string | undefined)?.trim();
    const sectorCaso  = (b.sector_caso  as string | undefined)?.trim();
    const municipio   = (b.municipio    as string | undefined)?.trim();
    const barrio      = (b.barrio       as string | undefined)?.trim();
    const fechaEvento = (b.fecha_evento as string | undefined)?.trim();

    // Campos directos (si el cliente ya los envía con el nombre correcto)
    const nombreDirecto = (b.nombre       as string | undefined)?.trim();
    const fechaDirecta  = (b.fecha        as string | undefined)?.trim();
    const ciudadDirecta = (b.ciudad       as string | undefined)?.trim();
    const depDirecto    = (b.departamento as string | undefined)?.trim();

    // Resolución final
    const tipoLabel: Record<string, string> = {
      violencia:   'Violencia',
      sustancias:  'Sustancias Psicoactivas',
      suicidio:    'Conducta Suicida',
    };
    const labelRuta = tipoEvento ? (tipoLabel[tipoEvento] ?? tipoEvento) : '';
    const ciudad    = ciudadDirecta ?? municipio ?? null;
    const fecha     = fechaDirecta  ?? fechaEvento ?? null;
    const depto     = depDirecto    ?? sectorCaso  ?? null;
    const nombreGenerado = [labelRuta, municipio, fechaEvento].filter(Boolean).join(' - ');
    const nombre = nombreDirecto ?? (nombreGenerado || 'Caso sin nombre');

    const observaciones = [
      tipoEvento  ? `Ruta: ${labelRuta}`         : '',
      sectorCaso  ? `Sector: ${sectorCaso}`       : '',
      barrio      ? `Barrio/Vereda: ${barrio}`    : '',
      (b.observaciones as string | undefined) ?? '',
    ].filter(Boolean).join(' | ') || null;

    if (!fecha) {
      return res.status(400).json({ error: 'fecha del evento es requerida' });
    }

    const idDependencia = (b.id_dependencia as number | undefined)
      ?? req.user!.id_dependencia
      ?? null;

    // Crear persona si se proveen datos
    let idPersona: number | null = null;
    const persona = b.persona as Record<string, unknown> | undefined;
    if (persona?.nombre && persona?.tipo_documento && persona?.fecha_nacimiento) {
      const [p] = await query<{ id: number }>(
        `INSERT INTO public.persona
           (nombre, tipo_documento, numero_documento, fecha_nacimiento, sexo,
            ciudad_residencia, telefono1)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING id`,
        [
          persona.nombre, persona.tipo_documento,
          persona.numero_documento ?? null,
          persona.fecha_nacimiento,
          persona.sexo ?? null,
          persona.ciudad_residencia ?? null,
          persona.telefono1 ?? null,
        ]
      );
      idPersona = p.id;
    }

    const [caso] = await query<{ id: number; codigo: string }>(
      `INSERT INTO public.caso
         (nombre, fecha, estado, departamento, ciudad, observaciones,
          id_usuario, id_dependencia, id_persona)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, codigo`,
      [
        nombre, fecha, 'pendiente',
        depto, ciudad, observaciones,
        req.user!.id_usuario,
        idDependencia,
        idPersona,
      ]
    );

    return res.status(201).json({ id: caso.id, codigo: caso.codigo });
  } catch (err) {
    console.error('[Casos] POST /casos:', err);
    return res.status(500).json({ error: 'Error al crear caso' });
  }
});


// ─── GET /api/casos/:id ───────────────────────────────────────
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const caso = await querySingle(
      `SELECT c.*,
              p.*,
              u.nombre  AS usuario_nombre,
              d.nombre  AS dependencia_nombre
       FROM   public.caso c
       LEFT JOIN public.persona     p ON p.id = c.id_persona
       LEFT JOIN public.usuario     u ON u.id = c.id_usuario
       LEFT JOIN public.dependencia d ON d.id = c.id_dependencia
       WHERE  c.id = $1`,
      [id]
    );

    if (!caso) return res.status(404).json({ error: 'Caso no encontrado' });

    // Acudiente y agresor (si existen)
    const acudiente = await querySingle(
      `SELECT * FROM public.acudiente WHERE id_persona = $1`,
      [(caso as Record<string, unknown>).id_persona]
    );
    const agresores = await query(
      `SELECT * FROM public.agresor WHERE id_persona = $1`,
      [(caso as Record<string, unknown>).id_persona]
    );

    return res.json({ caso, acudiente, agresores });
  } catch (err) {
    console.error('[Casos] GET /:id:', err);
    return res.status(500).json({ error: 'Error al obtener caso' });
  }
});

// ─── PATCH /api/casos/:id ─────────────────────────────────────
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const {
      estado, nombre, ciudad, departamento, direccion,
      observaciones, observaciones_cierre,
    } = req.body as Record<string, string>;

    const sets: string[] = [];
    const params: unknown[] = [];
    let pi = 1;

    if (estado)       { sets.push(`estado = $${pi++}`);       params.push(estado);       }
    if (nombre)       { sets.push(`nombre = $${pi++}`);       params.push(nombre);       }
    if (ciudad)       { sets.push(`ciudad = $${pi++}`);       params.push(ciudad);       }
    if (departamento) { sets.push(`departamento = $${pi++}`); params.push(departamento); }
    if (direccion)    { sets.push(`direccion = $${pi++}`);    params.push(direccion);    }
    if (observaciones){ sets.push(`observaciones = $${pi++}`);params.push(observaciones);}

    // observaciones_cierre: se añade al campo observaciones existente
    if (observaciones_cierre && !observaciones) {
      sets.push(`observaciones = COALESCE(observaciones,'') || $${pi++}`);
      params.push(` | Cierre [${new Date().toLocaleDateString('es-CO')}]: ${observaciones_cierre}`);
    }

    if (!sets.length) return res.status(400).json({ error: 'Sin campos a actualizar' });

    params.push(id);
    const [updated] = await query<{ id: number; estado: string; codigo: string }>(
      `UPDATE public.caso SET ${sets.join(', ')} WHERE id = $${pi} RETURNING id, estado, codigo`,
      params
    );

    if (!updated) return res.status(404).json({ error: 'Caso no encontrado' });

    return res.json(updated);
  } catch (err) {
    console.error('[Casos] PATCH /:id:', err);
    return res.status(500).json({ error: 'Error al actualizar caso' });
  }
});


// ─── POST /api/casos/:id/persona ─────────────────────────────
router.post('/:id/persona', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const caso = await querySingle<{ id_persona: number | null }>(
      `SELECT id_persona FROM public.caso WHERE id = $1`, [id]
    );
    if (!caso) return res.status(404).json({ error: 'Caso no encontrado' });

    const {
      nombre, tipo_documento, numero_documento, fecha_nacimiento,
      sexo, identidad_genero, orientacion_sexual, seudonimo,
      especificacion_identidad_genero, nacionalidad,
      departamento_nacimiento, ciudad_nacimiento,
      ciudad_residencia, direccion_residencia,
      ocupacion, telefono1, telefono2,
      tipo_regimen_salud, estrato, eapb, estado_civil,
      escolaridad, discapacidad, tipo_discapacidad,
      especificacion_discapacidad, patologia,
      pertenencia_etnica, grupo_poblacional,
      estado, sisben, categoria_sisben, etapa_vida, grupo_poblacional: gp,
    } = req.body as Record<string, unknown>;

    let idPersona = caso.id_persona;

    if (idPersona) {
      // Actualizar persona existente
      await querySingle(
        `UPDATE public.persona SET
           nombre=$1, tipo_documento=$2, numero_documento=$3,
           fecha_nacimiento=$4, sexo=$5, identidad_genero=$6,
           orientacion_sexual=$7, seudonimo=$8, especificacion_identidad_genero=$9,
           nacionalidad=$10, ciudad_residencia=$11, direccion_residencia=$12,
           ocupacion=$13, telefono1=$14, telefono2=$15,
           tipo_regimen_salud=$16, estrato=$17, eapb=$18, estado_civil=$19,
           escolaridad=$20, discapacidad=$21, patologia=$22,
           pertenencia_etnica=$23, grupo_poblacional=$24, etapa_vida=$25
         WHERE id = $26`,
        [
          nombre, tipo_documento, numero_documento ?? null, fecha_nacimiento,
          sexo ?? null, identidad_genero ?? null, orientacion_sexual ?? null,
          seudonimo ?? null, especificacion_identidad_genero ?? null,
          nacionalidad ?? null, ciudad_residencia ?? null, direccion_residencia ?? null,
          ocupacion ?? null, telefono1 ?? null, telefono2 ?? null,
          tipo_regimen_salud ?? null, estrato ?? null, eapb ?? null,
          estado_civil ?? null, escolaridad ?? null,
          discapacidad ?? false, patologia ?? null,
          pertenencia_etnica ?? null, grupo_poblacional ?? null,
          etapa_vida ?? null, idPersona,
        ]
      );
    } else {
      const [p] = await query<{ id: number }>(
        `INSERT INTO public.persona
           (nombre, tipo_documento, numero_documento, fecha_nacimiento,
            sexo, identidad_genero, orientacion_sexual, seudonimo,
            especificacion_identidad_genero, nacionalidad,
            ciudad_residencia, direccion_residencia, ocupacion,
            telefono1, telefono2, tipo_regimen_salud, estrato, eapb,
            estado_civil, escolaridad, discapacidad, patologia,
            pertenencia_etnica, grupo_poblacional, etapa_vida)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
         RETURNING id`,
        [
          nombre, tipo_documento, numero_documento ?? null, fecha_nacimiento,
          sexo ?? null, identidad_genero ?? null, orientacion_sexual ?? null,
          seudonimo ?? null, especificacion_identidad_genero ?? null,
          nacionalidad ?? null, ciudad_residencia ?? null, direccion_residencia ?? null,
          ocupacion ?? null, telefono1 ?? null, telefono2 ?? null,
          tipo_regimen_salud ?? null, estrato ?? null, eapb ?? null,
          estado_civil ?? null, escolaridad ?? null,
          discapacidad ?? false, patologia ?? null,
          pertenencia_etnica ?? null, grupo_poblacional ?? null, etapa_vida ?? null,
        ]
      );
      idPersona = p.id;
      await querySingle(
        `UPDATE public.caso SET id_persona = $1 WHERE id = $2`, [idPersona, id]
      );
    }

    return res.json({ id_persona: idPersona });
  } catch (err) {
    console.error('[Casos] POST /:id/persona:', err);
    return res.status(500).json({ error: 'Error al registrar persona' });
  }
});

// ─── POST /api/casos/:id/acudiente ───────────────────────────
router.post('/:id/acudiente', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const caso = await querySingle<{ id_persona: number | null }>(
      `SELECT id_persona FROM public.caso WHERE id = $1`, [id]
    );
    if (!caso?.id_persona) {
      return res.status(400).json({ error: 'El caso no tiene persona registrada' });
    }

    const { nombre, telefono1, telefono2, correo, cedula, direccion, relacion } =
      req.body as Record<string, string>;

    const existing = await querySingle<{ id: number }>(
      `SELECT id FROM public.acudiente WHERE id_persona = $1`, [caso.id_persona]
    );

    if (existing) {
      await querySingle(
        `UPDATE public.acudiente
         SET nombre=$1, telefono1=$2, telefono2=$3, correo=$4, cedula=$5, direccion=$6, relacion=$7
         WHERE id_persona = $8`,
        [nombre, telefono1 ?? null, telefono2 ?? null, correo ?? null,
         cedula ?? null, direccion ?? null, relacion ?? null, caso.id_persona]
      );
    } else {
      await querySingle(
        `INSERT INTO public.acudiente (id_persona, nombre, telefono1, telefono2, correo, cedula, direccion, relacion)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [caso.id_persona, nombre, telefono1 ?? null, telefono2 ?? null,
         correo ?? null, cedula ?? null, direccion ?? null, relacion ?? null]
      );
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error('[Casos] POST /:id/acudiente:', err);
    return res.status(500).json({ error: 'Error al registrar acudiente' });
  }
});

// ─── POST /api/casos/:id/agresor ─────────────────────────────
router.post('/:id/agresor', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const caso = await querySingle<{ id_persona: number | null }>(
      `SELECT id_persona FROM public.caso WHERE id = $1`, [id]
    );
    if (!caso?.id_persona) {
      return res.status(400).json({ error: 'El caso no tiene persona registrada' });
    }

    const { nombre, relacion_victima, telefono, sexo, conflicto_armado, estado_legal } =
      req.body as Record<string, unknown>;

    const [agresor] = await query<{ id: number }>(
      `INSERT INTO public.agresor
         (id_persona, nombre, relacion_victima, telefono, sexo, conflicto_armado, estado_legal)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id`,
      [
        caso.id_persona, nombre,
        relacion_victima ?? null, telefono ?? null, sexo ?? null,
        conflicto_armado ?? false, estado_legal ?? null,
      ]
    );

    return res.status(201).json({ id: agresor.id });
  } catch (err) {
    console.error('[Casos] POST /:id/agresor:', err);
    return res.status(500).json({ error: 'Error al registrar agresor' });
  }
});

// ─── POST /api/casos/finalizar ────────────────────────────────
// Recibe TODA la info del formulario multi-paso y crea todo en una
// transacción: caso + persona + acudiente + agresor.
router.post('/finalizar', async (req: Request, res: Response) => {
  const { pool } = await import('../config/db');
  const client   = await pool.connect();
  try {
    await client.query('BEGIN');

    const b = req.body as Record<string, unknown>;

    const tipoEvento  = ((b.tipo_evento  as string) ?? '').trim();
    const sectorCaso  = ((b.sector_caso  as string) ?? '').trim() || null;
    const municipio   = ((b.municipio    as string) ?? '').trim() || null;
    const barrio      = ((b.barrio       as string) ?? '').trim() || null;
    const fechaEvento = ((b.fecha_evento as string) ?? '').trim() || null;
    const departamento = ((b.departamento as string) ?? '').trim() || null;
    const direccion    = ((b.direccion    as string) ?? '').trim() || null;

    const tipoLabel: Record<string, string> = {
      violencia:     'Violencia',
      sustancias:    'Sustancias Psicoactivas',
      suicidio:      'Conducta Suicida',
      discapacidad:  'Discapacidades',
    };
    const labelRuta = tipoLabel[tipoEvento] ?? tipoEvento;

    // ── Persona + etapa vida ─────────────────────────────────
    const persona    = b.persona as Record<string, unknown> | undefined;
    const etapaVida  = (persona?.etapa_vida as string | undefined) ?? '';

    // ── Ruta/grupo seleccionado en el formulario ─────────────
    const rutaDetalles  = (b.ruta_detalles as Record<string, unknown>) ?? {};
    const grupoAtencion = ((rutaDetalles.grupo_atencion as string) ?? '').toLowerCase();
    const tiposViolStr  = ((rutaDetalles.tipos_violencia as string) ?? '');
    const tiposViol     = tiposViolStr.split(',').map((s: string) => s.trim().toLowerCase());
    const sectorLaboral = ((rutaDetalles.sector_laboral  as string) ?? '').toLowerCase();
    const tipoAmenaza   = ((rutaDetalles.tipo_amenaza    as string) ?? '').toLowerCase();

    // Shortcuts de grupo
    const esMujeresFam    = grupoAtencion === 'mujeres_familiar';
    const esMujeresNoFam  = grupoAtencion === 'mujeres_no_familiar';
    const esNNAFam        = grupoAtencion === 'nna_familiar';
    const esNNANoFam      = grupoAtencion === 'nna_no_familiar';
    const esLgbtiqFam     = grupoAtencion === 'lgbtiq_familiar';
    const esLgbtiqNoFam   = grupoAtencion === 'lgbtiq_no_familiar';

    const esMujeres       = esMujeresFam || esMujeresNoFam;
    const esNNA           = esNNAFam || esNNANoFam;
    const esLgbtiq        = esLgbtiqFam || esLgbtiqNoFam;
    const esFamiliar      = esMujeresFam || esNNAFam || esLgbtiqFam || grupoAtencion === 'adulto_familiar';

    // Tipos presentes
    const tieneFisica      = tiposViol.some(t => t.includes('física') || t === 'fisica');
    const tienePsico       = tiposViol.some(t => t.includes('psicológica') || t === 'psicologica');
    const tieneSexual      = tiposViol.some(t => t.includes('sexual'));
    const tieneEconomica   = tiposViol.some(t => t.includes('económica') || t === 'economica');
    const tieneNeglig      = tiposViol.some(t => t.includes('negligencia'));
    const tieneVicaria     = tiposViol.some(t => t === 'vicaria');
    const tieneAcosoSexLab = tiposViol.some(t => t === 'acososexuallaboral');
    const tieneAcosoLab    = tiposViol.some(t => t === 'acosólaboral' || t === 'acosólaboral' || t === 'acosolaboral');

    // ── Construcción de entidades notificadas (matrix oficial) ─
    const entidadesSet = new Set<string>();

    // ─ EPS/IPS: siempre (Evento 875 SIVIGILA obligatorio) ─────
    entidadesSet.add('EPS / IPS');

    // ─ FISCALÍA ───────────────────────────────────────────────
    const fiscaliaCondiciones = [
      tieneFisica   && (esMujeres || esNNA || esLgbtiq),
      tieneSexual   && (esMujeres || esNNA || esLgbtiq),  // nota: pasa por URI + Código Verde primero
      tienePsico    && (esMujeres || esLgbtiq),
      tieneEconomica && esMujeresFam,
      tieneVicaria   && esMujeresFam,
      esLgbtiq,   // discriminación/LGBTIQ+
    ];
    if (fiscaliaCondiciones.some(Boolean)) entidadesSet.add('Fiscalía Seccional');

    // En violencia sexual: URI activa primero, después Código Verde
    if (tieneSexual && (esMujeres || esNNA || esLgbtiq)) {
      entidadesSet.add('URI (Unidad de Reacción Inmediata)');
    }

    // ─ COMISARÍA DE FAMILIA ────────────────────────────────────
    const comisariaCondiciones = [
      tieneFisica    && (esMujeresFam || esNNA),
      tieneSexual    && (esMujeresFam || esNNA),
      tienePsico     && (esMujeresFam || esNNA),
      tieneEconomica && (esMujeresFam || esNNA),
      tieneVicaria   && (esMujeresFam || esNNA),
      esLgbtiqFam,   // violencia LGBTIQ+ en contexto familiar
    ];
    if (comisariaCondiciones.some(Boolean)) entidadesSet.add('Comisaría de Familia');

    // ─ ICBF ────────────────────────────────────────────────────
    const icbfCondiciones = [
      tieneFisica    && esNNANoFam,
      tieneSexual    && esNNANoFam,
      tienePsico     && esNNANoFam,
      tieneEconomica && esNNANoFam,
      tieneNeglig    && esNNA,  // familiar Y no familiar
    ];
    if (icbfCondiciones.some(Boolean)) entidadesSet.add('ICBF');

    // ─ INSPECCIÓN DE POLICÍA ───────────────────────────────────
    const inspeccionCondiciones = [
      tieneEconomica && esMujeresFam,
      tienePsico     && esMujeresNoFam,
      tieneAcosoSexLab && esMujeresNoFam,
    ];
    if (inspeccionCondiciones.some(Boolean)) entidadesSet.add('Inspección de Policía');

    // ─ MINISTERIO DE TRABAJO / COMITÉ INTERNO / PROCURADURÍA ──
    if (tieneAcosoSexLab || tieneAcosoLab) {
      if (sectorLaboral === 'publico') {
        entidadesSet.add('Comité Interno Disciplinario / Procuraduría');
      } else if (sectorLaboral === 'privado') {
        entidadesSet.add('Ministerio de Trabajo');
      } else {
        // Sin sector definido, notificar ambos
        entidadesSet.add('Ministerio de Trabajo');
      }
    }

    // ─ UNP / CERREM (Población Diversa no familiar, amenaza política) ─
    if (esLgbtiqNoFam) {
      if (tipoAmenaza === 'condicionada') {
        entidadesSet.add('UNP (Unidad Nacional de Protección)');
        entidadesSet.add('CERREM');
      } else {
        entidadesSet.add('Policía Nacional');
      }
    }

    // ─ Policía Nacional general ────────────────────────────────
    if (tipoEvento === 'violencia' && !esLgbtiqNoFam) {
      entidadesSet.add('Policía Nacional');
    }

    // ─ Sustancias Psicoactivas ─────────────────────────────────
    if (tipoEvento === 'sustancias') {
      entidadesSet.add('Policía Nacional');
      entidadesSet.add('Secretaría de Salud');
      entidadesSet.add('EPS / IPS');
    }

    // ─ Conducta Suicida ────────────────────────────────────────
    if (tipoEvento === 'suicidio') {
      entidadesSet.add('Policía Nacional');
      entidadesSet.add('Secretaría de Salud');
      entidadesSet.add('EPS / IPS');
      entidadesSet.add('Medicina Legal');
    }

    // ─ Discapacidades ──────────────────────────────────────────
    // Notifica exclusivamente a EPS/IPS para coordinación de apoyos
    if (tipoEvento === 'discapacidad') {
      entidadesSet.add('EPS / IPS');
    }

    const entidadesNotificadas = [...entidadesSet];

    // ── Detalles como observaciones ──────────────────────────
    const detallesStr = Object.entries(rutaDetalles)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? (v as string[]).join(', ') : String(v)}`)
      .join(' | ');

    const observaciones = [
      `Ruta: ${labelRuta}`,
      sectorCaso ? `Sector: ${sectorCaso}` : '',
      barrio     ? `Barrio/Vereda: ${barrio}` : '',
      detallesStr,
      `Entidades notificadas: ${entidadesNotificadas.join(', ')}`,
    ].filter(Boolean).join(' | ');

    // ── 1. Crear persona con todos los campos ─────────────────
    let idPersona: number | null = null;
    if (persona?.nombre) {
      const pRes = await client.query<{ id: number }>(
        `INSERT INTO public.persona
           (nombre, seudonimo,
            tipo_documento, numero_documento, fecha_nacimiento,
            etapa_vida, sexo, identidad_genero,
            especificacion_identidad_genero, orientacion_sexual,
            pertenencia_etnica, grupo_poblacional,
            discapacidad, tipo_discapacidad, especificacion_discapacidad,
            patologia,
            nacionalidad, departamento_nacimiento, ciudad_nacimiento,
            ciudad_residencia, direccion_residencia,
            telefono1, telefono2, ocupacion,
            tipo_regimen_salud, estrato, eapb,
            estado_civil, escolaridad,
            sisben, categoria_sisben)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
                 $11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
                 $21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31)
         RETURNING id`,
        [
          persona.nombre,
          persona.seudonimo ?? null,
          persona.tipo_documento ?? 'CC',
          persona.numero_documento ?? null,
          persona.fecha_nacimiento ?? null,
          persona.etapa_vida ?? null,
          persona.sexo ?? null,
          persona.identidad_genero ?? null,
          persona.especificacion_identidad_genero ?? null,
          persona.orientacion_sexual ?? null,
          persona.pertenencia_etnica ?? null,
          persona.grupo_poblacional ?? null,
          persona.discapacidad ?? false,
          persona.tipo_discapacidad ?? null,
          persona.especificacion_discapacidad ?? null,
          persona.patologia ?? null,
          persona.nacionalidad ?? null,
          persona.departamento_nacimiento ?? null,
          persona.ciudad_nacimiento ?? null,
          persona.ciudad_residencia ?? municipio ?? null,
          persona.direccion_residencia ?? null,
          persona.telefono1 ?? null,
          persona.telefono2 ?? null,
          persona.ocupacion ?? null,
          persona.tipo_regimen_salud ?? null,
          persona.estrato ? parseInt(persona.estrato as string) : null,
          persona.eapb ?? null,
          persona.estado_civil ?? null,
          persona.escolaridad ?? null,
          persona.sisben ?? false,
          persona.categoria_sisben ?? null,
        ]
      );
      idPersona = pRes.rows[0].id;
    }

    // ── 2. Crear caso ────────────────────────────────────────
    const nombreGenerado = [labelRuta, municipio, fechaEvento].filter(Boolean).join(' - ');
    const casoRes = await client.query<{ id: number; codigo: string }>(
      `INSERT INTO public.caso
         (nombre, fecha, estado, departamento, ciudad, direccion, observaciones,
          id_usuario, id_dependencia, id_persona)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id, codigo`,
      [
        nombreGenerado || 'Caso sin nombre',
        fechaEvento,
        'en_proceso',
        departamento ?? sectorCaso, municipio, direccion, observaciones,
        req.user!.id_usuario,
        req.user!.id_dependencia ?? null,
        idPersona,
      ]
    );
    const caso = casoRes.rows[0];

    // ── 3. Crear acudiente ───────────────────────────────────
    const acudiente = b.acudiente as Record<string, unknown> | undefined;
    if (idPersona && acudiente?.nombre) {
      await client.query(
        `INSERT INTO public.acudiente (id_persona, nombre, cedula, telefono1, correo, relacion)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id_persona) DO UPDATE
         SET nombre=$2, cedula=$3, telefono1=$4, correo=$5, relacion=$6`,
        [idPersona, acudiente.nombre, acudiente.cedula ?? null,
         acudiente.telefono1 ?? null, acudiente.correo ?? null,
         acudiente.relacion ?? null]
      );
    }

    // ── 4. Crear agresor ─────────────────────────────────────
    const agresor = b.agresor as Record<string, unknown> | undefined;
    if (agresor?.nombre) {
      await client.query(
        `INSERT INTO public.agresor (id_persona, nombre, relacion_victima, sexo, estado_legal)
         VALUES ($1,$2,$3,$4,$5)`,
        [idPersona, agresor.nombre, agresor.relacion_victima ?? null,
         agresor.sexo ?? null, agresor.estado_legal ?? null]
      );
    }

    await client.query('COMMIT');

    return res.status(201).json({
      id:                    caso.id,
      codigo:                caso.codigo,
      entidades_notificadas: entidadesNotificadas,
      ruta:                  tipoEvento,
      label_ruta:            labelRuta,
    });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Casos] POST /finalizar:', err);
    return res.status(500).json({ error: 'Error al finalizar el caso' });
  } finally {
    client.release();
  }
});


// ─── GET /api/casos/stats (dashboard rápido) ─────────────────


router.get('/meta/stats', async (req: Request, res: Response) => {
  try {
    // Entidades externas: stats solo de sus casos
    const isExterno     = req.user!.is_externo;
    const depNombre     = req.user!.dependencia ?? '';
    const idDep         = req.user!.id_dependencia;

    const extraWhere = isExterno && depNombre
      ? `WHERE (observaciones ILIKE $1 OR id_dependencia = $2)`
      : '';
    const extraParams: unknown[] = isExterno && depNombre
      ? [`%${depNombre}%`, idDep]
      : [];

    const [totales] = await query<{
      total: string; pendiente: string; en_proceso: string; cerrado: string;
      violencia: string; sustancias: string; suicidio: string; discapacidad: string; semana: string;
    }>(
      `SELECT
         COUNT(*)                                                              AS total,
         COUNT(*) FILTER (WHERE estado='pendiente')                           AS pendiente,
         COUNT(*) FILTER (WHERE estado='en_proceso')                          AS en_proceso,
         COUNT(*) FILTER (WHERE estado='cerrado')                             AS cerrado,
         COUNT(*) FILTER (WHERE nombre ILIKE '%Violencia%')                   AS violencia,
         COUNT(*) FILTER (WHERE nombre ILIKE '%Sustancias%')                  AS sustancias,
         COUNT(*) FILTER (WHERE nombre ILIKE '%Suicida%' OR nombre ILIKE '%Suicidio%') AS suicidio,
         COUNT(*) FILTER (WHERE nombre ILIKE '%Discapacidad%')                AS discapacidad,
         COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')      AS semana
       FROM public.caso
       ${extraWhere}`,
      extraParams
    );

    // Tendencia mensual — necesita el mismo filtro de entidad + filtro de fecha
    let tendenciaWhere: string;
    let tendenciaParams: unknown[];
    if (isExterno && depNombre) {
      tendenciaWhere = `WHERE (observaciones ILIKE $1 OR id_dependencia = $2) AND fecha >= NOW() - INTERVAL '12 months'`;
      tendenciaParams = [`%${depNombre}%`, idDep];
    } else {
      tendenciaWhere = `WHERE fecha >= NOW() - INTERVAL '12 months'`;
      tendenciaParams = [];
    }

    const tendencia = await query(
      `SELECT TO_CHAR(DATE_TRUNC('month', fecha), 'YYYY-MM') AS mes, COUNT(*) AS total
       FROM public.caso
       ${tendenciaWhere}
       GROUP BY mes ORDER BY mes`,
      tendenciaParams
    );

    return res.json({
      total:      parseInt(totales?.total      ?? '0'),
      pendiente:  parseInt(totales?.pendiente  ?? '0'),
      en_proceso: parseInt(totales?.en_proceso ?? '0'),
      cerrado:    parseInt(totales?.cerrado    ?? '0'),
      semana:     parseInt(totales?.semana     ?? '0'),
      is_externo: isExterno,
      por_tipo: {
        violencia:    parseInt(totales?.violencia    ?? '0'),
        sustancias:   parseInt(totales?.sustancias   ?? '0'),
        suicidio:     parseInt(totales?.suicidio     ?? '0'),
        discapacidad: parseInt(totales?.discapacidad ?? '0'),
      },
      tendencia,
    });
  } catch (err) {
    console.error('[Casos] GET /meta/stats:', err);
    return res.status(500).json({ error: 'Error al obtener estadísticas' });
  }
});


// ─── GET /api/casos/:id/pdf ───────────────────────────────────
// Genera un PDF consolidado del caso con todos sus datos.
router.get('/:id/pdf', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    // 1. Datos del caso
    const caso = await querySingle<Record<string, unknown>>(
      `SELECT c.id, c.codigo, c.nombre, c.fecha, c.estado,
              c.departamento, c.ciudad, c.direccion, c.observaciones,
              c.created_at,
              p.nombre          AS persona_nombre,
              p.tipo_documento  AS persona_tipo_doc,
              p.numero_documento AS persona_num_doc,
              p.fecha_nacimiento AS persona_fecha_nac,
              p.sexo            AS persona_sexo,
              p.identidad_genero AS persona_genero,
              p.pertenencia_etnica AS persona_etnia,
              p.ciudad_residencia  AS persona_ciudad,
              p.telefono1          AS persona_tel,
              u.nombre          AS usuario_nombre,
              d.nombre          AS dependencia_nombre
       FROM   public.caso c
       LEFT JOIN public.persona     p ON p.id = c.id_persona
       LEFT JOIN public.usuario     u ON u.id = c.id_usuario
       LEFT JOIN public.dependencia d ON d.id = c.id_dependencia
       WHERE  c.id = $1`,
      [id]
    );

    if (!caso) return res.status(404).json({ error: 'Caso no encontrado' });

    // 2. Acudiente
    const acudiente = await querySingle<Record<string, unknown>>(
      `SELECT a.* FROM public.acudiente a
       JOIN public.caso c ON c.id_persona = a.id_persona
       WHERE c.id = $1`, [id]
    );

    // 3. Agresor(es)
    const agresores = await query<Record<string, unknown>>(
      `SELECT ag.* FROM public.agresor ag
       JOIN public.caso c ON c.id_persona = ag.id_persona
       WHERE c.id = $1`, [id]
    );

    // 4. Parsear observaciones para extraer detalles de ruta y entidades
    const obs        = (caso.observaciones as string) ?? '';
    const rutaMatch  = obs.match(/Ruta:\s*([^|]+)/);
    const notifMatch = obs.match(/Notificadas?:\s*([^|]+)/i);
    const rutaLabel  = rutaMatch  ? rutaMatch[1].trim()  : 'Desconocida';
    const notifStr   = notifMatch ? notifMatch[1].trim() : '';
    const entidades  = notifStr ? notifStr.split(',').map(e => e.trim()).filter(Boolean) : [];

    // Detalles específicos de ruta (todo lo que no es Ruta, Sector, Barrio, Notificadas)
    const detallesRuta = obs
      .split('|')
      .map(s => s.trim())
      .filter(s => s && !/^(Ruta:|Sector:|Barrio\/Vereda:|Notificadas?:)/i.test(s))
      .join('\n');

    // ── Construir PDF ───────────────────────────────────────────
    const doc = new PDFDocument({ margin: 50, size: 'A4' });

    // Headers HTTP
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${caso.codigo ?? 'caso'}-consolidado.pdf"`
    );
    doc.pipe(res);

    // ── Colores y helpers ───────────────────────────────────────
    const COLOR_PRIMARY = '#6366f1';  // índigo
    const COLOR_DARK    = '#0f172a';
    const COLOR_MUTED   = '#64748b';
    const COLOR_LINE    = '#e2e8f0';

    const W     = doc.page.width  - 100; // ancho útil
    let   curY  = 50;

    function drawLine(y: number): void {
      doc.moveTo(50, y).lineTo(50 + W, y).strokeColor(COLOR_LINE).lineWidth(0.5).stroke();
    }

    function sectionTitle(text: string, y: number): number {
      doc.rect(50, y, W, 24).fill('#f1f5f9');
      doc
        .fillColor(COLOR_DARK)
        .fontSize(10)
        .font('Helvetica-Bold')
        .text(text.toUpperCase(), 58, y + 7, { width: W - 16 });
      return y + 32;
    }

    function field(label: string, value: unknown, x: number, y: number, w = 180): number {
      const val = value ? String(value) : '—';
      doc.fillColor(COLOR_MUTED).fontSize(7.5).font('Helvetica').text(label, x, y);
      doc.fillColor(COLOR_DARK).fontSize(9.5).font('Helvetica').text(val, x, y + 11, { width: w, lineBreak: false });
      return y + 30;
    }

    // ── ENCABEZADO ──────────────────────────────────────────────
    // Barra azul superior
    doc.rect(0, 0, doc.page.width, 70).fill(COLOR_PRIMARY);

    doc
      .fillColor('#ffffff')
      .fontSize(15)
      .font('Helvetica-Bold')
      .text('SECRETARÍA DE SALUD MUNICIPAL', 50, 18, { width: W });

    doc
      .fillColor('rgba(255,255,255,0.8)')
      .fontSize(9)
      .font('Helvetica')
      .text('Clinical Slate · Plataforma de Vigilancia Epidemiológica', 50, 38, { width: W });

    // Código del caso (esquina derecha)
    doc
      .fillColor('#ffffff')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text(String(caso.codigo ?? ''), 50, 48, { width: W, align: 'right' });

    curY = 85;

    // ── DATOS DEL CASO ──────────────────────────────────────────
    curY = sectionTitle('Información General del Caso', curY);

    // Fila 1
    field('Nombre / Descripción', caso.nombre, 50,  curY, 300);
    field('Fecha del Evento',
      caso.fecha ? new Date(String(caso.fecha)).toLocaleDateString('es-CO') : '—',
      380, curY, 150
    );
    curY += 32;

    // Fila 2
    field('Ruta de Atención',  rutaLabel,       50,  curY, 180);
    field('Estado del Caso',   caso.estado,     240, curY, 130);
    field('Municipio',         caso.ciudad,     380, curY, 150);
    curY += 32;

    // Fila 3
    field('Registrado por',    caso.usuario_nombre,    50,  curY, 180);
    field('Dependencia',       caso.dependencia_nombre,240, curY, 180);
    field('Fecha Registro',
      caso.created_at ? new Date(String(caso.created_at)).toLocaleDateString('es-CO') : '—',
      430, curY, 100
    );
    curY += 36;

    drawLine(curY); curY += 10;

    // ── PERSONA AFECTADA ────────────────────────────────────────
    if (caso.persona_nombre) {
      curY = sectionTitle('Persona Afectada', curY);

      field('Nombre completo',    caso.persona_nombre,   50,  curY, 250);
      field('Tipo documento',     caso.persona_tipo_doc, 310, curY, 110);
      field('N° Documento',       caso.persona_num_doc,  430, curY, 100);
      curY += 32;

      field('Fecha nacimiento',
        caso.persona_fecha_nac ? new Date(String(caso.persona_fecha_nac)).toLocaleDateString('es-CO') : '—',
        50, curY, 150
      );
      field('Sexo',               caso.persona_sexo,     210, curY, 120);
      field('Identidad de género', caso.persona_genero,  340, curY, 140);
      curY += 32;

      field('Pertenencia étnica', caso.persona_etnia,    50,  curY, 180);
      field('Ciudad de residencia', caso.persona_ciudad, 240, curY, 180);
      field('Teléfono',           caso.persona_tel,      430, curY, 100);
      curY += 36;

      drawLine(curY); curY += 10;
    }

    // ── ACUDIENTE ───────────────────────────────────────────────
    if (acudiente?.nombre) {
      curY = sectionTitle('Acudiente / Responsable', curY);

      field('Nombre',    acudiente.nombre,    50,  curY, 200);
      field('Relación',  acudiente.relacion,  260, curY, 140);
      field('Teléfono',  acudiente.telefono1, 410, curY, 120);
      curY += 36;

      drawLine(curY); curY += 10;
    }

    // ── AGRESOR ─────────────────────────────────────────────────
    if (agresores.length) {
      curY = sectionTitle('Agresor(es) Registrado(s)', curY);
      agresores.forEach((ag, i) => {
        field(`Agresor ${i + 1}`,       ag.nombre,           50,  curY, 200);
        field('Relación con víctima', ag.relacion_victima, 260,  curY, 180);
        curY += 32;
      });
      drawLine(curY); curY += 10;
    }

    // ── DETALLES DE RUTA ─────────────────────────────────────────
    if (detallesRuta) {
      curY = sectionTitle(`Detalles — Ruta ${rutaLabel}`, curY);
      doc
        .fillColor(COLOR_DARK)
        .fontSize(9)
        .font('Helvetica')
        .text(detallesRuta, 58, curY, { width: W - 16 });
      curY += doc.heightOfString(detallesRuta, { width: W - 16 }) + 16;
      drawLine(curY); curY += 10;
    }

    // ── ENTIDADES NOTIFICADAS ───────────────────────────────────
    if (entidades.length) {
      curY = sectionTitle('Entidades Notificadas', curY);
      entidades.forEach((ent, i) => {
        doc
          .fillColor(COLOR_PRIMARY)
          .fontSize(8)
          .font('Helvetica')
          .text(`✓  ${ent}`, 58, curY + i * 16, { width: W - 16 });
      });
      curY += entidades.length * 16 + 16;
      drawLine(curY); curY += 10;
    }

    // ── PIE DE PÁGINA ──────────────────────────────────────────
    const pageBottom = doc.page.height - 50;
    doc
      .fillColor(COLOR_MUTED)
      .fontSize(8)
      .font('Helvetica')
      .text(
        `Documento generado el ${new Date().toLocaleString('es-CO')} · Clinical Slate · Uso exclusivo institucional`,
        50, pageBottom, { width: W, align: 'center' }
      );

    doc.end();

  } catch (err) {
    console.error('[Casos] GET /:id/pdf:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Error al generar el PDF' });
    }
  }
});

export default router;
