import { Router, Request, Response } from 'express';
import { query, querySingle } from '../config/db';
import { authenticateToken } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// ─── GET /api/seguimiento/:casoId — Historial de un caso ───────────────────
router.get('/:casoId', async (req: Request, res: Response) => {
  try {
    const rows = await query(
      `SELECT s.id, s.fecha, s.tipo_seguimiento, s.descripcion,
              s.resultado, s.proxima_cita, u.nombre_display AS registrado_por
       FROM seguimiento s
       JOIN usuarios u ON s.registrado_por_id = u.id
       WHERE s.caso_id = $1
       ORDER BY s.fecha DESC`,
      [req.params.casoId]
    );

    return res.json({ data: rows });
  } catch (err) {
    console.error('[Seguimiento] GET /:casoId:', err);
    return res.status(500).json({ error: 'Error al obtener seguimiento' });
  }
});

// ─── POST /api/seguimiento/:casoId — Agregar entrada ───────────────────────
router.post('/:casoId', async (req: Request, res: Response) => {
  try {
    const {
      tipo_seguimiento,
      descripcion,
      resultado,
      proxima_cita,
    } = req.body;

    if (!tipo_seguimiento || !descripcion) {
      return res.status(400).json({
        error: 'Tipo de seguimiento y descripción son requeridos',
      });
    }

    const result = await querySingle<{ id: number }>(
      `INSERT INTO seguimiento
         (caso_id, tipo_seguimiento, descripcion, resultado, proxima_cita,
          registrado_por_id, fecha)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       RETURNING id`,
      [
        req.params.casoId,
        tipo_seguimiento,
        descripcion,
        resultado ?? null,
        proxima_cita ?? null,
        req.user!.id_usuario,
      ]
    );

    // Actualizar estado del caso si se indica
    if (req.body.nuevo_estado) {
      await querySingle(
        `UPDATE casos SET estado = $1, updated_at = NOW() WHERE id = $2`,
        [req.body.nuevo_estado, req.params.casoId]
      );
    }

    return res.status(201).json({ id: result!.id, message: 'Seguimiento registrado' });
  } catch (err) {
    console.error('[Seguimiento] POST /:casoId:', err);
    return res.status(500).json({ error: 'Error al registrar seguimiento' });
  }
});

// ─── GET /api/seguimiento/:casoId/:id — Entrada específica ─────────────────
router.get('/:casoId/:id', async (req: Request, res: Response) => {
  try {
    const row = await querySingle<any>(
      `SELECT s.*, u.nombre_display AS registrado_por
       FROM seguimiento s
       JOIN usuarios u ON s.registrado_por_id = u.id
       WHERE s.id = $1 AND s.caso_id = $2`,
      [req.params.id, req.params.casoId]
    );

    if (!row) return res.status(404).json({ error: 'Entrada de seguimiento no encontrada' });

    return res.json(row);
  } catch (err) {
    console.error('[Seguimiento] GET /:casoId/:id:', err);
    return res.status(500).json({ error: 'Error al obtener entrada de seguimiento' });
  }
});

export default router;
