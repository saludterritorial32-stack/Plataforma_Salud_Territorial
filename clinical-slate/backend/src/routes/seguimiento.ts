/**
 * routes/seguimiento.ts  — Schema v2
 *
 * GET  /api/seguimiento/:casoId        → historial del caso
 * POST /api/seguimiento/:casoId        → agregar entrada
 */

import { Router, Request, Response } from 'express';
import { query, querySingle }         from '../config/db';
import { authenticateToken }          from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// ─── GET /api/seguimiento/:casoId ────────────────────────────
router.get('/:casoId', async (req: Request, res: Response) => {
  try {
    const rows = await query<{
      id: number; tipo_seguimiento: string; descripcion: string;
      resultado: string | null; proxima_cita: string | null;
      registrado_por: string | null; created_at: string;
    }>(
      `SELECT s.id, s.tipo_seguimiento, s.descripcion,
              s.resultado, s.proxima_cita, s.created_at,
              u.nombre AS registrado_por
       FROM   public.seguimiento s
       LEFT JOIN public.usuario u ON u.id = s.id_usuario
       WHERE  s.id_caso = $1
       ORDER  BY s.created_at DESC`,
      [req.params.casoId]
    );
    return res.json({ data: rows });
  } catch (err) {
    console.error('[Seguimiento] GET /:casoId:', err);
    return res.status(500).json({ error: 'Error al obtener seguimiento' });
  }
});

// ─── POST /api/seguimiento/:casoId ───────────────────────────
router.post('/:casoId', async (req: Request, res: Response) => {
  try {
    const { tipo_seguimiento, descripcion, resultado, proxima_cita, nuevo_estado } = req.body;

    if (!tipo_seguimiento || !descripcion) {
      return res.status(400).json({ error: 'Tipo y descripción son requeridos' });
    }

    const inserted = await querySingle<{ id: number }>(
      `INSERT INTO public.seguimiento
         (id_caso, tipo_seguimiento, descripcion, resultado, proxima_cita, id_usuario)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        req.params.casoId,
        tipo_seguimiento,
        descripcion,
        resultado   ?? null,
        proxima_cita ?? null,
        req.user!.id_usuario,
      ]
    );

    // Actualizar estado del caso si se indica
    if (nuevo_estado && ['pendiente','en_proceso','cerrado'].includes(nuevo_estado)) {
      await querySingle(
        `UPDATE public.caso SET estado = $1, updated_at = NOW() WHERE id = $2`,
        [nuevo_estado, req.params.casoId]
      );
    }

    return res.status(201).json({ id: inserted!.id });
  } catch (err) {
    console.error('[Seguimiento] POST /:casoId:', err);
    return res.status(500).json({ error: 'Error al registrar seguimiento' });
  }
});

export default router;
