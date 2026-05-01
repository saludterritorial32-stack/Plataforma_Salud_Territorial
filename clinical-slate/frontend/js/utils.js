/**
 * utils.js — Utilidades compartidas: fechas, badges, toasts, validaciones.
 */

// ─── FORMATEO DE FECHAS ──────────────────────────────────────────────────────

function formatDate(dateStr, opts = {}) {
  if (!dateStr) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    ...opts,
  }).format(new Date(dateStr));
}

function formatDateTime(dateStr) {
  return formatDate(dateStr, {
    hour: '2-digit', minute: '2-digit',
  });
}

function timeAgo(dateStr) {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  const hours   = Math.floor(minutes / 60);
  const days    = Math.floor(hours / 24);
  if (days > 0)    return `hace ${days}d`;
  if (hours > 0)   return `hace ${hours}h`;
  if (minutes > 0) return `hace ${minutes}min`;
  return 'justo ahora';
}

// ─── BADGES HTML ────────────────────────────────────────────────────────────

// ─── Schema v2: valores en minúsculas (alineado al nuevo schema de BD) ─────
const TIPO_EVENTO_CONFIG = {
  violencia:  { label: 'Violencia',        class: 'badge-tipo-violencia'  },
  sustancias: { label: 'Sustancias',       class: 'badge-tipo-sustancias' },
  suicidio:   { label: 'Conducta Suicida', class: 'badge-tipo-suicidio'   },
  // Mantener compat. con mayúsculas
  VIOLENCIA:               { label: 'Violencia',        class: 'badge-violencia'  },
  SUSTANCIAS_PSICOACTIVAS: { label: 'Sustancias',       class: 'badge-sustancias' },
  CONDUCTA_SUICIDA:        { label: 'Conducta Suicida', class: 'badge-suicidio'   },
};

const ESTADO_CASO_CONFIG = {
  // Schema v2 minúsculas
  pendiente:  { label: 'Pendiente',   class: 'badge-caso-pendiente'  },
  en_proceso: { label: 'En Proceso',  class: 'badge-caso-en_proceso' },
  cerrado:    { label: 'Cerrado',     class: 'badge-caso-cerrado'    },
  // Compat. mayúsculas
  BORRADOR:   { label: 'Borrador',    class: 'badge-borrador'   },
  ABIERTO:    { label: 'Abierto',     class: 'badge-abierto'    },
  EN_PROCESO: { label: 'En Proceso',  class: 'badge-en-proceso' },
  CERRADO:    { label: 'Cerrado',     class: 'badge-cerrado'    },
  ARCHIVADO:  { label: 'Archivado',   class: 'badge-archivado'  },
};

const NOTIF_ESTADO_CONFIG = {
  // Schema v2 minúsculas
  pendiente:  { label: 'Pendiente',   class: 'badge-estado-pendiente'  },
  enviada:    { label: 'Enviada',     class: 'badge-estado-enviada'    },
  confirmada: { label: 'Confirmada',  class: 'badge-estado-confirmada' },
  rechazada:  { label: 'Rechazada',   class: 'badge-estado-rechazada'  },
  // Compat. mayúsculas
  PENDIENTE:  { label: 'Pendiente',   class: 'badge-pendiente'  },
  VISTA:      { label: 'Vista',       class: 'badge-vista'      },
  GESTIONADA: { label: 'Gestionada',  class: 'badge-gestionada' },
  RECHAZADA:  { label: 'Rechazada',   class: 'badge-rechazada'  },
};

// Mantener alias para compat.
const RUTA_CONFIG   = TIPO_EVENTO_CONFIG;
const ESTADO_CONFIG = ESTADO_CASO_CONFIG;
const NOTIF_CONFIG  = NOTIF_ESTADO_CONFIG;

/** Badge para tipo de evento del caso (schema v2 y compat. v1) */
function badgeTipoEvento(tipo) {
  const cfg = TIPO_EVENTO_CONFIG[tipo] ?? { label: tipo, class: 'badge-default' };
  return `<span class="badge ${cfg.class}">${cfg.label}</span>`;
}

/** @deprecated Usar badgeTipoEvento() */
function badgeRuta(ruta) { return badgeTipoEvento(ruta); }

/** Badge para estado del caso */
function badgeEstadoCaso(estado) {
  const cfg = ESTADO_CASO_CONFIG[estado] ?? { label: estado, class: 'badge-default' };
  return `<span class="badge ${cfg.class}">${cfg.label}</span>`;
}

