import { Request, Response, NextFunction } from 'express';

// ─── Roles del sistema (alineados a rol_entidad_enum en BD) ──
export const ROL = {
  SECRETARIA_SALUD:  'secretaria_salud',
  POLICIA:           'policia',
  IPS:               'ips',
  EAPB:              'eapb',
  MEDICINA_LEGAL:    'medicina_legal',
  INSPECCION_POLICIA:'inspeccion_policia',
  COMISARIA_FAMILIA: 'comisaria_familia',
  FISCALIA:          'fiscalia',
  SECRETARIA_MUJER:  'secretaria_mujer',
} as const;

export type RolEntidad = typeof ROL[keyof typeof ROL];

/**
 * Middleware: verifica que el usuario tenga uno de los roles permitidos.
 * El rol se extrae del JWT (campo rol_entidad).
 */
export function requireRol(...roles: RolEntidad[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'No autenticado' });
      return;
    }
    if (!roles.includes(req.user.rol_entidad as RolEntidad)) {
      res.status(403).json({
        error: 'Acceso denegado. Su rol no tiene permisos para esta operación.',
        roles_permitidos: roles,
        rol_actual: req.user.rol_entidad,
      });
      return;
    }
    next();
  };
}

/**
 * Middleware: verifica que sea secretaria_salud (superadmin).
 */
export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user || req.user.rol_entidad !== ROL.SECRETARIA_SALUD) {
    res.status(403).json({ error: 'Acceso restringido al administrador del sistema' });
    return;
  }
  next();
}
