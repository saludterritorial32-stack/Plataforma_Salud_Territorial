import path   from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { testConnection } from './config/db';

// Importar rutas
import authRoutes           from './routes/auth';
import casosRoutes          from './routes/casos';
import notificacionesRoutes from './routes/notificaciones';
import dashboardRoutes      from './routes/dashboard';

const app  = express();
const PORT = process.env.PORT ?? 3000;

// ─── Middleware global ─────────────────────────────────────────────────────
app.use(helmet());

// CORS: en desarrollo permite cualquier origen (Live Server en cualquier puerto)
// En producción parsea la lista separada por comas del .env
const corsOrigin = process.env.NODE_ENV === 'development'
  ? true   // true = refleja el Origin del request (permite cualquier origen)
  : (process.env.CORS_ORIGIN ?? '*').split(',').map(o => o.trim());

app.use(cors({
  origin: corsOrigin,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('combined'));
}

// ─── Rutas de la API ───────────────────────────────────────────────────────
app.use('/api/auth',            authRoutes);
app.use('/api/casos',           casosRoutes);       // incluye /seguimiento y /atencion anidados
app.use('/api/notificaciones',  notificacionesRoutes);
app.use('/api/dashboard',       dashboardRoutes);
app.use('/api/reportes',        dashboardRoutes);  // /notificaciones-por-entidad, /casos-por-sector

// ─── Salud del servidor ────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    env: process.env.NODE_ENV ?? 'development',
  });
});

// ─── 404 ──────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// ─── Error handler global ─────────────────────────────────────────────────
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Server] Error no manejado:', err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// ─── Arranque ─────────────────────────────────────────────────────────────
async function bootstrap(): Promise<void> {
  await testConnection();
  app.listen(PORT, () => {
    console.log(`[Server] Clinical Slate API corriendo en puerto ${PORT}`);
    console.log(`[Server] Ambiente: ${process.env.NODE_ENV ?? 'development'}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Server] Error durante el arranque:', err);
  process.exit(1);
});

export default app;
