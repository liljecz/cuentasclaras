# CuentasClaras (PWA) — Next.js + PostgreSQL (Contabo / Dokploy)

Web App Progresiva ligera (**~150 MB de RAM en total** incluyendo PostgreSQL) para gestionar cuentas pendientes de clientes, abonos parciales, cierre con check, respaldos multicanal y envío de estados de cuenta por WhatsApp (*Click to Message*).

No depende de Supabase ni tiene límites de proyectos gratuitos ni pausas por inactividad.

---

## Opción A (Recomendada): Desplegar en Dokploy con Base de Datos + Aplicación

1. **Crear PostgreSQL en Dokploy**
   - En tu proyecto de Dokploy haz clic en **Create Service → Database → PostgreSQL**.
   - Define nombre de base de datos (ej. `cuentasclaras`), usuario y contraseña, y pulsa **Deploy**.
   - Entra al servicio de PostgreSQL y copia la **Internal Connection URL** (ej. `postgresql://postgres:clave@nombre-servicio:5432/cuentasclaras`).

2. **Crear la Aplicación en Dokploy**
   - Haz clic en **Create Service → Application** y conecta tu repositorio Git (si el repo tiene la carpeta `cuentasclaras/` en la raíz o como subcarpeta, ajusta **Build Path** a `/cuentasclaras` si aplica).
   - En **Build Type** elige **Dockerfile** (`Dockerfile`).
   - En la pestaña **Environment**, pega:
     ```env
     DATABASE_URL=postgresql://... (la Internal Connection URL del paso 1)
     APP_USER=admin
     APP_PASSWORD=la-clave-de-acceso-de-tu-padre
     AUTH_SECRET=una-frase-larga-y-aleatoria-de-32-caracteres-o-mas
     ```
   - En la pestaña **Domains**, asigna tu dominio o subdominio (ej. `cuentas.tudominio.com`), puerto del contenedor **`3000`**, y activa **HTTPS (Let's Encrypt)** (HTTPS es requisito de Android/iOS para instalar la PWA y usar `navigator.share`).
   - Haz clic en **Deploy**.

3. **Listo (sin correr SQL manual)**
   - Al iniciar sesión por primera vez en `https://cuentas.tudominio.com`, la aplicación ejecuta automáticamente [`db/schema.sql`](./db/schema.sql) y crea las tablas, índices, triggers contables y funciones transaccionales.

---

## Opción B: Desplegar todo junto con Docker Compose en Dokploy

Si prefieres levantar PostgreSQL y la app en un solo stack:
1. En Dokploy elige **Create Service → Compose** apuntando a [`docker-compose.yml`](./docker-compose.yml).
2. En **Environment** define:
   ```env
   POSTGRES_PASSWORD=clave-interna-db
   APP_USER=admin
   APP_PASSWORD=clave-de-tu-padre
   AUTH_SECRET=cadena-aleatoria-larga
   ```
3. En **Domains** apunta el servicio `app` al puerto `3000` con HTTPS activado y despliega.

---

## Ejecutar en local

1. Copia `.env.local.example` a `.env.local` apuntando a cualquier PostgreSQL local (o levanta solo la BD con `docker compose up -d db`).
2. Ejecuta:
   ```bash
   npm install
   npm run dev
   ```
3. Abre `http://localhost:3000`, entra con `APP_USER` y `APP_PASSWORD`, y en **Respaldo y Config.** configura el nombre del negocio, la tasa BCV del día y el **PIN de 4 a 6 dígitos** para bloqueo rápido.
