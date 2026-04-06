/**
 * notificacionService.ts
 * ─────────────────────────────────────────────────────────────
 * Motor de reglas que determina QUÉ entidades deben ser
 * notificadas y POR QUÉ, según:
 *  - Tipo de evento (violencia / sustancias / suicidio)
 *  - Edad de la víctima (menor < 18 / adulto mayor >= 60)
 *  - Sexo biológico / identidad de género
 *  - Características específicas del caso
 *  - Sector geográfico (asigna la Comisaría correcta)
 *
 * La función principal `generarReglasNotificacion` es PURA
 * (no accede a BD). La función `persistirNotificaciones` recibe
 * su salida y la persiste en la tabla `notificacion`.
 * ─────────────────────────────────────────────────────────────
 */

import { query } from '../config/db';

// ─── Tipos de entrada ─────────────────────────────────────────

export interface DatosNotificacion {
  tipo_evento: 'violencia' | 'sustancias' | 'suicidio';
  persona: {
    fecha_nacimiento: Date;
    sexo: 'masculino' | 'femenino' | 'intersexual';
    sector_residencia: string; // norte|sur|oriente|occidente|centro|rural
  };
  sector_caso: string; // Sector donde ocurrió el hecho
  violencia?: {
    tipos_violencia: string[];
    ambito_hecho: string;
    es_feminicidio: boolean;
    agresor_es_pareja: boolean; // relacion_victima ∈ {conyugue, exconyugue, pareja, expareja}
  };
  sustancias?: {
    tipos_sustancia: string[];
    en_tratamiento: boolean;
  };
  suicidio?: {
    tipo_conducta: string;
    historial_intentos: boolean;
    requiere_hospitalizacion: boolean;
    numero_intentos: number;
  };
}

export interface NotificacionACrear {
  rol_entidad: string;        // Valor del enum rol_entidad_enum en BD
  sector_comisaria?: string;  // Solo para comisaria_familia
  motivo: string;
  tipo_notificacion: 'obligatoria' | 'recomendada' | 'informativa';
}

// ─── Helper: calcular edad exacta ────────────────────────────

function calcularEdad(fecha: Date): number {
  const hoy = new Date();
  let edad = hoy.getFullYear() - fecha.getFullYear();
  const m = hoy.getMonth() - fecha.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < fecha.getDate())) edad--;
  return edad;
}

// ─── Motor de reglas (función PURA) ──────────────────────────

/**
 * Genera la lista de notificaciones que deben crearse para un caso.
 * No realiza ningún acceso a base de datos.
 *
 * @param datos  Información clínica y de contexto del caso
 * @returns      Lista de notificaciones a crear (deduplicadas)
 */
