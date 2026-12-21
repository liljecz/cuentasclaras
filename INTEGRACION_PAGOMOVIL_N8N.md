# Futura Actualización — Validación Automática de Pago Móvil (n8n + Múltiples Bancos)

> Guía técnica de referencia para integrar **n8n** (en el mismo servidor Dokploy) con **CuentasClaras** y validar pagos móviles de **múltiples bancos** sin exponer correos personales ni depender de APIs bancarias jurídicas.

---

## 1. Problema que resuelve
Cuando un negocio recibe Pago Móvil en **varios bancos** (Banesco, Mercantil, BDV, Provincial, BNC, etc.), revisar cada banco o capture toma tiempo y se presta a errores o referencias repetidas.

Con esta integración:
1. Los correos de notificación de todos los bancos llegan a una bandeja monitoreada por **n8n**.
2. **n8n** extrae `banco`, `referencia`, `monto_bs` y `telefono_origen` y los envía a **CuentasClaras**.
3. Al registrar un abono en **Bolívares**, el dueño escribe los últimos dígitos de la referencia y CuentasClaras valida al instante que el dinero entró al banco y marca la referencia como conciliada.

---

## 2. Vinculación segura del correo (Multi-Banco y Multi-Tenant)

### Para un negocio propio
1. Crear un correo dedicado exclusivamente a notificaciones bancarias (ej. `pagos.mitaller@gmail.com`) con **Verificación en 2 pasos** + **Contraseña de Aplicación (IMAP)**.
2. En el correo principal (donde llegan los bancos), crear **filtros de reenvío automático** hacia `pagos.mitaller@gmail.com` solo para remitentes bancarios (`banesco.com`, `mercantilbanco.com`, `bancodevenezuela.com`, `provincial.com`, `bncenlinea.com`, etc.).
   - *Ventaja:* si el cliente usa 3 o 4 bancos distintos, todos convergen automáticamente al mismo punto sin que n8n vea correos personales.

### Para múltiples clientes (SaaS / Multi-Tenant)
- Basta **un único n8n** en Dokploy conectado a un buzón con alias (ej. `pagos+<usuario>@tudominio.com`).
- Cada negocio configura el reenvío de sus bancos hacia su alias único.
- n8n lee la cabecera `To` / `Delivered-To` para identificar el negocio destino y enviar su token correspondiente.

---

## 3. Cambios propuestos en Base de Datos (`db/schema.sql`)

```sql
-- Token único por negocio para autenticar webhooks desde n8n
alter table public.settings
  add column if not exists bank_webhook_token text unique;

-- Movimientos bancarios recibidos desde n8n
create table if not exists public.bank_movements (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.users(id) on delete cascade,
  bank_name      text,                    -- Banesco, Mercantil, BDV, BNC, etc.
  reference      text not null,           -- Últimos 4-8 dígitos o referencia completa
  amount_bs      numeric(14,2) not null check (amount_bs > 0),
  sender_phone   text,                    -- Opcional (si el banco lo envía)
  raw_subject    text,
  status         text not null default 'pending' check (status in ('pending', 'matched', 'ignored')),
  payment_id     uuid references public.payments(id) on delete set null,
  received_at    timestamptz not null default now(),
  unique (user_id, bank_name, reference, amount_bs)
);

create index if not exists bank_movements_lookup_idx
  on public.bank_movements (user_id, status, reference);
```

---

## 4. Endpoint en Next.js (`app/api/webhook/banco/route.ts`)

- **Método:** `POST`
- **URL interna recomendada en Dokploy:** `http://cuentasclaras:3000/api/webhook/banco`
- **Cabecera:** `Authorization: Bearer <bank_webhook_token>`
- **Payload JSON esperado desde n8n:**
  ```json
  {
    "bank_name": "Banesco",
    "reference": "00489212",
    "amount_bs": 1712.50,
    "sender_phone": "04141234567",
    "raw_subject": "Notificación Pago Móvil Recibido"
  }
  ```
- **Respuesta:** `201 Created` (o `200 OK` si la referencia ya existía por idempotencia).

---

## 5. Flujo en n8n (4 Nodos)

1. **`Email Trigger (IMAP)`**
   - Host: `imap.gmail.com` · Puerto: `993` · SSL: `true`.
2. **`IF` (Filtro de notificaciones)**
   - Comprueba que el correo contenga palabras clave de ingreso (`Pago Móvil`, `Acreditado`, `Recibido`, `Referencia`, `Bs.`).
3. **`Code` (Parser multi-banco)**
   - Detecta el banco por el dominio del remitente (`from`).
   - Normaliza monto venezolano (`1.712,50` → `1712.50`).
   - Extrae `reference` (números tras `Ref`, `Referencia`, `Nro`) y `sender_phone` (`0412|0414|0416|0424|0426...`).
4. **`HTTP Request`**
   - `POST` al endpoint `/api/webhook/banco` enviando el JSON y el token del negocio.

---

## 6. Experiencia de Usuario en CuentasClaras

1. **En `Respaldo y Config.`:**
   - Sección **"🔗 Automatización Bancaria (n8n)"** con el token secreto del negocio y botón para copiar/regenerar.
2. **En `Registrar abono → Bolívares`:**
   - Campo opcional **`Referencia`**.
   - Al escribir 4+ dígitos, consulta `bank_movements` (`status = 'pending'`).
   - Si coincide, muestra badge verde:
     `✅ Confirmado en Banesco · Bs. 1.712,50 (Ref. 89212)`
   - Al guardar el abono, vincula `payment_id` y marca el movimiento como `matched` (evitando reutilizar la misma referencia).
3. **Vista de movimientos bancarios sin conciliar (opcional):**
   - Lista de pagos móviles recibidos que aún no se han asignado a ningún cliente, para conciliarlos con un clic.
