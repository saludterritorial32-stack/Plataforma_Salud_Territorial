// ─────────────────────────────────────────────
// RUTAS DE ATENCIÓN
// ─────────────────────────────────────────────
export enum RutaAtencion {
  VIOLENCIA    = 'VIOLENCIA',
  SUSTANCIAS   = 'SUSTANCIAS_PSICOACTIVAS',
  SUICIDIO     = 'CONDUCTA_SUICIDA',
}

// ─────────────────────────────────────────────
// ENTIDADES / ACTORES DEL SISTEMA
// ─────────────────────────────────────────────
export enum Entidad {
  SECRETARIA_SALUD   = 'SECRETARIA_SALUD',
  POLICIA_NACIONAL   = 'POLICIA_NACIONAL',
  IPS                = 'IPS',
  EAPB               = 'EAPB',
  MEDICINA_LEGAL     = 'MEDICINA_LEGAL',
  INSPECCION_POLICIA = 'INSPECCION_POLICIA',
  COMISARIA_FAMILIA  = 'COMISARIA_FAMILIA',
  FISCALIA           = 'FISCALIA',
  SECRETARIA_MUJER   = 'SECRETARIA_MUJER',
}

// ─────────────────────────────────────────────
// SECTORES GEOGRÁFICOS — COMISARÍAS DE FAMILIA
// ─────────────────────────────────────────────
export enum SectorGeografico {
  NORTE      = 'NORTE',
  SUR        = 'SUR',
  ORIENTE    = 'ORIENTE',
  OCCIDENTE  = 'OCCIDENTE',
  CENTRO     = 'CENTRO',
  RURAL      = 'RURAL',
}

// ─────────────────────────────────────────────
// ESTADOS DE UN CASO
// ─────────────────────────────────────────────
export enum EstadoCaso {
  BORRADOR    = 'BORRADOR',
  ABIERTO     = 'ABIERTO',
  EN_PROCESO  = 'EN_PROCESO',
  CERRADO     = 'CERRADO',
  ARCHIVADO   = 'ARCHIVADO',
}

// ─────────────────────────────────────────────
// ESTADO DE UNA NOTIFICACIÓN
// ─────────────────────────────────────────────
export enum EstadoNotificacion {
  PENDIENTE  = 'PENDIENTE',
  VISTA      = 'VISTA',
  GESTIONADA = 'GESTIONADA',
  RECHAZADA  = 'RECHAZADA',
}

// ─────────────────────────────────────────────
// TIPOS DE VIOLENCIA
// ─────────────────────────────────────────────
export enum TipoViolencia {
  FISICA     = 'FISICA',
  PSICOLOGICA = 'PSICOLOGICA',
  SEXUAL     = 'SEXUAL',
  ECONOMICA  = 'ECONOMICA',
  NEGLIGENCIA = 'NEGLIGENCIA',
  OTRAS      = 'OTRAS',
}

// ─────────────────────────────────────────────
// REGLAS: entidades que reciben notificación por ruta
// ─────────────────────────────────────────────
export const NOTIFICACION_RULES: Record<RutaAtencion, Entidad[]> = {
  [RutaAtencion.VIOLENCIA]: [
    Entidad.POLICIA_NACIONAL,
    Entidad.IPS,
    Entidad.EAPB,
    Entidad.MEDICINA_LEGAL,
    Entidad.INSPECCION_POLICIA,
    Entidad.COMISARIA_FAMILIA,
    Entidad.FISCALIA,
    Entidad.SECRETARIA_MUJER,
  ],
  [RutaAtencion.SUSTANCIAS]: [
    Entidad.IPS,
    Entidad.EAPB,
    Entidad.POLICIA_NACIONAL,
  ],
  [RutaAtencion.SUICIDIO]: [
    Entidad.IPS,
    Entidad.EAPB,
    Entidad.MEDICINA_LEGAL,
  ],
};

// ─────────────────────────────────────────────
// JWT
// ─────────────────────────────────────────────
export const JWT_EXPIRES_IN = '8h';
export const BCRYPT_SALT_ROUNDS = 12;

// ─────────────────────────────────────────────
// PAGINACIÓN POR DEFECTO
// ─────────────────────────────────────────────
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE     = 100;
