# Clinical Slate 🏥

Plataforma administrativa de salud pública para la Secretaría de Salud Municipal. Gestión de casos de violencia, sustancias psicoactivas y conducta suicida con notificaciones automáticas a entidades interinstitucionales.

---

## 📁 Estructura del Proyecto

```
clinical-slate/
├── backend/           # API REST — Node.js + Express + TypeScript
│   ├── src/
│   │   ├── config/    # DB pool, constantes y enums
│   │   ├── middleware/ # Auth JWT, control de acceso por rol
│   │   ├── routes/    # Endpoints REST
│   │   └── services/  # Motor notificaciones, AES-256-GCM, PDF
│   ├── schema.sql     # Esquema PostgreSQL completo
│   └── seed.sql       # 15 usuarios pre-cargados
├── frontend/          # SPA — HTML5 + TailwindCSS CDN + Vanilla JS
│   ├── pages/         # 14 páginas HTML
│   ├── js/            # api.js, auth.js, utils.js
│   └── css/           # Sistema de diseño completo
└── docker-compose.yml # Stack local: PostgreSQL + Backend + Nginx
```

---

## 🚀 Inicio Rápido (Docker)

### Prerrequisitos
- Docker Desktop instalado
- Node.js 18+ (para desarrollo local)

### 1. Configurar variables de entorno

```bash
cp backend/.env.example backend/.env
```

Editar `backend/.env` y generar los secretos:

```bash
# Generar JWT_SECRET
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# Generar ENCRYPTION_KEY
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 2. Levantar el stack completo

```bash
docker-compose up -d
```

Esto levanta:
- **PostgreSQL** en `localhost:5432` (con schema + seed automático)
- **Backend API** en `http://localhost:3000`
- **Frontend** en `http://localhost:80`

### 3. Acceder al sistema

Abrir `http://localhost` y usar una de las credenciales pre-cargadas:

| Usuario | Contraseña | Entidad |
|---|---|---|
| `secretaria.salud` | `ClinicalSlate2025!` | Secretaría de Salud (Admin) |
| `policia.nacional` | `ClinicalSlate2025!` | Policía Nacional |
| `ips.municipal` | `ClinicalSlate2025!` | IPS |
| `eapb.municipal` | `ClinicalSlate2025!` | EAPB |
| `medicina.legal` | `ClinicalSlate2025!` | Medicina Legal |
| `comisaria.norte` | `ClinicalSlate2025!` | Comisaría — Sector Norte |
| `comisaria.sur` | `ClinicalSlate2025!` | Comisaría — Sector Sur |
| *(ver seed.sql para todos)* | | |

---

## 💻 Desarrollo Local (sin Docker)

### Backend

```bash
cd backend
npm install
cp .env.example .env
# Editar .env con tu base de datos local
npm run dev
```

### Frontend

Abrir `frontend/pages/login.html` en un navegador o servir con:

```bash
# Con npx serve (sin instalación)
npx serve frontend -p 5500
```

Asegurarse que `API_BASE_URL` en cada página HTML apunte al backend.

---

## 🗄️ Base de Datos

```bash
# Aplicar schema manualmente
psql $DATABASE_URL -f backend/schema.sql

# Cargar datos iniciales
psql $DATABASE_URL -f backend/seed.sql
```

---

## 🔐 Seguridad

| Aspecto | Implementación |
|---|---|
| Autenticación | JWT (8h) + bcrypt (rounds: 12) |
| Datos sensibles | AES-256-GCM (nombre, documentos) |
| Control de acceso | RBAC por entidad + sector geográfico |
| Transporte | HTTPS en producción (SSL en pool PostgreSQL) |
| Headers | Helmet.js (CSP, HSTS, etc.) |

---

## 🌐 Despliegue en Nube (Railway / Render)

### Variables de entorno requeridas en producción

```
NODE_ENV=production
DATABASE_URL=postgresql://...  (URL completa con SSL)
JWT_SECRET=<64-byte hex>
ENCRYPTION_KEY=<32-byte hex>
CORS_ORIGIN=https://tu-dominio.com
PORT=3000
```

### Railway
1. Conectar repositorio en Railway
2. Agregar servicio PostgreSQL de Railway
3. Copiar `DATABASE_URL` automática
4. Agregar las demás variables
5. Deploy automático desde `backend/Dockerfile`

---

## 📋 API Endpoints

| Método | Endpoint | Descripción |
|---|---|---|
| POST | `/api/auth/login` | Autenticación |
| GET | `/api/auth/me` | Usuario actual |
| GET | `/api/casos` | Listar casos |
| POST | `/api/casos` | Crear caso (Paso 1) |
| PATCH | `/api/casos/:id/persona` | Datos persona (Paso 2) |
| PATCH | `/api/casos/:id/finalizar` | Finalizar + notificar |
| GET | `/api/notificaciones` | Notificaciones de la entidad |
| PATCH | `/api/notificaciones/:id` | Gestionar notificación |
| GET/POST | `/api/seguimiento/:casoId` | Seguimiento de casos |
| GET/POST | `/api/atencion/:casoId` | Atención en salud |
| GET | `/api/dashboard/resumen` | KPIs del dashboard |
| GET | `/api/dashboard/reportes` | Datos para reportes |
| GET | `/health` | Estado del servidor |

---

## 🏗️ Tecnologías

- **Backend**: Node.js 18 · Express · TypeScript · pg (PostgreSQL)
- **Frontend**: HTML5 · Vanilla JS ES2022 · CSS Custom Properties
- **Auth**: JSON Web Tokens · bcrypt
- **Cifrado**: AES-256-GCM (Node crypto nativo)
- **PDF**: PDFKit
- **Deploy**: Docker · docker-compose

---

> ⚠️ **Importante**: Cambiar todas las contraseñas pre-cargadas antes del despliegue en producción.
