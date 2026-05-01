import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

// ─── JWT Payload — alineado al nuevo schema ───────────────────
export interface JwtPayload {
  id_usuario:  number;
  nombre:      string;
  rol_entidad: string;   // Valor de rol_entidad_enum (minúsculas)
  id_entidad:  number;
  sector:      string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

// ─── Middleware: verificar token Bearer ───────────────────────
export function authenticateToken(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers['authorization'];
  const token = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7)
    : null;

  if (!token) {
    res.status(401).json({ error: 'Token de autenticación requerido' });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error('[Auth] JWT_SECRET no configurado');
    res.status(500).json({ error: 'Error interno de configuración' });
    return;
  }

  try {
    const decoded = jwt.verify(token, secret) as JwtPayload;
    req.user = decoded;
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      res.status(401).json({ error: 'Sesión expirada. Por favor inicie sesión nuevamente.' });
    } else {
      res.status(403).json({ error: 'Token inválido' });
    }
  }
}
