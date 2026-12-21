# Contexto del Proyecto — CuentasClaras (PWA)

> Documento de cierre para retomar este proyecto abriendo directamente la carpeta `cuentasclaras/`.

---

## 1. Qué es la aplicación
Web App Progresiva (PWA) para el negocio de impresión, sublimación/DTF y servicios del padre del usuario en Venezuela:
- **Stack:** Next.js `16.5.3` (App Router, `output: "standalone"`), React 19, TypeScript, Tailwind CSS v4 y **PostgreSQL directo** (`pg`, sin Supabase).
- **Despliegue destino:** VPS en **Contabo** usando **Dokploy** (Docker multi-stage + PostgreSQL interno).

---

## 2. Lo que ya está hecho y verificado

### Base de datos y reglas contables (`db/schema.sql`, `lib/db.ts`)
- Se eliminó Supabase (`@supabase/*`) y se migró a PostgreSQL directo mediante `pg` (`Pool`) y Server Actions (`lib/data.ts`).
- **Auto-migración:** la primera vez que el servidor conecta (al iniciar sesión), `getDb()` ejecuta `db/schema.sql` de forma idempotente con `pg_advisory_lock`. No hace falta correr SQL manual en Dokploy.
- **Regla única de saldo:** `total_debt = SUMA(accounts.amount) − SUMA(payments.amount)`.
- **Trigger `recalc_client`:** asigna abonos dirigidos (`account_id`) a su nota y distribuye abonos generales en orden FIFO a las notas más antiguas, marcando `is_paid = true` y `paid_at` automáticamente.
- **Funciones transaccionales:** `create_client` (crea *"Deuda inicial migrada"* si hay deuda previa), `close_account`, `close_all` y `restore_backup`.

### Seguridad y acceso (`lib/session.ts`, `proxy.ts`, `app/login/page.tsx`, `components/pin-gate.tsx`)
- Sesión por cookie `HttpOnly` firmada con HMAC-SHA256 (`APP_USER`, `APP_PASSWORD`, `AUTH_SECRET`).
- Protección de rutas en `proxy.ts` (excluye `/api/health`, `/login` y assets PWA).
- Bloqueo rápido por **PIN de 4-6 dígitos** tras 5 min de inactividad (hash `scrypt` guardado en `settings.pin_hash`).

### Módulos funcionales
- **Dashboard (`app/(app)/page.tsx`):** tarjeta fija *"Total por cobrar en la calle"* (USD + Bs. según tasa BCV), buscador en tiempo real (ignora tildes y formato telefónico), pestañas *Con deuda* / *Al día* y botón flotante *Nuevo cliente* (`components/client-form-modal.tsx`, normalización E.164 `+58` por defecto en `lib/phone.ts`).
- **Detalle del cliente (`app/(app)/clientes/[id]/page.tsx`):**
  - *Nueva cuenta* (detalle libre + total con vista previa de acumulado) y *Registrar abono* (`components/movement-forms.tsx`).
  - *Cerrar con check* individual o saldar toda la deuda; las notas pagadas muestran etiqueta simple `✓ Pagada` y fecha en `components/movement-timeline.tsx` (**sin sticker ni tarjeta en imagen**, omitidos por petición del usuario).
- **WhatsApp Composer (`components/whatsapp-composer.tsx`, `lib/whatsapp-templates.ts`):** 4 modos (*Deuda actual*, *Deuda total*, *Deuda + abonos*, *Cuenta saldada*), mensaje acompañante editable, botón *Generar saludo cordial* con variaciones locales según la hora, referencia opcional en Bs., vista previa tipo burbuja, botón `wa.me` y botón *Copiar*.
- **Respaldo y Configuración (`app/(app)/configuracion/page.tsx`, `lib/backup.ts`):** edición de nombre del negocio, tasa BCV y PIN; exportación `.json`, `.csv` (resumen) y `.zip` (3 CSV); compartir nativo (`navigator.share`) en móvil y descarga + enlaces `mailto:` / Telegram / WhatsApp en escritorio; restauración validada con `zod` escribiendo `RESTAURAR`.
- **PWA y Docker:** `app/manifest.ts`, iconos dinámicos (`icon.tsx`, `apple-icon.tsx`, `pwa-icon/[size]/route.tsx`), `public/sw.js`, `public/offline.html`, `app/api/health/route.ts`, `Dockerfile`, `.dockerignore`, `docker-compose.yml` y `README.md`.
- **Verificación:** `eslint` y `npm run build` (`next build` generando `.next/standalone/server.js`) pasaron con código de salida `0`.

### Repositorio Git
- Se inicializó Git dentro de `cuentasclaras/` y se subió a **`https://github.com/liljecz/cuentasclaras.git`** en la rama **`main`** (commit `6c2963b`).
- *(Nota: quedó un `.git` residual en la carpeta padre `sistema deudores/` bloqueado por permisos de Windows; no afecta a `cuentasclaras/`).*

---

## 3. Estado actual en Dokploy y lo que falta por hacer

En Dokploy (proyecto **`cobradora / production`**):
- [x] Proyecto `cobradora / production` creado.
- [x] Servicio PostgreSQL **`cobradora`** creado (aún en estado detenido / punto gris).
- [ ] **Desplegar PostgreSQL:** abrir la tarjeta `cobradora` en Dokploy, pulsar **`Deploy`** (esperar punto verde) y copiar su **Internal Connection URL**.
- [ ] **Crear y desplegar la App en Dokploy:**
  1. `+ Create Service` → `Application`.
  2. Provider: GitHub → `liljecz/cuentasclaras`, rama `main`, Build Path `/`.
  3. Build Type: **`Dockerfile`**.
  4. Variables de entorno (`Environment`):
     - `DATABASE_URL` = Internal Connection URL de `cobradora`
     - `APP_USER` = `admin` (o el usuario deseado)
     - `APP_PASSWORD` = contraseña de acceso
     - `AUTH_SECRET` = cadena aleatoria larga (32+ caracteres)
  5. `Domains`: asignar subdominio apuntando al puerto **`3000`** con **HTTPS (Let's Encrypt)** activado.
  6. Pulsar **`Deploy`**.
- [ ] **Primera configuración en producción:**
  1. Entrar por HTTPS al dominio, iniciar sesión con `APP_USER` y `APP_PASSWORD` (esto creará las tablas automáticamente).
  2. Ir a **Respaldo y Config.** para fijar nombre del negocio, tasa BCV del día y PIN de 4-6 dígitos.
  3. Probar flujo completo en el teléfono e instalar la PWA en pantalla de inicio.
- [ ] *(Opcional)* Borrar la carpeta `.git` residual de `sistema deudores/` desde el Explorador de Windows tras cerrar el editor.
