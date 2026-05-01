/**
 * routes/auth.ts
 * POST /api/auth/login   — Login con correo + password
 * GET  /api/auth/me      — Datos del usuario autenticado
 * POST /api/auth/logout  — Cierra sesión (stateless: instrucción al cliente)
 */

import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt    from 'jsonwebtoken';
import { querySingle } from '../config/db';
import { authenticateToken } from '../middleware/auth';
import { JWT_EXPIRES_IN } from '../config/constants';

const router = Router();

// ─── POST /api/auth/login ─────────────────────────────────────
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { correo, password } = req.body as { correo?: string; password?: string };

    if (!correo || !password) {
      return res.status(400).json({ error: 'Correo y contraseña son requeridos' });
    }

    // Buscar usuario con JOIN a entidad para obtener rol y sector
    const user = await querySingle<{
      id:           number;
      nombre:       string;
      correo:       string;
      password_hash:string;
      activo:       boolean;
      id_entidad:   number;
      rol_entidad:  string;
      sector:       string | null;
    }>(
      `SELECT u.id, u.nombre, u.correo, u.password_hash, u.activo,
              u.id_entidad,
              e.rol  AS rol_entidad,
              e.sector
       FROM   usuario u
       JOIN   entidad e ON e.id = u.id_entidad
       WHERE  u.correo = $1
       LIMIT 1`,
      [correo.trim().toLowerCase()]
    );

    if (!user || !user.activo) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const secret = process.env.JWT_SECRET!;
    const payload = {
      id_usuario:  user.id,
      nombre:      user.nombre,
      rol_entidad: user.rol_entidad,
      id_entidad:  user.id_entidad,
      sector:      user.sector,
    };

    const token = jwt.sign(payload, secret, { expiresIn: JWT_EXPIRES_IN });

    // Registrar último acceso
    await querySingle(
      `UPDATE usuario SET ultimo_acceso = NOW() WHERE id = $1`,
      [user.id]
    );

    return res.json({
      token,
      user: {
        id:          user.id,
        nombre:      user.nombre,
        correo:      user.correo,
        rol_entidad: user.rol_entidad,
        id_entidad:  user.id_entidad,
        sector:      user.sector,
      },
    });
  } catch (err) {
    console.error('[Auth] Error en login:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ─── GET /api/auth/me ─────────────────────────────────────────
router.get('/me', authenticateToken, async (req: Request, res: Response) => {
  try {
    // Devuelve datos frescos de BD (por si cambió nombre o estado)
    const user = await querySingle<{
      id: number; nombre: string; correo: string; activo: boolean;
      id_entidad: number; ultimo_acceso: string;
      rol_entidad: string; sector: string | null; nombre_entidad: string;
    }>(
      `SELECT u.id, u.nombre, u.correo, u.activo, u.id_entidad, u.ultimo_acceso,
              e.rol AS rol_entidad, e.sector, e.nombre AS nombre_entidad
       FROM   usuario u
       JOIN   entidad e ON e.id = u.id_entidad
       WHERE  u.id = $1`,
      [req.user!.id_usuario]
    );

    if (!user || !user.activo) {
      return res.status(401).json({ error: 'Usuario no activo' });
    }

    return res.json({ user });
  } catch (err) {
    console.error('[Auth] Error en /me:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ─── POST /api/auth/logout ────────────────────────────────────
router.post('/logout', authenticateToken, (_req: Request, res: Response) => {
  // JWT es stateless. El cliente debe eliminar el token localmente.
  // Para invalidación inmediata en producción, agregar blacklist en Redis.
  return res.json({ message: 'Sesión cerrada correctamente' });
});

export default router;
