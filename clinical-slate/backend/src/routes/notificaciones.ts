/**
 * routes/notificaciones.ts
 *
 * Panel de notificaciones basado en casos registrados.
 *
 * GET  /api/notificaciones        → lista (filtrable por estado, fecha, búsqueda)
 * GET  /api/notificaciones/stats  → contadores para tarjetas y badge
 */

import { Router, Request, Response } from 'express';
import { query }                      from '../config/db';
import { authenticateToken }          from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

// ─── GET /api/notificaciones/stats ──────────────────────────────
// IMPORTANTE: esta ruta va ANTES de '/' para evitar que /:id la capture
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const user      = req.user!;
    const depNombre = user.dependencia ?? '';
    const isAdmin   = !!user.id_superusuario;

    const safeNombre = depNombre.replace(/'/g, "''");

    // Cláusula WHERE para entidades externas
    const depWhere = (!isAdmin && depNombre)
      ? `AND c.observaciones ILIKE '%${safeNombre}%'`
      : '';

    const [global] = await query<{
      total: string; en_proceso: string; cerrado: string; pendiente: string;
    }>(
      `SELECT
         COUNT(*)                                          AS total,
         COUNT(*) FILTER (WHERE c.estado = 'en_proceso')  AS en_proceso,
         COUNT(*) FILTER (WHERE c.estado = 'cerrado')     AS cerrado,
         COUNT(*) FILTER (WHERE c.estado = 'pendiente')   AS pendiente
       FROM public.caso c
       WHERE 1=1 ${depWhere}`
    );

    // Si es entidad externa, contar solo sus casos
    const entidad = (!isAdmin && depNombre)
      ? parseInt(global?.total ?? '0')
      : null;

    return res.json({
      total:      parseInt(global?.total      ?? '0'),
      en_proceso: parseInt(global?.en_proceso ?? '0'),
      cerrado:    parseInt(global?.cerrado    ?? '0'),
      pendiente:  parseInt(global?.pendiente  ?? '0'),
      entidad,
    });
  } catch (err) {
    console.error('[Notificaciones] GET /stats:', err);
    return res.status(500).json({ error: 'Error al obtener estadísticas' });
  }
});

// ─── GET /api/notificaciones ────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const user      = req.user!;
    const depNombre = user.dependencia ?? '';
    const isAdmin   = !!user.id_superusuario;

    const page   = Math.max(1, parseInt(req.query.page  as string) || 1);
    const limit  = Math.min(50, parseInt(req.query.limit as string) || 15);
    const offset = (page - 1) * limit;

    const { estado, fecha_desde, fecha_hasta, busqueda } =
      req.query as Record<string, string>;

    const conditions: string[] = [];
    const params: unknown[]    = [];
    let   pi = 1;

    // Entidad externa: solo sus casos
    if (!isAdmin && depNombre) {
      conditions.push(`c.observaciones ILIKE $${pi++}`);
      params.push(`%${depNombre}%`);
    }

    // Filtros opcionales
    if (estado && ['pendiente','en_proceso','cerrado'].includes(estado)) {
      conditions.push(`c.estado = $${pi++}`);
      params.push(estado);
    }
    if (fecha_desde) {
      conditions.push(`DATE(c.created_at) >= $${pi++}`);
      params.push(fecha_desde);
    }
    if (fecha_hasta) {
      conditions.push(`DATE(c.created_at) <= $${pi++}`);
      params.push(fecha_hasta);
    }
    if (busqueda) {
      conditions.push(
        `(c.codigo ILIKE $${pi} OR c.nombre ILIKE $${pi} OR p.nombre ILIKE $${pi})`
      );
      params.push(`%${busqueda}%`);
      pi++;
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    // Contar total
    const [countRow] = await query<{ total: string }>(
      `SELECT COUNT(*) AS total
       FROM   public.caso c
       LEFT JOIN public.persona p ON p.id = c.id_persona
       ${where}`,
      params
    );

    // Obtener casos con datos de persona y usuario
    const casos = await query<{
      id: number; codigo: string; nombre: string; fecha: string;
      estado: string; ciudad: string | null; observaciones: string | null;
      created_at: string;
      persona_nombre: string | null;
      usuario_nombre: string | null;
    }>(
      `SELECT c.id, c.codigo, c.nombre, c.fecha, c.estado,
              c.ciudad, c.observaciones, c.created_at,
              p.nombre  AS persona_nombre,
              u.nombre  AS usuario_nombre
       FROM   public.caso c
       LEFT JOIN public.persona p ON p.id  = c.id_persona
       LEFT JOIN public.usuario u ON u.id  = c.id_usuario
       ${where}
       ORDER  BY c.created_at DESC
       LIMIT  $${pi} OFFSET $${pi + 1}`,
      [...params, limit, offset]
    );

    // Transformar para el frontend
    const notificaciones = casos.map(c => {
      // Extraer entidades notificadas del campo observaciones
      const notifMatch = c.observaciones?.match(/Notificadas?:\s*([^|]+)/i);
      const entidades  = notifMatch
        ? notifMatch[1].split(',').map(s => s.trim()).filter(Boolean)
        : [];

      return {
        id:                   c.id,
        id_caso:              c.id,
        caso_codigo:          c.codigo,
        motivo:               c.nombre,        // nombre incluye la ruta
        persona_nombre:       c.persona_nombre,
        ciudad:               c.ciudad,
        usuario_nombre:       c.usuario_nombre,
        fecha_generacion:     c.created_at,
        estado:               c.estado,
        entidades_notificadas: entidades,
      };
    });

    const total = parseInt(countRow?.total ?? '0');

    return res.json({
      data: notificaciones,
      meta: {
        total,
        page,
        limit,
        pages:             Math.ceil(total / limit),
        pendientes_propias: notificaciones.filter(n => n.estado === 'en_proceso').length,
      },
    });

  } catch (err) {
    console.error('[Notificaciones] GET /:', err);
    return res.status(500).json({ error: 'Error al obtener notificaciones' });
  }
});

export default router;
