import { Router, Request, Response } from 'express';
import { query, querySingle } from '../config/db';
import { authenticateToken } from '../middleware/auth';
import { requireRol, ROL } from '../middleware/roles';
import { Entidad } from '../config/constants';

const router = Router();
router.use(authenticateToken);

const atencionEntidades = [ROL.IPS, ROL.EAPB, ROL.SECRETARIA_SALUD];
/* eslint-disable @typescript-eslint/no-unused-vars */
const _EntidadCompat = Entidad; // kept to avoid removing constants import prematurely

// ─── GET /api/atencion/:casoId — Atenciones de un caso ─────────────────────
router.get('/:casoId', async (req: Request, res: Response) => {
  try {
    const rows = await query(
      `SELECT a.id, a.fecha_atencion, a.tipo_atencion, a.diagnostico_cie10,
              a.descripcion_atencion, a.institucion, a.medico_responsable,
              a.medicamentos, a.remision_a, u.nombre_display AS registrado_por
       FROM atencion_salud a
       JOIN usuarios u ON a.registrado_por_id = u.id
       WHERE a.caso_id = $1
       ORDER BY a.fecha_atencion DESC`,
      [req.params.casoId]
    );

    return res.json({ data: rows });
  } catch (err) {
    console.error('[Atencion] GET /:casoId:', err);
    return res.status(500).json({ error: 'Error al obtener atenciones' });
  }
});

// ─── POST /api/atencion/:casoId — Registrar nueva atención ─────────────────
router.post(
  '/:casoId',
  requireRol(ROL.IPS, ROL.EAPB, ROL.SECRETARIA_SALUD),
  async (req: Request, res: Response) => {
    try {
      const {
        fecha_atencion,
        tipo_atencion,
        diagnostico_cie10,
        descripcion_atencion,
        institucion,
        medico_responsable,
        medicamentos,
        remision_a,
      } = req.body;

      if (!tipo_atencion || !descripcion_atencion) {
        return res.status(400).json({
          error: 'Tipo de atención y descripción son requeridos',
        });
      }

      const result = await querySingle<{ id: number }>(
        `INSERT INTO atencion_salud
           (caso_id, fecha_atencion, tipo_atencion, diagnostico_cie10,
            descripcion_atencion, institucion, medico_responsable,
            medicamentos, remision_a, registrado_por_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          req.params.casoId,
          fecha_atencion ?? new Date(),
          tipo_atencion,
          diagnostico_cie10 ?? null,
          descripcion_atencion,
          institucion ?? null,
          medico_responsable ?? null,
          medicamentos ?? null,
          remision_a ?? null,
          req.user!.id_usuario,
        ]
      );

      return res.status(201).json({ id: result!.id, message: 'Atención registrada correctamente' });
    } catch (err) {
      console.error('[Atencion] POST /:casoId:', err);
      return res.status(500).json({ error: 'Error al registrar atención' });
    }
  }
);

// ─── GET /api/atencion/:casoId/:id — Detalle de atención ───────────────────
router.get('/:casoId/:id', async (req: Request, res: Response) => {
  try {
    const row = await querySingle<any>(
      `SELECT a.*, u.nombre_display AS registrado_por
       FROM atencion_salud a
       JOIN usuarios u ON a.registrado_por_id = u.id
       WHERE a.id = $1 AND a.caso_id = $2`,
      [req.params.id, req.params.casoId]
    );

    if (!row) return res.status(404).json({ error: 'Registro de atención no encontrado' });

    return res.json(row);
  } catch (err) {
    console.error('[Atencion] GET /:casoId/:id:', err);
    return res.status(500).json({ error: 'Error al obtener atención' });
  }
});

export default router;
