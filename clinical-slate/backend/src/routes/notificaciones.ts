/**
 * routes/notificaciones.ts
 * GET   /api/notificaciones            — Lista (filtrada por rol)
 * PATCH /api/notificaciones/:id/estado — Confirmar / rechazar
 */

import { Router, Request, Response } from 'express';
import { query, querySingle }         from '../config/db';
import { authenticateToken }          from '../middleware/auth';
import { ROL }                        from '../middleware/roles';

const router = Router();
router.use(authenticateToken);

// ════════════════════════════════════════════════════════════════
// GET /api/notificaciones — Lista paginada
// ════════════════════════════════════════════════════════════════
router.get('/', async (req: Request, res: Response) => {
  try {
    const {
      estado, id_caso, fecha_desde, fecha_hasta,
      page = '1', limit = '20',
    } = req.query;

    const pageNum  = Math.max(1, parseInt(page as string));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string)));
    const offset   = (pageNum - 1) * limitNum;

    const user       = req.user!;
    const isAdmin    = user.rol_entidad === ROL.SECRETARIA_SALUD;
    const params: unknown[] = [];
    const conditions: string[] = [];

    // REGLA CRÍTICA: secretaria_salud ve todo; otros solo sus notificaciones
    if (!isAdmin) {
      params.push(user.id_entidad);
      conditions.push(`n.id_entidad = $${params.length}`);
    }

    if (estado) {
      params.push(estado);
      conditions.push(`n.estado = $${params.length}`);
    }
    if (id_caso) {
      params.push(id_caso);
      conditions.push(`n.id_caso = $${params.length}`);
    }
    if (fecha_desde) {
      params.push(fecha_desde);
      conditions.push(`n.fecha_generacion >= $${params.length}`);
    }
    if (fecha_hasta) {
      params.push(fecha_hasta);
      conditions.push(`n.fecha_generacion <= $${params.length}::date + 1`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const totalRow = await querySingle<{ total: string }>(
      `SELECT COUNT(*) AS total
       FROM notificacion n
       JOIN entidad e ON e.id = n.id_entidad
       ${where}`,
      params
    );

    params.push(limitNum, offset);

    const rows = await query<any>(
      `SELECT n.id, n.id_caso, n.motivo, n.tipo_notificacion,
              n.estado, n.observaciones_receptor,
              n.fecha_generacion, n.fecha_envio, n.fecha_confirmacion,
              e.nombre AS entidad_nombre, e.rol AS entidad_rol,
              e.sector AS entidad_sector,
              c.codigo AS caso_codigo, c.nombre AS caso_nombre,
              c.tipo_evento, c.sector_ciudad
       FROM notificacion n
       JOIN entidad e ON e.id = n.id_entidad
       JOIN caso    c ON c.id = n.id_caso
       ${where}
       ORDER BY
         CASE n.estado
           WHEN 'pendiente'   THEN 1
           WHEN 'enviada'     THEN 2
           WHEN 'confirmada'  THEN 3
           WHEN 'rechazada'   THEN 4
         END,
         n.fecha_generacion DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    // Contar pendientes propias del usuario (para badge en UI)
    const pendientesRow = await querySingle<{ total: string }>(
      `SELECT COUNT(*) AS total FROM notificacion
       WHERE id_entidad = $1 AND estado = 'pendiente'`,
      [user.id_entidad]
    );

    return res.json({
      data: rows,
      meta: {
        total:     parseInt(totalRow?.total ?? '0'),
        page:      pageNum,
        limit:     limitNum,
        pages:     Math.ceil(parseInt(totalRow?.total ?? '0') / limitNum),
        pendientes_propias: parseInt(pendientesRow?.total ?? '0'),
      },
    });
  } catch (err) {
    console.error('[Notificaciones] GET /:', err);
    return res.status(500).json({ error: 'Error al obtener notificaciones' });
  }
});

// ════════════════════════════════════════════════════════════════
// PATCH /api/notificaciones/:id/estado — Confirmar o rechazar
// ════════════════════════════════════════════════════════════════
router.patch('/:id/estado', async (req: Request, res: Response) => {
  try {
    const { estado, observaciones_receptor } = req.body as {
      estado?: string;
      observaciones_receptor?: string;
    };

    const estadosValidos = ['confirmada', 'rechazada'];
    if (!estado || !estadosValidos.includes(estado)) {
      return res.status(400).json({
        error: `estado inválido. Valores permitidos: ${estadosValidos.join(', ')}`,
      });
    }

    // Cargar notificación con id_entidad
    const notif = await querySingle<{
      id: number;
      id_entidad: number;
      estado: string;
      id_caso: number;
    }>(
      `SELECT id, id_entidad, estado, id_caso
       FROM notificacion WHERE id = $1`,
      [req.params.id]
    );

    if (!notif) return res.status(404).json({ error: 'Notificación no encontrada' });

    // Verificar que el usuario pertenece a la entidad destinataria
    const user = req.user!;
    if (user.id_entidad !== notif.id_entidad) {
      return res.status(403).json({
        error: 'Solo la entidad destinataria puede gestionar esta notificación',
      });
    }

    // No permitir cambiar estado de notificaciones ya confirmadas o rechazadas
    if (['confirmada', 'rechazada'].includes(notif.estado)) {
      return res.status(409).json({
        error: `No se puede cambiar el estado de una notificación ya ${notif.estado}`,
      });
    }

    await querySingle(
      `UPDATE notificacion
       SET estado = $1,
           observaciones_receptor = $2,
           fecha_confirmacion = NOW(),
           id_usuario_confirma = $3
       WHERE id = $4`,
      [estado, observaciones_receptor ?? null, user.id_usuario, notif.id]
    );

    // Si fue rechazada, notificar a secretaria_salud para revisión
    if (estado === 'rechazada') {
      console.warn(
        `[Notificaciones] Notificación #${notif.id} RECHAZADA por entidad ${user.id_entidad} ` +
        `en caso #${notif.id_caso}. Motivo: ${observaciones_receptor ?? 'sin motivo'}`
      );
      // TODO: En producción, enviar email/push a secretaria_salud
    }

    return res.json({
      message: `Notificación ${estado} correctamente`,
      id: notif.id,
      nuevo_estado: estado,
    });
  } catch (err) {
    console.error('[Notificaciones] PATCH /:id/estado:', err);
    return res.status(500).json({ error: 'Error al actualizar notificación' });
  }
});

export default router;
