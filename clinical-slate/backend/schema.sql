-- ============================================================
--  Clinical Slate — Nuevo Schema
--  Motor: PostgreSQL (Supabase)
--  Actualizado: 2026-04-13
-- ============================================================

SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET search_path = public;

-- ============================================================
--  TIPOS ENUM
--  (DO blocks para soportar ejecución repetida sin error)
-- ============================================================

DO $$ BEGIN
    CREATE TYPE public.tipo_documento AS ENUM ('CC', 'TI', 'CE', 'PASAPORTE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.sexo_tipo AS ENUM ('masculino', 'femenino', 'intersexual');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.estado_persona AS ENUM ('vivo', 'muerto');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
--  TABLAS INDEPENDIENTES
-- ============================================================

-- ------------------------------------------------------------
--  super_usuario  — Administradores del sistema
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.super_usuario (
    id        SERIAL PRIMARY KEY,
    nombre    VARCHAR(50)  NOT NULL UNIQUE,
    correo    VARCHAR(50)  NOT NULL UNIQUE,
    telefono  VARCHAR(20)  NOT NULL
);

-- ------------------------------------------------------------
--  dependencia  — Áreas internas de la Secretaría
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dependencia (
    id     SERIAL PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE
);

-- ------------------------------------------------------------
--  persona  — Víctima / paciente del caso
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.persona (
    id                              SERIAL PRIMARY KEY,
    nombre                          VARCHAR(100)          NOT NULL,
    tipo_documento                  public.tipo_documento NOT NULL,
    numero_documento                VARCHAR(30),
    fecha_nacimiento                DATE                  NOT NULL,
    etapa_vida                      VARCHAR(50),
    sexo                            public.sexo_tipo,
    identidad_genero                VARCHAR(100),
    seudonimo                       VARCHAR(100),
    especificacion_identidad_genero VARCHAR(100),
    orientacion_sexual              VARCHAR(50),
    nacionalidad                    VARCHAR(50),
    departamento_nacimiento         VARCHAR(50),
    ciudad_nacimiento               VARCHAR(50),
    ciudad_residencia               VARCHAR(50),
    direccion_residencia            VARCHAR(100),
    ocupacion                       VARCHAR(100),
    telefono1                       VARCHAR(20),
    telefono2                       VARCHAR(20),
    tipo_regimen_salud              VARCHAR(50),
    estrato                         INTEGER,
    eapb                            VARCHAR(50),
    estado_civil                    VARCHAR(50),
    escolaridad                     VARCHAR(50),
    discapacidad                    BOOLEAN DEFAULT FALSE,
    tipo_discapacidad               VARCHAR(100),
    especificacion_discapacidad     VARCHAR(100),
    patologia                       VARCHAR(100),
    pertenencia_etnica              VARCHAR(50),
    grupo_poblacional               VARCHAR(50),
    estado                          BOOLEAN DEFAULT TRUE,
    sisben                          BOOLEAN DEFAULT FALSE,
    categoria_sisben                VARCHAR(10),
    created_at                      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
--  TABLAS CON DEPENDENCIAS
-- ============================================================

-- ------------------------------------------------------------
--  usuario  — Funcionarios de la Secretaría (con login)
--  NOTA: se agrega password_hash para autenticación JWT
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.usuario (
    id              SERIAL PRIMARY KEY,
    nombre          VARCHAR(50)  NOT NULL UNIQUE,
    correo          VARCHAR(100) NOT NULL UNIQUE,
    telefono        VARCHAR(20),
    password_hash   VARCHAR(255) NOT NULL,
    activo          BOOLEAN      DEFAULT TRUE,
    ultimo_acceso   TIMESTAMPTZ,
    id_dependencia  INTEGER REFERENCES public.dependencia(id),
    id_superusuario INTEGER REFERENCES public.super_usuario(id),
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------
--  caso  — Registro principal del caso clínico
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.caso (
    id             SERIAL PRIMARY KEY,
    codigo         VARCHAR(20) UNIQUE,
    nombre         VARCHAR(100) NOT NULL,
    fecha          DATE         NOT NULL,
    estado         VARCHAR(20)  NOT NULL DEFAULT 'pendiente'
                   CONSTRAINT caso_estado_check
                   CHECK (estado IN ('pendiente', 'en_proceso', 'cerrado')),
    departamento   VARCHAR(50),
    ciudad         VARCHAR(50),
    direccion      VARCHAR(100),
    observaciones  TEXT,
    id_usuario     INTEGER REFERENCES public.usuario(id),
    id_dependencia INTEGER REFERENCES public.dependencia(id),
    id_persona     INTEGER REFERENCES public.persona(id),
    created_at     TIMESTAMPTZ DEFAULT NOW(),
    updated_at     TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------
--  acudiente  — Responsable / acompañante de la víctima
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.acudiente (
    id         SERIAL PRIMARY KEY,
    id_persona INTEGER UNIQUE REFERENCES public.persona(id) ON DELETE CASCADE,
    nombre     VARCHAR(100) NOT NULL,
    telefono1  VARCHAR(20),
    telefono2  VARCHAR(20),
    correo     VARCHAR(100),
    cedula     VARCHAR(20),
    direccion  VARCHAR(100),
    relacion   VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------
--  agresor  — Agresor del caso de violencia
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.agresor (
    id               SERIAL PRIMARY KEY,
    id_persona       INTEGER REFERENCES public.persona(id) ON DELETE CASCADE,
    nombre           VARCHAR(100) NOT NULL,
    relacion_victima VARCHAR(100),
    telefono         VARCHAR(20),
    sexo             VARCHAR(50),
    conflicto_armado BOOLEAN DEFAULT FALSE,
    estado_legal     VARCHAR(50),
    created_at       TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
--  TRIGGER: código automático para caso
-- ============================================================
CREATE OR REPLACE FUNCTION public.generar_codigo_caso()
RETURNS TRIGGER AS $$
BEGIN
    NEW.codigo := 'CASO-' || TO_CHAR(NOW(), 'YYYY') || '-' || LPAD(NEW.id::TEXT, 5, '0');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_codigo_caso ON public.caso;
CREATE TRIGGER trg_codigo_caso
    BEFORE INSERT ON public.caso
    FOR EACH ROW
    EXECUTE FUNCTION public.generar_codigo_caso();

-- ============================================================
--  TRIGGER: updated_at automático en caso
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_caso_updated_at ON public.caso;
CREATE TRIGGER trg_caso_updated_at
    BEFORE UPDATE ON public.caso
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at();

-- ============================================================
--  seguimiento  — Registro de actividades de seguimiento del caso
-- ============================================================
CREATE TABLE IF NOT EXISTS public.seguimiento (
    id               SERIAL PRIMARY KEY,
    id_caso          INTEGER REFERENCES public.caso(id) ON DELETE CASCADE,
    tipo_seguimiento VARCHAR(100) NOT NULL,
    descripcion      TEXT         NOT NULL,
    resultado        TEXT,
    proxima_cita     DATE,
    id_usuario       INTEGER REFERENCES public.usuario(id),
    created_at       TIMESTAMPTZ  DEFAULT NOW()
);

-- ============================================================
--  atencion  — Registro de atenciones en salud del caso
-- ============================================================
CREATE TABLE IF NOT EXISTS public.atencion (
    id                 SERIAL PRIMARY KEY,
    id_caso            INTEGER REFERENCES public.caso(id) ON DELETE CASCADE,
    tipo_atencion      VARCHAR(100)  NOT NULL,
    diagnostico_cie10  VARCHAR(20),
    descripcion        TEXT          NOT NULL,
    medico_responsable VARCHAR(100),
    remision_a         VARCHAR(100),
    id_usuario         INTEGER REFERENCES public.usuario(id),
    created_at         TIMESTAMPTZ   DEFAULT NOW()
);