/** @deprecated Usar badgeEstadoCaso() */
function badgeEstado(estado) { return badgeEstadoCaso(estado); }

/** Badge para estado de notificación */
function badgeEstadoNotif(estado) {
  const cfg = NOTIF_ESTADO_CONFIG[estado] ?? { label: estado, class: 'badge-default' };
  return `<span class="badge ${cfg.class}">${cfg.label}</span>`;
}

/** @deprecated Usar badgeEstadoNotif() */
function badgeNotif(estado) { return badgeEstadoNotif(estado); }

// ─── TOAST NOTIFICATIONS ─────────────────────────────────────────────────────

let toastContainer = null;

function getToastContainer() {
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'cs-toast-container';
    toastContainer.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastContainer);
  }
  return toastContainer;
}

/**
 * Muestra una notificación toast.
 * @param {string} message
 * @param {'success'|'error'|'warning'|'info'} type
 * @param {number} duration ms
 */
function showToast(message, type = 'info', duration = 4000) {
  const container = getToastContainer();
  const toast = document.createElement('div');
  toast.className = `cs-toast cs-toast--${type}`;

  const icons = { success: 'check_circle', error: 'error', warning: 'warning', info: 'info' };
  toast.innerHTML = `
    <span class="material-symbols-outlined">${icons[type] ?? 'info'}</span>
    <span class="cs-toast__msg">${escapeHtml(message)}</span>
    <button class="cs-toast__close" aria-label="Cerrar">
      <span class="material-symbols-outlined">close</span>
    </button>
  `;

  toast.querySelector('.cs-toast__close').addEventListener('click', () => dismissToast(toast));
  container.appendChild(toast);

  // Animación de entrada
  requestAnimationFrame(() => toast.classList.add('cs-toast--visible'));

  if (duration > 0) {
    setTimeout(() => dismissToast(toast), duration);
  }
}

function dismissToast(toast) {
  toast.classList.remove('cs-toast--visible');
  toast.addEventListener('transitionend', () => toast.remove(), { once: true });
}

// Atajos
const toast = {
  success: (msg, d) => showToast(msg, 'success', d),
  error:   (msg, d) => showToast(msg, 'error', d),
  warning: (msg, d) => showToast(msg, 'warning', d),
  info:    (msg, d) => showToast(msg, 'info', d),
};

// ─── VALIDACIÓN ─────────────────────────────────────────────────────────────

function validateRequired(fields) {
  const errors = [];
  fields.forEach(({ el, label }) => {
    const value = el?.value?.trim();
    if (!value) errors.push(`${label} es requerido`);
  });
  return errors;
}

// ─── ESCAPE HTML ────────────────────────────────────────────────────────────

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ─── LOADING STATE ───────────────────────────────────────────────────────────

function setLoading(button, loading, text = 'Guardar') {
  if (loading) {
    button.disabled = true;
    button.dataset.originalText = button.innerHTML;
    button.innerHTML = `<span class="spinner"></span> Procesando...`;
  } else {
    button.disabled = false;
    button.innerHTML = button.dataset.originalText ?? text;
  }
}

// ─── PAGINACIÓN ─────────────────────────────────────────────────────────────

function renderPagination(container, currentPage, hasMore, onPageChange) {
  container.innerHTML = '';
  if (currentPage > 1) {
    const prev = document.createElement('button');
    prev.className = 'btn btn-ghost btn-sm';
    prev.innerHTML = '<span class="material-symbols-outlined">chevron_left</span> Anterior';
    prev.addEventListener('click', () => onPageChange(currentPage - 1));
    container.appendChild(prev);
  }
  if (hasMore) {
    const next = document.createElement('button');
    next.className = 'btn btn-ghost btn-sm';
    next.innerHTML = 'Siguiente <span class="material-symbols-outlined">chevron_right</span>';
    next.addEventListener('click', () => onPageChange(currentPage + 1));
    container.appendChild(next);
  }
}

// Exportar al scope global
if (typeof window !== 'undefined') {
  Object.assign(window, {
    formatDate, formatDateTime, timeAgo,
    // Schema v2
    badgeTipoEvento, badgeEstadoCaso, badgeEstadoNotif,
    // Aliases v1 (compat.)
    badgeRuta, badgeEstado, badgeNotif,
    showToast, toast,
    validateRequired, escapeHtml, setLoading, renderPagination,
    // Configs (útiles para código externo)
    TIPO_EVENTO_CONFIG, ESTADO_CASO_CONFIG, NOTIF_ESTADO_CONFIG,
  });
}
