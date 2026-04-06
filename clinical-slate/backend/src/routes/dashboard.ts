/**
 * routes/dashboard.ts
 * GET /api/dashboard/stats                        — KPIs principales
 * GET /api/reportes/notificaciones-por-entidad    — Reporte notif x entidad
 * GET /api/reportes/casos-por-sector              — Reporte geográfico
 *
 * Todos restringidos a secretaria_salud.
 */

import { Router, Request, Response } from 'express';
import { query, querySingle }        from '../config/db';
import { authenticateToken }         from '../middleware/auth';
import { requireAdmin }              from '../middleware/roles';

const router = Router();
router.use(authenticateToken);
router.use(requireAdmin);

// ════════════════════════════════════════════════════════════════
// GET /api/dashboard/stats
// ════════════════════════════════════════════════════════════════
router.get('/stats', async (_req: Request, res: Response) => {
  try {
    const [
      totalRow, abiertosRow, cerradosRow,
      porTipoRows, notifPendRow, semanaRow, tendenciaRows,
    ] = await Promise.all([

      // Total casos
      querySingle<{ total: string }>(
        `SELECT COUNT(*) AS total FROM caso`
      ),

      // Casos abiertos (pendiente + en_proceso)
      querySingle<{ total: string }>(
        `SELECT COUNT(*) AS total FROM caso WHERE estado IN ('pendiente','en_proceso')`
      ),

      // Casos cerrados
      querySingle<{ total: string }>(
        `SELECT COUNT(*) AS total FROM caso WHERE estado = 'cerrado'`
      ),

      // Casos por tipo de evento
      query<{ tipo_evento: string; total: string }>(
        `SELECT tipo_evento, COUNT(*) AS total FROM caso GROUP BY tipo_evento`
      ),

      // Notificaciones pendientes
      querySingle<{ total: string }>(
        `SELECT COUNT(*) AS total FROM notificacion WHERE estado = 'pendiente'`
      ),

      // Casos última semana
      querySingle<{ total: string }>(
        `SELECT COUNT(*) AS total FROM caso
         WHERE fecha_registro >= NOW() - INTERVAL '7 days'`
      ),

      // Tendencia mensual — últimos 12 meses
      query<{ mes: string; total: string }>(
        `SELECT TO_CHAR(DATE_TRUNC('month', fecha_registro), 'YYYY-MM') AS mes,
                COUNT(*) AS total
         FROM caso
         WHERE fecha_registro >= NOW() - INTERVAL '12 months'
         GROUP BY DATE_TRUNC('month', fecha_registro)
         ORDER BY DATE_TRUNC('month', fecha_registro)`
      ),
    ]);

    // Construir objeto por_tipo
    const porTipo: Record<string, number> = {
      violencia: 0, sustancias: 0, suicidio: 0,
    };
    for (const r of porTipoRows) {
      porTipo[r.tipo_evento] = parseInt(r.total);
    }

    return res.json({
      total_casos:               parseInt(totalRow?.total    ?? '0'),
      casos_abiertos:            parseInt(abiertosRow?.total ?? '0'),
      casos_cerrados:            parseInt(cerradosRow?.total ?? '0'),
      por_tipo:                  porTipo,
      notificaciones_pendientes: parseInt(notifPendRow?.total ?? '0'),
      casos_ultima_semana:       parseInt(semanaRow?.total    ?? '0'),
      tendencia_mensual:         tendenciaRows.map(r => ({
        mes:   r.mes,
        total: parseInt(r.total),
      })),
    });
  } catch (err) {
    console.error('[Dashboard] GET /stats:', err);
    return res.status(500).json({ error: 'Error al obtener estadísticas' });
  }
});

// ════════════════════════════════════════════════════════════════
// GET /api/reportes/notificaciones-por-entidad
// ════════════════════════════════════════════════════════════════
router.get('/notificaciones-por-entidad', async (_req: Request, res: Response) => {
  try {
    const rows = await query<{
      entidad_nombre: string;
      entidad_rol:    string;
      total_enviadas: string;
      confirmadas:    string;
      pendientes:     string;
      rechazadas:     string;
    }>(
      `SELECT
         e.nombre  AS entidad_nombre,
         e.rol     AS entidad_rol,
         COUNT(*)                                        AS total_enviadas,
         COUNT(*) FILTER (WHERE n.estado = 'confirmada') AS confirmadas,
         COUNT(*) FILTER (WHERE n.estado = 'pendiente')  AS pendientes,
         COUNT(*) FILTER (WHERE n.estado = 'rechazada')  AS rechazadas
       FROM notificacion n
       JOIN entidad e ON e.id = n.id_entidad
       GROUP BY e.id, e.nombre, e.rol
       ORDER BY total_enviadas DESC`
    );

    return res.json({
      data: rows.map(r => ({
        entidad_nombre: r.entidad_nombre,
        entidad_rol:    r.entidad_rol,
        total_enviadas: parseInt(r.total_enviadas),
        confirmadas:    parseInt(r.confirmadas),
        pendientes:     parseInt(r.pendientes),
        rechazadas:     parseInt(r.rechazadas),
        tasa_confirmacion:
          parseInt(r.total_enviadas) > 0
            ? Math.round((parseInt(r.confirmadas) / parseInt(r.total_enviadas)) * 100)
            : 0,
      })),
    });
  } catch (err) {
    console.error('[Reportes] GET /notificaciones-por-entidad:', err);
    return res.status(500).json({ error: 'Error al obtener reporte' });
  }
});

// ════════════════════════════════════════════════════════════════
// GET /api/reportes/casos-por-sector
// ════════════════════════════════════════════════════════════════
router.get('/casos-por-sector', async (_req: Request, res: Response) => {
  try {
    const rows = await query<{
      sector_ciudad: string;
      total_casos:   string;
      violencia:     string;
      sustancias:    string;
      suicidio:      string;
    }>(
      `SELECT
         COALESCE(sector_ciudad::text, 'sin_sector') AS sector_ciudad,
         COUNT(*)                                              AS total_casos,
         COUNT(*) FILTER (WHERE tipo_evento = 'violencia')    AS violencia,
         COUNT(*) FILTER (WHERE tipo_evento = 'sustancias')   AS sustancias,
         COUNT(*) FILTER (WHERE tipo_evento = 'suicidio')     AS suicidio
       FROM caso
       GROUP BY sector_ciudad
       ORDER BY total_casos DESC`
    );

    return res.json({
      data: rows.map(r => ({
        sector:       r.sector_ciudad,
        total_casos:  parseInt(r.total_casos),
        por_tipo: {
          violencia:  parseInt(r.violencia),
          sustancias: parseInt(r.sustancias),
          suicidio:   parseInt(r.suicidio),
        },
      })),
    });
  } catch (err) {
    console.error('[Reportes] GET /casos-por-sector:', err);
    return res.status(500).json({ error: 'Error al obtener reporte por sector' });
  }
});

export default router;
