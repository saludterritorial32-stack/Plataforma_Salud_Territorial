-- ─── ENTIDADES PRE-REGISTRADAS ───────────────────────────
INSERT INTO entidad (nombre, rol, sector, correo, telefono) VALUES
  ('Secretaría de Salud Municipal', 'secretaria_salud', NULL, 
   'admin@secretariasalud.gov.co', '6016001234'),
  ('Policía Nacional - Estación Central', 'policia', NULL, 
   'policia@notificaciones.gov.co', '112'),
  ('IPS Centro Médico Municipal', 'ips', NULL, 
   'ips@centromedico.gov.co', '6016002345'),
  ('EAPB Salud Total', 'eapb', NULL, 
   'notificaciones@saludtotal.com.co', '018000123456'),
  ('Instituto Nacional de Medicina Legal', 'medicina_legal', NULL, 
   'medicinalegal@notificaciones.gov.co', '6016003456'),
  ('Inspección de Policía Municipal', 'inspeccion_policia', NULL, 
   'inspeccion@alcaldia.gov.co', '6016004567'),
  ('Comisaría de Familia - Zona Norte', 'comisaria_familia', 'norte', 
   'comisaria.norte@alcaldia.gov.co', '6016005001'),
  ('Comisaría de Familia - Zona Sur', 'comisaria_familia', 'sur', 
   'comisaria.sur@alcaldia.gov.co', '6016005002'),
  ('Comisaría de Familia - Zona Oriente', 'comisaria_familia', 'oriente', 
   'comisaria.oriente@alcaldia.gov.co', '6016005003'),
  ('Comisaría de Familia - Zona Occidente', 'comisaria_familia', 'occidente', 
   'comisaria.occidente@alcaldia.gov.co', '6016005004'),
  ('Comisaría de Familia - Zona Centro', 'comisaria_familia', 'centro', 
   'comisaria.centro@alcaldia.gov.co', '6016005005'),
  ('Comisaría de Familia - Zona Rural', 'comisaria_familia', 'rural', 
   'comisaria.rural@alcaldia.gov.co', '6016005006'),
  ('Fiscalía General de la Nación - Seccional', 'fiscalia', NULL, 
   'fiscalia@notificaciones.gov.co', '6016006789'),
  ('Secretaría de la Mujer Municipal', 'secretaria_mujer', NULL, 
   'secretariamujer@alcaldia.gov.co', '6016007890');

-- ─── DEPENDENCIAS INTERNAS ───────────────────────────────
INSERT INTO dependencia (nombre) VALUES
  ('Vigilancia en Salud Pública'),
  ('Salud Mental Comunitaria'),
  ('Prevención de Violencias'),
  ('Sustancias Psicoactivas y Adicciones');

-- ─── USUARIOS PRE-REGISTRADOS ────────────────────────────
-- IMPORTANTE: Las contraseñas deben ser hasheadas con bcrypt antes de insertar.
-- En seed.sql usamos un marcador. El script de seed en Node las hashea.
-- Contraseña por defecto: ClinicalSlate2024! (cambiar en primer login)

-- Este seed se ejecuta desde Node con bcrypt, no directamente en psql.
-- Ver backend/src/scripts/runSeed.ts

-- Los INSERTs de usuario los maneja runSeed.ts para poder hashear con bcrypt.
-- Estructura de referencia (NO ejecutar directamente):
--
-- INSERT INTO usuario (nombre, correo, password_hash, id_entidad) VALUES
--   ('Admin Secretaría de Salud',
--    'admin@secretariasalud.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'admin@secretariasalud.gov.co')),
--
--   ('Policía Nacional',
--    'policia@notificaciones.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'policia@notificaciones.gov.co')),
--
--   ('IPS Centro Médico',
--    'ips@centromedico.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'ips@centromedico.gov.co')),
--
--   ('EAPB Salud Total',
--    'notificaciones@saludtotal.com.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'notificaciones@saludtotal.com.co')),
--
--   ('Medicina Legal',
--    'medicinalegal@notificaciones.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'medicinalegal@notificaciones.gov.co')),
--
--   ('Inspección de Policía',
--    'inspeccion@alcaldia.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'inspeccion@alcaldia.gov.co')),
--
--   ('Comisaría Zona Norte',
--    'comisaria.norte@alcaldia.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'comisaria.norte@alcaldia.gov.co')),
--
--   ('Comisaría Zona Sur',
--    'comisaria.sur@alcaldia.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'comisaria.sur@alcaldia.gov.co')),
--
--   ('Comisaría Zona Oriente',
--    'comisaria.oriente@alcaldia.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'comisaria.oriente@alcaldia.gov.co')),
--
--   ('Comisaría Zona Occidente',
--    'comisaria.occidente@alcaldia.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'comisaria.occidente@alcaldia.gov.co')),
--
--   ('Comisaría Zona Centro',
--    'comisaria.centro@alcaldia.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'comisaria.centro@alcaldia.gov.co')),
--
--   ('Comisaría Zona Rural',
--    'comisaria.rural@alcaldia.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'comisaria.rural@alcaldia.gov.co')),
--
--   ('Fiscalía Seccional',
--    'fiscalia@notificaciones.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'fiscalia@notificaciones.gov.co')),
--
--   ('Secretaría de la Mujer',
--    'secretariamujer@alcaldia.gov.co',
--    '<bcrypt_hash>',
--    (SELECT id FROM entidad WHERE correo = 'secretariamujer@alcaldia.gov.co'));
