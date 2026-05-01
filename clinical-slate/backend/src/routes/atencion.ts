/**
 * routes/atencion.ts  — Schema v2
 *
 * GET  /api/atencion/:casoId   → historial de atenciones
 * POST /api/atencion/:casoId   → registrar atención
 */

import { Router, Request, Response } from 'express';
import { query, querySingle }         from '../config/db';
import { authenticateToken }          from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// ─── GET /api/atencion/:casoId ────────────────────────────────
router.get('/:casoId', async (req: Request, res: Response) => {
  try {
    const rows = await query<{
      id: number; tipo_atencion: string; diagnostico_cie10: string | null;
      descripcion: string; medico_responsable: string | null;
      remision_a: string | null; registrado_por: string | null; created_at: string;
    }>(
      `SELECT a.id, a.tipo_atencion, a.diagnostico_cie10, a.descripcion,
              a.medico_responsable, a.remision_a, a.created_at,
              u.nombre AS registrado_por
       FROM   public.atencion a
       LEFT JOIN public.usuario u ON u.id = a.id_usuario
       WHERE  a.id_caso = $1
       ORDER  BY a.created_at DESC`,
      [req.params.casoId]
    );
    return res.json({ data: rows });
  } catch (err) {
    console.error('[Atencion] GET /:casoId:', err);
    return res.status(500).json({ error: 'Error al obtener atenciones' });
  }
});

// ─── POST /api/atencion/:casoId ───────────────────────────────
router.post('/:casoId', async (req: Request, res: Response) => {
  try {
    const {
      tipo_atencion, diagnostico_cie10, descripcion,
      medico_responsable, remision_a,
    } = req.body;

    if (!tipo_atencion || !descripcion) {
      return res.status(400).json({ error: 'Tipo de atención y descripción son requeridos' });
    }

    const inserted = await querySingle<{ id: number }>(
      `INSERT INTO public.atencion
         (id_caso, tipo_atencion, diagnostico_cie10, descripcion,
          medico_responsable, remision_a, id_usuario)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        req.params.casoId,
        tipo_atencion,
        diagnostico_cie10   ?? null,
        descripcion,
        medico_responsable  ?? null,
        remision_a          ?? null,
        req.user!.id_usuario,
      ]
    );

    return res.status(201).json({ id: inserted!.id });
  } catch (err) {
    console.error('[Atencion] POST /:casoId:', err);
    return res.status(500).json({ error: 'Error al registrar atención' });
  }
});

export default router;
