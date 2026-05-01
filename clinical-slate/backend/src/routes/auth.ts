/**
 * routes/auth.ts — Nuevo schema
 * POST /api/auth/login  → busca en tabla usuario (JOIN dependencia)
 * GET  /api/auth/me     → retorna datos frescos
 * POST /api/auth/logout → stateless
 */

import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt    from 'jsonwebtoken';
import { querySingle } from '../config/db';
import { authenticateToken } from '../middleware/auth';
import { JWT_EXPIRES_IN } from '../config/constants';

const router = Router();

// ─── POST /api/auth/login ──────────────────────────────────────
router.post('/login', async (req: Request, res: Response) => {
  try {
    const { correo, password } = req.body as { correo?: string; password?: string };

    if (!correo || !password) {
      return res.status(400).json({ error: 'Correo y contraseña son requeridos' });
    }

    const user = await querySingle<{
      id:             number;
      nombre:         string;
      correo:         string;
      password_hash:  string;
      activo:         boolean;
      id_dependencia: number | null;
      dependencia:    string | null;
      id_superusuario:number | null;
    }>(
      `SELECT u.id, u.nombre, u.correo, u.password_hash, u.activo,
              u.id_dependencia, d.nombre AS dependencia,
              u.id_superusuario
       FROM   public.usuario u
       LEFT JOIN public.dependencia d ON d.id = u.id_dependencia
       WHERE  u.correo = $1
       LIMIT 1`,
      [correo.trim().toLowerCase()]
    );

    if (!user || !user.activo) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const isExterno = user.id_superusuario === null;

    const secret  = process.env.JWT_SECRET!;
    const payload = {
      id_usuario:      user.id,
      nombre:          user.nombre,
      id_dependencia:  user.id_dependencia,
      dependencia:     user.dependencia,
      id_superusuario: user.id_superusuario,
      is_externo:      isExterno,
    };

    const token = jwt.sign(payload, secret, { expiresIn: JWT_EXPIRES_IN });

    // Registrar último acceso
    await querySingle(
      `UPDATE public.usuario SET ultimo_acceso = NOW() WHERE id = $1`,
      [user.id]
    );

    return res.json({
      token,
      user: {
        id:              user.id,
        nombre:          user.nombre,
        correo:          user.correo,
        id_dependencia:  user.id_dependencia,
        dependencia:     user.dependencia,
        id_superusuario: user.id_superusuario,
        is_externo:      isExterno,
      },
    });
  } catch (err) {
    console.error('[Auth] Error login:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ─── GET /api/auth/me ─────────────────────────────────────────
router.get('/me', authenticateToken, async (req: Request, res: Response) => {
  try {
    const user = await querySingle<{
      id: number; nombre: string; correo: string; activo: boolean;
      id_dependencia: number | null; dependencia: string | null;
      id_superusuario: number | null; ultimo_acceso: string;
    }>(
      `SELECT u.id, u.nombre, u.correo, u.activo,
              u.id_dependencia, d.nombre AS dependencia,
              u.id_superusuario, u.ultimo_acceso
       FROM   public.usuario u
       LEFT JOIN public.dependencia d ON d.id = u.id_dependencia
       WHERE  u.id = $1`,
      [req.user!.id_usuario]
    );

    if (!user || !user.activo) {
      return res.status(401).json({ error: 'Usuario inactivo' });
    }

    return res.json({ user });
  } catch (err) {
    console.error('[Auth] Error /me:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ─── POST /api/auth/logout ────────────────────────────────────
router.post('/logout', authenticateToken, (_req: Request, res: Response) => {
  return res.json({ message: 'Sesión cerrada correctamente' });
});

export default router;
