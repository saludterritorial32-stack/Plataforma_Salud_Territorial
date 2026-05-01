/**
 * api.js — Cliente HTTP centralizado para Clinical Slate
 * Maneja autenticación Bearer, errores globales y base URL configurable.
 */

const API_BASE = window.API_BASE_URL ?? 'http://localhost:3000/api';

/**
 * Realiza una petición autenticada a la API.
 * @param {string} endpoint - Ruta relativa (ej: '/casos')
 * @param {RequestInit} [options] - Opciones fetch adicionales
 * @returns {Promise<any>}
 */
async function apiFetch(endpoint, options = {}) {
  const token = sessionStorage.getItem('cs_token');

  const headers = {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(options.headers ?? {}),
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  // Sesión expirada → redirigir al login
  if (response.status === 401) {
    sessionStorage.clear();
    window.location.href = 'login.html';
    return;
  }

  // Intentar parsear JSON siempre
  const contentType = response.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message = data?.error ?? data ?? `Error HTTP ${response.status}`;
    throw new APIError(message, response.status, data);
  }

  return data;
}

class APIError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name  = 'APIError';
    this.status = status;
    this.data   = data;
  }
}

// ─── Métodos de conveniencia ────────────────────────────────────────────────

const api = {
  /** GET */
  get: (endpoint, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    const url = qs ? `${endpoint}?${qs}` : endpoint;
    return apiFetch(url, { method: 'GET' });
  },

  /** POST */
  post: (endpoint, body) =>
    apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body) }),

  /** PATCH */
  patch: (endpoint, body) =>
    apiFetch(endpoint, { method: 'PATCH', body: JSON.stringify(body) }),

  /** PUT */
  put: (endpoint, body) =>
    apiFetch(endpoint, { method: 'PUT', body: JSON.stringify(body) }),

  /** DELETE */
  delete: (endpoint) =>
    apiFetch(endpoint, { method: 'DELETE' }),

  /** Descarga un blob (para PDF) */
  downloadBlob: async (endpoint, filename) => {
    const token = sessionStorage.getItem('cs_token');
    const response = await fetch(`${API_BASE}${endpoint}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('Error al descargar archivo');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
};

// Exportar para uso en módulos y acceso global
if (typeof window !== 'undefined') window.api = api;
if (typeof module !== 'undefined') module.exports = { api, apiFetch, APIError };