export function generarReglasNotificacion(datos: DatosNotificacion): NotificacionACrear[] {
  const lista: NotificacionACrear[] = [];
  const edad = calcularEdad(datos.persona.fecha_nacimiento);
  const esMenor = edad < 18;
  const esMujer = datos.persona.sexo === 'femenino';

  // El sector para la comisaría corresponde al lugar del hecho,
  // con fallback al sector de residencia de la persona.
  const sectorComisaria = (datos.sector_caso || datos.persona.sector_residencia || 'centro').toLowerCase();

  // ════════════════════════════════════════
  // RUTA VIOLENCIA
  // ════════════════════════════════════════
  if (datos.tipo_evento === 'violencia' && datos.violencia) {
    const v = datos.violencia;
    const tiposV = v.tipos_violencia;

    // Universal: SIVIGILA (Secretaría de Salud)
    lista.push({
      rol_entidad: 'secretaria_salud',
      motivo: 'Reporte obligatorio de evento de violencia al sistema de vigilancia epidemiológica (SIVIGILA - Secretaría de Salud)',
      tipo_notificacion: 'obligatoria',
    });

    // Universal: IPS para valoración y atención de lesiones
    lista.push({
      rol_entidad: 'ips',
      motivo: 'Atención médica y valoración de lesiones por evento de violencia',
      tipo_notificacion: 'obligatoria',
    });

    // ── MENOR DE EDAD ───────────────────────────────────────
    if (esMenor) {
      lista.push({
        rol_entidad: 'comisaria_familia',
        sector_comisaria: sectorComisaria,
        motivo: `Menor de edad (${edad} años) víctima de violencia: activación ruta de protección infantil - Comisaría zona ${sectorComisaria}`,
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'policia',
        motivo: 'Menor de edad en situación de violencia: protección y custodia',
        tipo_notificacion: 'obligatoria',
      });
    }

    // ── VIOLENCIA SEXUAL ────────────────────────────────────
    if (tiposV.includes('sexual')) {
      lista.push({
        rol_entidad: 'fiscalia',
        motivo: 'Delito de violencia sexual: apertura de investigación penal y cadena de custodia (Art. 206 C.P.)',
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'medicina_legal',
        motivo: 'Examen médico-forense por violencia sexual: valoración de lesiones y toma de muestras',
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'eapb',
        motivo: 'Activación ruta de atención integral para víctima de violencia sexual: profilaxis, anticoncepción de emergencia',
        tipo_notificacion: 'obligatoria',
      });
      if (esMenor) {
        lista.push({
          rol_entidad: 'comisaria_familia',
          sector_comisaria: sectorComisaria,
          motivo: `Menor de edad (${edad} años) víctima de violencia sexual: medida de protección urgente - Comisaría zona ${sectorComisaria}`,
          tipo_notificacion: 'obligatoria',
        });
      }
      if (esMujer) {
        lista.push({
          rol_entidad: 'secretaria_mujer',
          motivo: 'Mujer víctima de violencia sexual: activación ruta de atención especializada con enfoque de género',
          tipo_notificacion: 'obligatoria',
        });
      }
    }

    // ── RIESGO DE FEMINICIDIO ───────────────────────────────
    // Condición: mujer + agresor pareja/expareja + violencia física o sexual
    const riesgoFeminicidio =
      v.es_feminicidio ||
      (esMujer && v.agresor_es_pareja && (tiposV.includes('fisica') || tiposV.includes('sexual')));

    if (riesgoFeminicidio) {
      lista.push({
        rol_entidad: 'policia',
        motivo: 'ALERTA RIESGO DE FEMINICIDIO: activación protocolo de protección inmediata - Línea 123 (Ley 1257/2008)',
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'fiscalia',
        motivo: 'Caso con indicadores de feminicidio íntimo: apertura de investigación - Unidad de Violencias Basadas en Género',
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'secretaria_mujer',
        motivo: 'Mujer en riesgo de feminicidio: activación ruta de atención y protección con enfoque de género',
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'comisaria_familia',
        sector_comisaria: sectorComisaria,
        motivo: `Riesgo de feminicidio: medida de protección urgente y alejamiento del agresor - Comisaría zona ${sectorComisaria}`,
        tipo_notificacion: 'obligatoria',
      });
    }

    // ── VIOLENCIA INTRAFAMILIAR FÍSICA (adulto en hogar) ───
    if (!esMenor && tiposV.includes('fisica') && v.ambito_hecho === 'hogar') {
      lista.push({
        rol_entidad: 'comisaria_familia',
        sector_comisaria: sectorComisaria,
        motivo: `Violencia intrafamiliar física en adulto: medida de protección (Art. 4 Ley 294/1996) - Comisaría zona ${sectorComisaria}`,
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'inspeccion_policia',
        motivo: 'Violencia intrafamiliar: verificación de medidas de protección y seguimiento',
        tipo_notificacion: 'recomendada',
      });
    }

    // ── NEGLIGENCIA / ABANDONO ──────────────────────────────
    if (tiposV.includes('negligencia_abandono')) {
      if (esMenor) {
        lista.push({
          rol_entidad: 'comisaria_familia',
          sector_comisaria: sectorComisaria,
          motivo: `Menor (${edad} años) en situación de negligencia o abandono: activación ruta de protección - Comisaría zona ${sectorComisaria}`,
          tipo_notificacion: 'obligatoria',
        });
      }
      if (edad >= 60) {
        lista.push({
          rol_entidad: 'inspeccion_policia',
          motivo: `Adulto mayor (${edad} años) en situación de negligencia o abandono: intervención y red de apoyo social`,
          tipo_notificacion: 'obligatoria',
        });
      }
    }

    // ── VIOLENCIA ECONÓMICA / LABORAL ───────────────────────
    if (tiposV.includes('economica_laboral')) {
      lista.push({
        rol_entidad: 'fiscalia',
        motivo: 'Violencia económica o laboral: verificación de posibles delitos patrimoniales o laborales',
        tipo_notificacion: 'recomendada',
      });
    }

    // ── VIOLENCIA VICARIA ───────────────────────────────────
    if (tiposV.includes('vicaria')) {
      lista.push({
        rol_entidad: 'comisaria_familia',
        sector_comisaria: sectorComisaria,
        motivo: `Violencia vicaria detectada: protección de menores involucrados - Comisaría zona ${sectorComisaria}`,
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'secretaria_mujer',
        motivo: 'Violencia vicaria contra la mujer: activación ruta especializada con enfoque de género',
        tipo_notificacion: 'obligatoria',
      });
    }
  }

  // ════════════════════════════════════════
  // RUTA SUSTANCIAS PSICOACTIVAS
  // ════════════════════════════════════════
  if (datos.tipo_evento === 'sustancias' && datos.sustancias) {
    const s = datos.sustancias;

    // SIVIGILA
    lista.push({
      rol_entidad: 'secretaria_salud',
      motivo: 'Reporte de caso de consumo de SPA al sistema de vigilancia epidemiológica (SIVIGILA)',
      tipo_notificacion: 'obligatoria',
    });

    // IPS para valoración integral
    lista.push({
      rol_entidad: 'ips',
      motivo: 'Valoración médica y psicológica por consumo de sustancias psicoactivas: inicio de ruta de atención',
      tipo_notificacion: 'obligatoria',
    });

    // EAPB para cobertura del tratamiento
    lista.push({
      rol_entidad: 'eapb',
      motivo: 'Activación de servicios de salud mental y tratamiento por consumo de SPA según plan de beneficios (MIPRES)',
      tipo_notificacion: 'obligatoria',
    });

    // Menor consumidor
    if (esMenor) {
      lista.push({
        rol_entidad: 'comisaria_familia',
        sector_comisaria: sectorComisaria,
        motivo: `Menor de edad (${edad} años) con consumo de SPA: activación ruta de protección y orientación familiar - Comisaría zona ${sectorComisaria}`,
        tipo_notificacion: 'obligatoria',
      });
      lista.push({
        rol_entidad: 'policia',
        motivo: 'Menor de edad con consumo de sustancias: verificación de entorno y posible captación por redes',
        tipo_notificacion: 'recomendada',
      });
    }

    // Sustancias de alto riesgo
    const altaRiesgo = ['bazuco', 'heroina', 'inhalantes'];
    if (s.tipos_sustancia.some(t => altaRiesgo.includes(t))) {
      lista.push({
        rol_entidad: 'policia',
        motivo: 'Consumo de sustancia de alto riesgo (bazuco/heroína/inhalantes): verificación de entorno y seguridad del paciente',
        tipo_notificacion: 'recomendada',
      });
    }

    // Sin tratamiento activo
    if (!s.en_tratamiento) {
      lista.push({
        rol_entidad: 'secretaria_salud',
        motivo: 'Paciente sin tratamiento activo: remisión urgente a programa de rehabilitación y reducción de daños',
        tipo_notificacion: 'recomendada',
      });
    }
  }

  // ════════════════════════════════════════
  // RUTA CONDUCTA SUICIDA
  // ════════════════════════════════════════
  if (datos.tipo_evento === 'suicidio' && datos.suicidio) {
    const su = datos.suicidio;

    // SIVIGILA
    lista.push({
      rol_entidad: 'secretaria_salud',
      motivo: 'Reporte obligatorio de conducta suicida al sistema de vigilancia epidemiológica (Protocolo SIVIGILA 2024)',
      tipo_notificacion: 'obligatoria',
    });

    // IPS para evaluación de crisis
    lista.push({
      rol_entidad: 'ips',
      motivo: 'Atención en salud mental: evaluación psiquiátrica, plan de seguridad y seguimiento clínico',
      tipo_notificacion: 'obligatoria',
    });

    // EAPB para autorización de servicios
    lista.push({
      rol_entidad: 'eapb',
      motivo: 'Activación de servicios de salud mental según MIAS (Modelo Integral de Atención en Salud): autorización de atención',
      tipo_notificacion: 'obligatoria',
    });

    // Intento o suicidio consumado
    if (['intento', 'suicidio_consumado'].includes(su.tipo_conducta)) {
      lista.push({
        rol_entidad: 'policia',
        motivo: 'Intento de suicidio: verificación de seguridad del entorno y acompañamiento en remisión a urgencias',
        tipo_notificacion: 'obligatoria',
      });

      if (su.tipo_conducta === 'suicidio_consumado') {
        lista.push({
          rol_entidad: 'medicina_legal',
          motivo: 'Suicidio consumado: necropsia médico-legal y reporte forense según protocolo',
          tipo_notificacion: 'obligatoria',
        });
        lista.push({
          rol_entidad: 'fiscalia',
          motivo: 'Suicidio consumado: verificación de circunstancias y descarte de homicidio',
          tipo_notificacion: 'obligatoria',
        });
      }
    }

    // Menor con conducta suicida
    if (esMenor) {
      lista.push({
        rol_entidad: 'comisaria_familia',
        sector_comisaria: sectorComisaria,
        motivo: `Menor de edad (${edad} años) con conducta suicida: activación ruta de protección y apoyo familiar - Comisaría zona ${sectorComisaria}`,
        tipo_notificacion: 'obligatoria',
      });
    }

    // Requiere hospitalización psiquiátrica
    if (su.requiere_hospitalizacion) {
      lista.push({
        rol_entidad: 'eapb',
        motivo: 'Hospitalización en unidad de salud mental requerida: autorización urgente y asignación de cama',
        tipo_notificacion: 'obligatoria',
      });
    }

    // Múltiples intentos previos
    if (su.historial_intentos && su.numero_intentos > 1) {
      lista.push({
        rol_entidad: 'secretaria_salud',
        motivo: `Paciente con ${su.numero_intentos} intentos previos: inclusión en programa de seguimiento reforzado y visita domiciliaria`,
        tipo_notificacion: 'recomendada',
      });
    }
  }

  // ─── Deduplicar por rol + sector + primeros 50 chars del motivo ──
  const vistos = new Set<string>();
  return lista.filter(n => {
    const clave = `${n.rol_entidad}:${n.sector_comisaria ?? 'na'}:${n.motivo.substring(0, 50)}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

// ─── Persistencia en BD ───────────────────────────────────────

interface EntidadRow {
  id: number;
  rol: string;
  sector: string | null;
}

/**
 * Persiste en la tabla `notificacion` las reglas generadas por
 * `generarReglasNotificacion`. Usa ON CONFLICT DO NOTHING para
 * garantizar idempotencia (no duplica si el caso ya fue procesado).
 *
 * @param idCaso      ID del caso en la tabla `caso`
 * @param reglas      Salida de `generarReglasNotificacion`
 * @returns           Número de notificaciones insertadas
 */
export async function persistirNotificaciones(
  idCaso: number,
  reglas: NotificacionACrear[]
): Promise<number> {
  if (reglas.length === 0) return 0;

  // Cargar todas las entidades activas en una sola consulta
  const entidades = await query<EntidadRow>(
    `SELECT id, rol, sector FROM entidad WHERE activa = true`
  );

  let insertadas = 0;

  for (const regla of reglas) {
    // Buscar la entidad que coincide con rol + sector (si aplica)
    const entidad = entidades.find(e => {
      if (e.rol !== regla.rol_entidad) return false;
      if (regla.sector_comisaria) {
        return e.sector === regla.sector_comisaria;
      }
      return true;
    });

    if (!entidad) {
      console.warn(
        `[NotificacionService] Entidad no encontrada: rol="${regla.rol_entidad}"` +
        (regla.sector_comisaria ? ` sector="${regla.sector_comisaria}"` : '')
      );
      continue;
    }

    const result = await query<{ id: number }>(
      `INSERT INTO notificacion
         (id_caso, id_entidad, motivo, tipo_notificacion, estado, fecha_generacion)
       VALUES ($1, $2, $3, $4, 'pendiente', NOW())
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [idCaso, entidad.id, regla.motivo, regla.tipo_notificacion]
    );

    if (result.length > 0) insertadas++;
  }

  console.log(
    `[NotificacionService] Caso ${idCaso} — ${insertadas}/${reglas.length} notificaciones persistidas`
  );

  return insertadas;
}

/**
 * Función combinada: genera reglas Y las persiste en BD.
 * Esta es la función que llaman las rutas al finalizar un caso.
 *
 * @param idCaso  ID del caso
 * @param datos   Datos clínicos y contexto del caso
 * @returns       Número de notificaciones creadas
 */
export async function procesarNotificacionesCaso(
  idCaso: number,
  datos: DatosNotificacion
): Promise<number> {
  const reglas = generarReglasNotificacion(datos);
  return persistirNotificaciones(idCaso, reglas);
}
