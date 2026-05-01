-- =====================================================
-- MIGRACIÓN: Tablas seguimiento y atencion
-- Ejecutar en: Supabase → SQL Editor
-- =====================================================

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
