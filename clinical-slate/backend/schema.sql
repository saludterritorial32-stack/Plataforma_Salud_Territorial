-- ─── EXTENSIONES ────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─── ENUMS ──────────────────────────────────────────────
CREATE TYPE tipo_documento_enum AS ENUM 
  ('CC','TI','CE','PASAPORTE','RC','NIT');

CREATE TYPE sexo_enum AS ENUM 
  ('masculino','femenino','intersexual');

CREATE TYPE estado_caso_enum AS ENUM 
  ('pendiente','en_proceso','cerrado');

CREATE TYPE tipo_evento_enum AS ENUM 
  ('violencia','sustancias','suicidio');

CREATE TYPE rol_entidad_enum AS ENUM (
  'secretaria_salud',    -- Superusuario / admin total
  'policia',
  'ips',
  'eapb',
  'medicina_legal',
  'inspeccion_policia',
  'comisaria_familia',
  'fiscalia',
  'secretaria_mujer'
);

CREATE TYPE estado_notificacion_enum AS ENUM 
  ('pendiente','enviada','confirmada','rechazada');

CREATE TYPE sector_ciudad_enum AS ENUM 
  ('norte','sur','oriente','occidente','centro','rural');

-- ─── ENTIDAD (organizaciones del sistema) ───────────────
CREATE TABLE entidad (
  id           SERIAL PRIMARY KEY,
  nombre       VARCHAR(100) NOT NULL,
  rol          rol_entidad_enum NOT NULL,
  sector       sector_ciudad_enum,  -- Solo para comisarías
  correo       VARCHAR(100) UNIQUE NOT NULL,
  telefono     VARCHAR(20),
  activa       BOOLEAN DEFAULT true,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ─── USUARIO ────────────────────────────────────────────
-- Todos los usuarios vienen pre-cargados. No hay registro público.
CREATE TABLE usuario (
  id              SERIAL PRIMARY KEY,
  nombre          VARCHAR(100) NOT NULL,
  correo          VARCHAR(100) UNIQUE NOT NULL,
  password_hash   VARCHAR(255) NOT NULL,
  id_entidad      INTEGER NOT NULL REFERENCES entidad(id),
  activo          BOOLEAN DEFAULT true,
  ultimo_acceso   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─── DEPENDENCIA (área interna de Secretaría de Salud) ──
CREATE TABLE dependencia (
  id      SERIAL PRIMARY KEY,
  nombre  VARCHAR(100) NOT NULL
);

-- ─── PERSONA ────────────────────────────────────────────
-- Campos sensibles (nombre, numero_documento) se almacenan cifrados AES-256
CREATE TABLE persona (
  id                               SERIAL PRIMARY KEY,
  -- Cifrados en reposo:
  nombre_cifrado                   TEXT NOT NULL,
  numero_documento_cifrado         TEXT,
  tipo_documento                   tipo_documento_enum NOT NULL,
  fecha_nacimiento                 DATE NOT NULL,
  -- categoria_edad: calculado en backend al consultar
  etapa_vida                       VARCHAR(50),
  sexo                             sexo_enum,
  identidad_genero                 VARCHAR(100),
  especificacion_identidad_genero  VARCHAR(100),
  orientacion_sexual               VARCHAR(50),
  nacionalidad                     VARCHAR(50) DEFAULT 'Colombiana',
  departamento_nacimiento          VARCHAR(50),
  ciudad_nacimiento                VARCHAR(50),
  ciudad_residencia                VARCHAR(50),
  sector_residencia                sector_ciudad_enum,  -- Para asignar comisaría
  direccion_residencia             VARCHAR(150),
  ocupacion                        VARCHAR(100),
  telefono1                        VARCHAR(20),
  telefono2                        VARCHAR(20),
  tipo_regimen_salud               VARCHAR(50),
  estrato                          INTEGER CHECK (estrato BETWEEN 1 AND 6),
  eapb                             VARCHAR(100),
  estado_civil                     VARCHAR(50),
  escolaridad                      VARCHAR(50),
  discapacidad                     BOOLEAN DEFAULT false,
  tipo_discapacidad                VARCHAR(100),
  patologia                        VARCHAR(150),
  pertenencia_etnica               VARCHAR(50),
  grupo_poblacional                VARCHAR(50),
  estado_vital                     VARCHAR(20) DEFAULT 'vivo',
  created_at                       TIMESTAMPTZ DEFAULT NOW()
);

-- ─── CASO (entidad central) ──────────────────────────────
CREATE TABLE caso (
  id                 SERIAL PRIMARY KEY,
  codigo             VARCHAR(20) UNIQUE NOT NULL, -- Ej: CAS-2024-0001
  nombre             VARCHAR(150) NOT NULL,
  fecha_registro     TIMESTAMPTZ DEFAULT NOW(),
  estado             estado_caso_enum DEFAULT 'pendiente',
  tipo_evento        tipo_evento_enum NOT NULL,
  departamento       VARCHAR(50),
  ciudad             VARCHAR(50),
  sector_ciudad      sector_ciudad_enum,  -- Determina qué comisaría aplica
  direccion          VARCHAR(150),
  entidad_responsable VARCHAR(100),
  id_usuario         INTEGER REFERENCES usuario(id),
  id_dependencia     INTEGER REFERENCES dependencia(id),
  id_persona         INTEGER REFERENCES persona(id),
  finalizado         BOOLEAN DEFAULT false,
  fecha_finalizacion TIMESTAMPTZ,
  updated_at         TIMESTAMPTZ DEFAULT NOW()
);

-- Auto-generar código de caso
CREATE OR REPLACE FUNCTION generar_codigo_caso()
RETURNS TRIGGER AS $$
BEGIN
  NEW.codigo := 'CAS-' || TO_CHAR(NOW(), 'YYYY') || '-' || 
                LPAD(NEW.id::TEXT, 4, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_codigo_caso
BEFORE INSERT ON caso
FOR EACH ROW EXECUTE FUNCTION generar_codigo_caso();

-- ─── ACUDIENTE ───────────────────────────────────────────
CREATE TABLE acudiente (
  id          SERIAL PRIMARY KEY,
  id_caso     INTEGER NOT NULL REFERENCES caso(id) ON DELETE CASCADE,
  nombre      VARCHAR(100) NOT NULL,
  cedula      VARCHAR(20),
  relacion    VARCHAR(50),
  telefono1   VARCHAR(20),
  telefono2   VARCHAR(20),
  correo      VARCHAR(100),
  direccion   VARCHAR(150)
);

-- ─── AGRESOR ─────────────────────────────────────────────
CREATE TABLE agresor (
  id                SERIAL PRIMARY KEY,
  id_caso           INTEGER NOT NULL REFERENCES caso(id) ON DELETE CASCADE,
  nombre            VARCHAR(100) NOT NULL,
  relacion_victima  VARCHAR(100),
  -- 'conyugue','exconyugue','pareja','expareja','familiar','conocido',
  -- 'desconocido','otro'
  telefono          VARCHAR(20),
  sexo              VARCHAR(50),
  conflicto_armado  BOOLEAN DEFAULT false,
  estado_legal      VARCHAR(50),
  es_pareja_actual  BOOLEAN DEFAULT false  -- Para regla de feminicidio
);

-- ─── VIOLENCIA ───────────────────────────────────────────
CREATE TABLE violencia (
  id                   SERIAL PRIMARY KEY,
  id_caso              INTEGER UNIQUE NOT NULL REFERENCES caso(id) ON DELETE CASCADE,
  tipos_violencia      TEXT[] NOT NULL DEFAULT '{}',
  -- Valores posibles: 'verbal_psicologica','negligencia_abandono',
  -- 'fisica','economica_laboral','sexual','vicaria'
  ambito_hecho         VARCHAR(100),
  -- 'hogar','espacio_publico','establecimiento_educativo',
  -- 'lugar_trabajo','via_publica','otro'
  mecanismo_agresion   VARCHAR(150),
  tipo_lesion          VARCHAR(100),
  descripcion_detallada TEXT,
  es_feminicidio       BOOLEAN DEFAULT false,
  -- true si: victima=mujer + agresor pareja/expareja + violencia física/sexual
  created_at           TIMESTAMPTZ DEFAULT NOW()
);

-- ─── SUSTANCIAS PSICOACTIVAS ─────────────────────────────
CREATE TABLE sustancias (
  id                       SERIAL PRIMARY KEY,
  id_caso                  INTEGER UNIQUE NOT NULL REFERENCES caso(id) ON DELETE CASCADE,
  tipos_sustancia          TEXT[] NOT NULL DEFAULT '{}',
  -- 'alcohol','marihuana','cocaina','bazuco','heroina',
  -- 'inhalantes','psicofármacos','otras'
  edad_inicio              INTEGER,
  frecuencia_consumo       VARCHAR(50),
  -- 'diaria','semanal','mensual','ocasional','experimental'
  forma_acceso             VARCHAR(100),
  sintomas                 TEXT[],
  observaciones_clinicas   TEXT,
  en_tratamiento           BOOLEAN DEFAULT false,
  nombre_programa          VARCHAR(150),
  created_at               TIMESTAMPTZ DEFAULT NOW()
);

-- ─── CONDUCTA SUICIDA ────────────────────────────────────
CREATE TABLE suicidio (
  id                      SERIAL PRIMARY KEY,
  id_caso                 INTEGER UNIQUE NOT NULL REFERENCES caso(id) ON DELETE CASCADE,
  tipo_conducta           VARCHAR(50) NOT NULL,
  -- 'ideacion_pasiva','ideacion_activa','plan_suicida',
  -- 'intento','suicidio_consumado'
  mecanismo_utilizado     VARCHAR(150),
  historial_intentos      BOOLEAN DEFAULT false,
  numero_intentos         INTEGER DEFAULT 0,
  factores_riesgo         TEXT[],
  -- 'depresion','ansiedad','abuso_sustancias','violencia','perdida_reciente',
  -- 'aislamiento_social','enfermedad_cronica','antecedentes_familiares','otro'
  requiere_hospitalizacion BOOLEAN DEFAULT false,
  observaciones           TEXT,
  created_at              TIMESTAMPTZ DEFAULT NOW()
);

-- ─── ATENCIÓN EN SALUD ───────────────────────────────────
CREATE TABLE atencion_salud (
  id              SERIAL PRIMARY KEY,
  id_caso         INTEGER NOT NULL REFERENCES caso(id) ON DELETE CASCADE,
  fecha_atencion  DATE NOT NULL DEFAULT CURRENT_DATE,
  tipo_atencion   VARCHAR(100),
  institucion     VARCHAR(150),
  profesional     VARCHAR(100),
  diagnostico     VARCHAR(250),
  tratamiento     TEXT,
  observaciones   TEXT,
  id_usuario      INTEGER REFERENCES usuario(id),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ─── NOTIFICACIONES ──────────────────────────────────────
-- Generadas automáticamente por el motor de reglas al finalizar un caso
CREATE TABLE notificacion (
  id                  SERIAL PRIMARY KEY,
  id_caso             INTEGER NOT NULL REFERENCES caso(id) ON DELETE CASCADE,
  id_entidad          INTEGER NOT NULL REFERENCES entidad(id),
  -- Entidad específica que recibe la notificación (ej: Comisaría Norte)
  motivo              TEXT NOT NULL,
  tipo_notificacion   VARCHAR(20) NOT NULL DEFAULT 'obligatoria',
  -- 'obligatoria','recomendada','informativa'
  estado              estado_notificacion_enum DEFAULT 'pendiente',
  observaciones_receptor TEXT,  -- Comentario cuando confirma/rechaza
  fecha_generacion    TIMESTAMPTZ DEFAULT NOW(),
  fecha_envio         TIMESTAMPTZ,
  fecha_confirmacion  TIMESTAMPTZ,
  id_usuario_confirma INTEGER REFERENCES usuario(id)
  -- Usuario de la entidad que confirmó
);

-- ─── SEGUIMIENTO ─────────────────────────────────────────
CREATE TABLE seguimiento (
  id                  SERIAL PRIMARY KEY,
  id_caso             INTEGER NOT NULL REFERENCES caso(id) ON DELETE CASCADE,
  id_usuario          INTEGER NOT NULL REFERENCES usuario(id),
  fecha_seguimiento   DATE NOT NULL DEFAULT CURRENT_DATE,
  tipo_contacto       VARCHAR(50),
  -- 'visita_domiciliaria','llamada','cita_presencial','correo','otro'
  descripcion         TEXT NOT NULL,
  proxima_cita        DATE,
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ─── ÍNDICES DE RENDIMIENTO ──────────────────────────────
CREATE INDEX idx_caso_estado ON caso(estado);
CREATE INDEX idx_caso_tipo_evento ON caso(tipo_evento);
CREATE INDEX idx_caso_fecha ON caso(fecha_registro);
CREATE INDEX idx_caso_sector ON caso(sector_ciudad);
CREATE INDEX idx_notificacion_entidad ON notificacion(id_entidad);
CREATE INDEX idx_notificacion_estado ON notificacion(estado);
CREATE INDEX idx_notificacion_caso ON notificacion(id_caso);
