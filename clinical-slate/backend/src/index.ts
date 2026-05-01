import path   from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import express from 'express';
import cors    from 'cors';
import helmet  from 'helmet';
import morgan  from 'morgan';
import { testConnection, runMigrations } from './config/db';

// ─── Rutas activas (nuevo schema) ─────────────────────────────
import authRoutes           from './routes/auth';
import casosRoutes          from './routes/casos';
import notificacionesRoutes from './routes/notificaciones';
import dashboardRoutes      from './routes/dashboard';
import seguimientoRoutes    from './routes/seguimiento';
import atencionRoutes       from './routes/atencion';

const app  = express();
const PORT = process.env.PORT ?? 3000;

// ─── Middleware global ─────────────────────────────────────────
app.use(helmet());

// CORS: en desarrollo acepta cualquier origen (Live Server)
const corsOrigin = process.env.NODE_ENV === 'development'
  ? true
  : (process.env.CORS_ORIGIN ?? '*').split(',').map(o => o.trim());

app.use(cors({
  origin:         corsOrigin,
  methods:        ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials:    true,
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined'));
}

// ─── Rutas API ─────────────────────────────────────────────────
app.use('/api/auth',           authRoutes);
app.use('/api/casos',          casosRoutes);
app.use('/api/notificaciones', notificacionesRoutes);
app.use('/api/dashboard',      dashboardRoutes);
app.use('/api/seguimiento',    seguimientoRoutes);
app.use('/api/atencion',       atencionRoutes);

// Módulos pendientes (stub)
const wip = (_req: express.Request, res: express.Response) =>
  res.status(503).json({ error: 'Módulo en construcción', available: false });

app.use('/api/reportes', wip);

// ─── Health check ──────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({
    status:    'ok',
    version:   '2.0.0',
    timestamp: new Date().toISOString(),
    env:       process.env.NODE_ENV ?? 'development',
    schema:    'nuevo (supabase)',
  });
});

// ─── 404 ───────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// ─── Error handler global ──────────────────────────────────────
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Server] Error no manejado:', err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// ─── Arranque ──────────────────────────────────────────────────
async function bootstrap(): Promise<void> {
  await testConnection();
  await runMigrations();        // ← crea tablas nuevas si no existen
  app.listen(PORT, () => {
    console.log(`[Server] Clinical Slate API v2 corriendo en puerto ${PORT}`);
    console.log(`[Server] Ambiente: ${process.env.NODE_ENV ?? 'development'}`);
    console.log(`[Server] BD: Supabase`);
  });
}

bootstrap().catch((err) => {
  console.error('[Server] Error durante el arranque:', err);
  process.exit(1);
});

export default app;
