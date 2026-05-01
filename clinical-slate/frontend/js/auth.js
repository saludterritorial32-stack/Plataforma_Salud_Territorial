/**
 * auth.js — Gestión de sesión, login, logout y redirects por rol.
 * Alineado al schema v2: campo 'correo' (no username), 'rol_entidad' en el JWT.
 */

// ─── Claves de sessionStorage ────────────────────────────────────────────────
const TOKEN_KEY = 'cs_token';
const USER_KEY  = 'cs_user';

// ─── Guardar y recuperar sesión ──────────────────────────────────────────────

function saveSession(token, user) {
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearSession() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

function getToken()  { return sessionStorage.getItem(TOKEN_KEY); }

function getUser() {
  try {
    return JSON.parse(sessionStorage.getItem(USER_KEY) ?? 'null');
  } catch {
    return null;
  }
}

function isAuthenticated() { return !!getToken(); }

// ─── Proteger páginas privadas ───────────────────────────────────────────────

function requireAuth() {
  if (!isAuthenticated()) {
    window.location.href = '/pages/login.html';
    return null;
  }
  return getUser();
}

// ─── Roles del sistema (alineados a rol_entidad_enum de BD) ─────────────────
const ROL = {
  SECRETARIA_SALUD:   'secretaria_salud',
  POLICIA:            'policia',
  IPS:                'ips',
  EAPB:               'eapb',
  MEDICINA_LEGAL:     'medicina_legal',
  INSPECCION_POLICIA: 'inspeccion_policia',
  COMISARIA_FAMILIA:  'comisaria_familia',
  FISCALIA:           'fiscalia',
  SECRETARIA_MUJER:   'secretaria_mujer',
};

/**
 * Verifica si el usuario puede crear/editar casos.
 * Solo secretaria_salud tiene ese privilegio en el nuevo schema.
 */
function canCreateCasos(user) {
  return user?.rol_entidad === ROL.SECRETARIA_SALUD;
}

function isAdmin(user) {
  return user?.rol_entidad === ROL.SECRETARIA_SALUD;
}

// ─── Login ───────────────────────────────────────────────────────────────────

/**
 * Login con correo + password (campo 'correo', no 'username').
 * @param {string} correo
 * @param {string} password
 */
async function login(correo, password) {
  const data = await api.post('/auth/login', { correo, password });
  saveSession(data.token, data.user);
  redirectByRole(data.user);
}

// ─── Logout ──────────────────────────────────────────────────────────────────

async function logout() {
  try {
    await api.post('/auth/logout', {});
  } catch {
    // Ignorar errores en logout — siempre limpiar sesión
  } finally {
    clearSession();
    window.location.href = '/pages/login.html';
  }
}

// ─── Redirect según rol entidad ──────────────────────────────────────────────

function redirectByRole(user) {
  // Todos los roles aterrizan en el dashboard
  // El dashboard mostrará vistas diferenciadas según rol_entidad
  window.location.href = '/pages/dashboard.html';
}

// ─── Poblar UI con datos del usuario ────────────────────────────────────────

function populateUserUI() {
  const user = getUser();
  if (!user) return;

  // Nombre de usuario
  document.querySelectorAll('[data-user-nombre]').forEach(el => {
    el.textContent = user.nombre ?? '';
  });

  // Entidad (formateada)
  document.querySelectorAll('[data-user-entidad]').forEach(el => {
    el.textContent = formatRolEntidad(user.rol_entidad);
  });

  // Sector (solo para comisaría y similares)
  document.querySelectorAll('[data-user-sector]').forEach(el => {
    el.textContent = user.sector ? `Sector ${formatSector(user.sector)}` : '';
    el.style.display = user.sector ? '' : 'none';
  });

  // Mostrar/ocultar elementos según rol_entidad
  document.querySelectorAll('[data-require-rol]').forEach(el => {
    const required = el.dataset.requireRol.split(',').map(s => s.trim());
    el.style.display = required.includes(user.rol_entidad) ? '' : 'none';
  });

  // Ocultar acciones de creación para roles no admin
  document.querySelectorAll('[data-require-admin]').forEach(el => {
    el.style.display = isAdmin(user) ? '' : 'none';
  });
}

// ─── Formatters ──────────────────────────────────────────────────────────────

/**
 * Convierte rol_entidad (minúsculas) a nombre legible.
 */
function formatRolEntidad(rol) {
  const map = {
    secretaria_salud:   'Secretaría de Salud',
    policia:            'Policía Nacional',
    ips:                'IPS',
    eapb:               'EAPB',
    medicina_legal:     'Medicina Legal',
    inspeccion_policia: 'Inspección de Policía',
    comisaria_familia:  'Comisaría de Familia',
    fiscalia:           'Fiscalía',
    secretaria_mujer:   'Secretaría de la Mujer',
  };
  return map[rol] ?? rol ?? '—';
}

function formatSector(sector) {
  const map = {
    norte: 'Norte', sur: 'Sur', oriente: 'Oriente',
    occidente: 'Occidente', centro: 'Centro', rural: 'Rural',
    // Backward compat con MAYÚSCULAS
    NORTE: 'Norte', SUR: 'Sur', ORIENTE: 'Oriente',
    OCCIDENTE: 'Occidente', CENTRO: 'Centro', RURAL: 'Rural',
  };
  return map[sector] ?? sector;
}

// Alias para compatibilidad con código viejo
const formatEntidad = formatRolEntidad;

// ─── Exportar al scope global ────────────────────────────────────────────────
if (typeof window !== 'undefined') {
  Object.assign(window, {
    ROL, login, logout, requireAuth,
    getUser, getToken, isAuthenticated,
    isAdmin, canCreateCasos,
    populateUserUI,
    formatRolEntidad, formatEntidad, formatSector,
    saveSession, clearSession,
  });
}
