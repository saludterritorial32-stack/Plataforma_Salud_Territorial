/**
 * middleware/roles.ts
 * Stub de compatibilidad — el nuevo schema no usa rol_entidad.
 * Se mantiene para no romper imports futuros.
 */

import { Request, Response, NextFunction } from 'express';

export const ROL = {} as const;
export type RolEntidad = string;

/** No-op en el nuevo schema — todos los usuarios autenticados tienen acceso */
export function requireRol(..._roles: RolEntidad[]) {
  return (_req: Request, _res: Response, next: NextFunction): void => {
    next();
  };
}

/** Requiere que el usuario sea super_usuario (id_superusuario != null) */
export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || !req.user.id_superusuario) {
    res.status(403).json({ error: 'Acceso restringido al administrador del sistema' });
    return;
  }
  next();
}
