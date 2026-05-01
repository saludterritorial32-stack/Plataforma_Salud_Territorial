import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

// ─── JWT Payload — nuevo schema (usuario + dependencia) ───────
export interface JwtPayload {
  id_usuario:      number;
  nombre:          string;
  id_dependencia:  number | null;
  dependencia:     string | null;
  id_superusuario: number | null;
  is_externo:      boolean;   // true = entidad externa (sin acceso admin)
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
