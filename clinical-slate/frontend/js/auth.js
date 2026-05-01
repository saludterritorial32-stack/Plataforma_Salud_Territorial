/**
 * auth.js — Nuevo schema (usuario + dependencia, sin rol_entidad)
 * Gestión de sesión JWT para Clinical Slate v2
 */

// ─── isAuthenticated ──────────────────────────────────────────
/** Retorna true si hay token en sessionStorage */
function isAuthenticated() {
  return !!sessionStorage.getItem('cs_token');
}

// ─── getUser ──────────────────────────────────────────────────
/** Retorna el objeto usuario parseado del sessionStorage, o null */
function getUser() {
  const raw = sessionStorage.getItem('cs_user');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

// ─── requireAuth ──────────────────────────────────────────────
/**
 * Verifica que haya sesión activa.
 * Si no hay token, redirige al login.
 * Retorna el objeto usuario (para usarlo en la página).
 */
function requireAuth() {
  if (!isAuthenticated()) {
    window.location.href = 'login.html';
    return null;
  }
  return getUser();
}

// ─── login ────────────────────────────────────────────────────
/**
 * Realiza el POST /api/auth/login.
 * Maneja UI del botón y muestra errores.
 * En éxito guarda token y redirige.
 */
async function login(correo, password) {
  const btn   = document.getElementById('btn-login');
  const errEl = document.getElementById('login-error');

  // Limpiar error previo
  if (errEl) {
    errEl.textContent = '';
    errEl.style.display = 'none';
  }
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Verificando...';
  }

  try {
    const baseUrl = window.API_BASE_URL ?? 'http://localhost:3000/api';
    const res = await fetch(`${baseUrl}/auth/login`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        correo:   correo.trim().toLowerCase(),
        password: password,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error ?? 'Credenciales inválidas');
    }

    // Guardar sesión
    sessionStorage.setItem('cs_token', data.token);
    sessionStorage.setItem('cs_user',  JSON.stringify(data.user));

    // Redirigir al dashboard
    window.location.href = 'dashboard.html';

  } catch (err) {
    // Mostrar error (visible)
    if (errEl) {
      errEl.textContent    = err.message ?? 'Error al conectar con el servidor';
      errEl.style.display  = 'block';
    }
    if (btn) {
      btn.disabled  = false;
      btn.innerHTML = '<span class="material-symbols-outlined">login</span> Iniciar sesión';
    }
    // Re-lanzar para que login.html pueda capturarlo si lo necesita
    throw err;
  }
}

// ─── logout ───────────────────────────────────────────────────
function logout() {
  sessionStorage.clear();
  window.location.href = 'login.html';
}

// ─── isExterno ────────────────────────────────────────────────
/** Retorna true si el usuario autenticado es una entidad externa */
function isExterno() {
  const user = getUser();
  return user ? !!user.is_externo : false;
}

// ─── populateUserUI ───────────────────────────────────────────
/** Rellena elementos con data-user-* con los datos del usuario */
function populateUserUI() {
  const user = getUser();
  if (!user) return;

  const nombre    = user.nombre      ?? '—';
  const dep       = user.dependencia ?? 'Secretaría de Salud';
  const externo   = !!user.is_externo;

  document.querySelectorAll('[data-user-nombre]').forEach(el => el.textContent = nombre);
  document.querySelectorAll('[data-user-entidad]').forEach(el => {
    el.textContent = dep;
    if (externo) el.style.color = 'var(--color-discapacidad)';
  });
  document.querySelectorAll('[data-user-rol]').forEach(el => el.textContent = dep);

  // Mostrar/ocultar elementos de super_usuario / admin
  // Entidades externas tampoco tienen acceso admin
  const esAdmin = !!user.id_superusuario && !externo;
  document.querySelectorAll('[data-require-admin]').forEach(el => {
    el.style.display = esAdmin ? '' : 'none';
  });

  // Mostrar badge de entidad externa en la UI
  if (externo) {
    document.querySelectorAll('[data-user-entidad]').forEach(el => {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.style.cssText = 'font-size:.65rem;padding:2px 6px;margin-left:6px;background:rgba(13,148,136,.2);color:var(--color-discapacidad);border:1px solid rgba(13,148,136,.3);';
      badge.textContent = 'Entidad';
      el.appendChild(badge);
    });
  }
}
