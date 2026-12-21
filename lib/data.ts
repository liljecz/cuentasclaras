"use server";

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  createSessionToken,
  expectedAdminUsername,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  verifySessionToken,
} from "@/lib/session";
import type { Account, BackupData, Client, CoffeeEntry, CoffeeSale, CoffeeStats, InviteCode, Payment, Settings, TenantUser } from "@/types";

// ---------------------------------------------------------------- Helpers
function friendlyPgError(err: unknown): string {
  const e = err as { message?: string; code?: string } | null;
  const msg = e?.message ?? String(err);
  if (e?.code === "23505" || /duplicate key/i.test(msg)) {
    if (/phone/i.test(msg)) return "Ya existe un cliente registrado con ese teléfono (evita deuda duplicada).";
    if (/cedula/i.test(msg)) return "Ya existe un cliente registrado con esa cédula / CI (evita deuda duplicada).";
    if (/username/i.test(msg)) return "Ese nombre de usuario ya está en uso.";
    return "Ese registro ya existe.";
  }
  if (/clients_phone_check/i.test(msg)) return "El teléfono no tiene un formato válido.";
  if (/ECONNREFUSED|ENOTFOUND|timeout/i.test(msg)) {
    return "No se pudo conectar a PostgreSQL. Verifica DATABASE_URL en Dokploy.";
  }
  return msg;
}

async function runQuery<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw new Error(friendlyPgError(err));
  }
}

function hashSecret(value: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(value, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function verifySecret(value: string, stored: string | null): boolean {
  if (!stored || !stored.includes(":")) return false;
  const [salt, expectedHex] = stored.split(":");
  const actual = scryptSync(value, salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function num<T extends object>(row: T, keys: (keyof T)[]): T {
  const copy = { ...row };
  for (const k of keys) {
    if (copy[k] !== null && copy[k] !== undefined) copy[k] = Number(copy[k]) as T[keyof T];
  }
  return copy;
}

const toSettings = (r: Settings) => num(r, ["exchange_rate_bcv", "coffee_price_per_kg"]);
const toClient = (r: Client) => num(r, ["initial_debt", "total_debt"]);
const toAccount = (r: Account) => num(r, ["amount", "balance"]);
const toPayment = (r: Payment) => num(r, ["amount", "coffee_kg", "coffee_price_per_kg"]);
const toCoffeeSale = (r: CoffeeSale) => num(r, ["kg_sold", "price_per_kg_sold", "total_received_usd"]);

async function setSessionCookie(uid: string, username: string, isAdmin: boolean) {
  const token = await createSessionToken(uid, username, isAdmin);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_INSECURE !== "true",
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
  });
}

/** Verifica cookie y valida en BD que el usuario siga activo. */
async function requireAuth(): Promise<{ id: string; username: string; isAdmin: boolean }> {
  const jar = await cookies();
  const session = await verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!session) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");

  const db = await getDb();
  const { rows } = await db.query<{ id: string; username: string; is_active: boolean; is_admin: boolean }>(
    "select id, username, is_active, is_admin from public.users where id = $1",
    [session.uid],
  );
  const user = rows[0];
  if (!user) throw new Error("Cuenta no encontrada. Vuelve a iniciar sesión.");
  if (!user.is_active) throw new Error("Tu cuenta está suspendida. Contacta al administrador.");
  return { id: user.id, username: user.username, isAdmin: user.is_admin };
}

async function requireAdmin() {
  const user = await requireAuth();
  if (!user.isAdmin) throw new Error("Acceso restringido a administradores.");
  return user;
}

/** Garantiza que el Super-Admin de las variables de entorno exista en public.users. */
async function ensureSuperAdmin(): Promise<void> {
  const adminUser = expectedAdminUsername();
  const adminPass = process.env.APP_PASSWORD ?? "";
  if (!adminPass) return;

  const db = await getDb();
  const { rows } = await db.query<{ id: string }>("select id from public.users where username = $1", [adminUser]);
  if (rows[0]) return;

  const created = await db.query<{ id: string }>(
    "insert into public.users (username, password_hash, is_active, is_admin) values ($1, $2, true, true) returning id",
    [adminUser, hashSecret(adminPass)],
  );
  await db.query("insert into public.settings (user_id, business_name) values ($1, $2) on conflict do nothing", [
    created.rows[0].id,
    "Mi Negocio",
  ]);
}

// ---------------------------------------------------------------- Auth & Registro
export async function loginAction(
  username: string,
  password: string,
  keepSessionOpen = false,
): Promise<{ ok: boolean; error?: string }> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser || !password) return { ok: false, error: "Completa usuario y contraseña." };

  try {
    await ensureSuperAdmin();
    const db = await getDb();
    const { rows } = await db.query<{
      id: string;
      username: string;
      password_hash: string;
      is_active: boolean;
      is_admin: boolean;
    }>("select id, username, password_hash, is_active, is_admin from public.users where username = $1", [cleanUser]);

    const user = rows[0];
    if (!user || !verifySecret(password, user.password_hash)) {
      return { ok: false, error: "Usuario o contraseña incorrectos." };
    }

    if (!user.is_active) {
      return { ok: false, error: "Esta cuenta está suspendida. Contacta al administrador." };
    }

    await db.query(
      "insert into public.settings (user_id, keep_session_open) values ($1, $2) on conflict (user_id) do update set keep_session_open = $2, updated_at = now()",
      [user.id, Boolean(keepSessionOpen)],
    );
    await setSessionCookie(user.id, user.username, user.is_admin);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: friendlyPgError(err) };
  }
}

export async function registerWithInviteAction(input: {
  inviteCode: string;
  username: string;
  businessName: string;
  password: string;
}): Promise<{ ok: boolean; error?: string }> {
  const code = input.inviteCode.trim().toUpperCase();
  const username = input.username.trim().toLowerCase();
  const businessName = input.businessName.trim() || "Mi Negocio";

  if (!code) return { ok: false, error: "Ingresa el código de invitación." };
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return { ok: false, error: "Usuario inválido (3-32 caracteres: letras, números, punto o guion)." };
  }
  if (input.password.length < 6) {
    return { ok: false, error: "La contraseña debe tener al menos 6 caracteres." };
  }

  try {
    const db = await getDb();
    const client = await db.connect();
    try {
      await client.query("begin");
      const inv = await client.query<{ code: string; max_uses: number; uses: number; is_active: boolean }>(
        "select code, max_uses, uses, is_active from public.invite_codes where code = $1 for update",
        [code],
      );
      const invite = inv.rows[0];
      if (!invite || !invite.is_active || invite.uses >= invite.max_uses) {
        await client.query("rollback");
        return { ok: false, error: "Código de invitación inválido o agotado." };
      }

      const created = await client.query<{ id: string }>(
        "insert into public.users (username, password_hash, is_active, is_admin) values ($1, $2, true, false) returning id",
        [username, hashSecret(input.password)],
      );
      const uid = created.rows[0].id;
      await client.query("insert into public.settings (user_id, business_name) values ($1, $2)", [uid, businessName]);
      await client.query("update public.invite_codes set uses = uses + 1 where code = $1", [code]);
      await client.query("commit");

      await setSessionCookie(uid, username, false);
      return { ok: true };
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    return { ok: false, error: friendlyPgError(err) };
  }
}

export async function changeOwnPasswordAction(currentPassword: string, newPassword: string): Promise<void> {
  const user = await requireAuth();
  if (newPassword.length < 6) {
    throw new Error("La nueva contraseña debe tener al menos 6 caracteres.");
  }
  await runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ password_hash: string }>(
      "select password_hash from public.users where id = $1",
      [user.id],
    );
    if (!rows[0] || !verifySecret(currentPassword, rows[0].password_hash)) {
      throw new Error("Tu contraseña actual es incorrecta.");
    }
    await db.query("update public.users set password_hash = $1 where id = $2", [hashSecret(newPassword), user.id]);
  });
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

// ---------------------------------------------------------------- Settings & PIN
const SETTINGS_COLS =
  "user_id, business_name, exchange_rate_bcv, rate_updated_at, currency_base, whatsapp_include_bs, keep_session_open, coffee_enabled, coffee_price_per_kg, updated_at";

export async function fetchSettings(): Promise<Settings> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    await db.query("insert into public.settings (user_id) values ($1) on conflict do nothing", [user.id]);
    const { rows } = await db.query<Settings>(`select ${SETTINGS_COLS} from public.settings where user_id = $1`, [
      user.id,
    ]);
    return { ...toSettings(rows[0]), is_admin: user.isAdmin, username: user.username };
  });
}

export async function updateSettings(
  patch: Partial<
    Pick<
      Settings,
      "business_name" | "exchange_rate_bcv" | "whatsapp_include_bs" | "keep_session_open" | "coffee_enabled" | "coffee_price_per_kg"
    >
  >,
) {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    if ("business_name" in patch && patch.business_name !== undefined) {
      await db.query("update public.settings set business_name = $1, updated_at = now() where user_id = $2", [
        patch.business_name,
        user.id,
      ]);
    }
    if ("exchange_rate_bcv" in patch) {
      await db.query(
        "update public.settings set exchange_rate_bcv = $1, rate_updated_at = now(), updated_at = now() where user_id = $2",
        [patch.exchange_rate_bcv ?? null, user.id],
      );
    }
    if ("whatsapp_include_bs" in patch && patch.whatsapp_include_bs !== undefined) {
      await db.query("update public.settings set whatsapp_include_bs = $1, updated_at = now() where user_id = $2", [
        patch.whatsapp_include_bs,
        user.id,
      ]);
    }
    if ("keep_session_open" in patch && patch.keep_session_open !== undefined) {
      await db.query("update public.settings set keep_session_open = $1, updated_at = now() where user_id = $2", [
        patch.keep_session_open,
        user.id,
      ]);
    }
    if ("coffee_enabled" in patch && patch.coffee_enabled !== undefined) {
      await db.query("update public.settings set coffee_enabled = $1, updated_at = now() where user_id = $2", [
        patch.coffee_enabled,
        user.id,
      ]);
    }
    if ("coffee_price_per_kg" in patch) {
      await db.query("update public.settings set coffee_price_per_kg = $1, updated_at = now() where user_id = $2", [
        patch.coffee_price_per_kg ?? null,
        user.id,
      ]);
    }
  });
}

/** Consulta la tasa oficial BCV desde DolarAPI y la guarda en settings del usuario. */
export async function syncBcvRateAction(): Promise<{ rate: number }> {
  const user = await requireAuth();
  let rate: number | null = null;

  try {
    const res = await fetch("https://ve.dolarapi.com/v1/dolares/oficial", {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const json = (await res.json()) as { promedio?: number; venta?: number; compra?: number };
      const candidate = Number(json.promedio ?? json.venta ?? json.compra);
      if (Number.isFinite(candidate) && candidate > 0) {
        rate = Math.round(candidate * 10000) / 10000;
      }
    }
  } catch {
    // Se maneja abajo si no se obtuvo tasa válida
  }

  if (!rate) {
    throw new Error("No se pudo obtener la tasa BCV en este momento. Puedes ingresarla manualmente.");
  }

  await runQuery(async () => {
    const db = await getDb();
    await db.query(
      "update public.settings set exchange_rate_bcv = $1, rate_updated_at = now(), updated_at = now() where user_id = $2",
      [rate, user.id],
    );
  });

  return { rate };
}

export async function hasPin(): Promise<boolean> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ has: boolean }>(
      "select (pin_hash is not null) as has from public.settings where user_id = $1",
      [user.id],
    );
    return Boolean(rows[0]?.has);
  });
}

export async function verifyPin(pin: string): Promise<boolean> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ pin_hash: string | null }>(
      "select pin_hash from public.settings where user_id = $1",
      [user.id],
    );
    return verifySecret(pin, rows[0]?.pin_hash ?? null);
  });
}

export async function setPin(oldPin: string | null, newPin: string): Promise<void> {
  const user = await requireAuth();
  if (!/^[0-9]{4,6}$/.test(newPin)) {
    throw new Error("El PIN debe tener entre 4 y 6 dígitos.");
  }
  await runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ pin_hash: string | null }>(
      "select pin_hash from public.settings where user_id = $1",
      [user.id],
    );
    const currentHash = rows[0]?.pin_hash ?? null;
    if (currentHash && (!oldPin || !verifySecret(oldPin, currentHash))) {
      throw new Error("PIN actual incorrecto.");
    }
    await db.query("update public.settings set pin_hash = $1, updated_at = now() where user_id = $2", [
      hashSecret(newPin),
      user.id,
    ]);
  });
}

// ---------------------------------------------------------------- Clients
export async function fetchClients(): Promise<Client[]> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<Client>(
      "select * from public.clients where user_id = $1 order by lower(name), created_at",
      [user.id],
    );
    return rows.map(toClient);
  });
}

export async function fetchClient(id: string): Promise<Client | null> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<Client>("select * from public.clients where id = $1 and user_id = $2", [
      id,
      user.id,
    ]);
    return rows[0] ? toClient(rows[0]) : null;
  });
}

export async function createClient(
  name: string,
  phone: string | null,
  initialDebt: number,
  cedula?: string | null,
  telegramUsername?: string | null,
): Promise<Client> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<Client>("select * from public.create_client($1, $2, $3, $4, $5, $6)", [
      user.id,
      name,
      phone,
      initialDebt,
      cedula ?? null,
      telegramUsername ?? null,
    ]);
    return toClient(rows[0]);
  });
}

export async function updateClient(
  id: string,
  patch: Pick<Client, "name" | "phone" | "cedula" | "telegram_username">,
): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query(
      "update public.clients set name = $1, phone = $2, cedula = $3, telegram_username = $4 where id = $5 and user_id = $6",
      [
        patch.name.trim(),
        patch.phone || null,
        patch.cedula?.trim().toUpperCase() || null,
        patch.telegram_username?.trim().replace(/^@/, "") || null,
        id,
        user.id,
      ],
    );
  });
}

export async function deleteClient(id: string): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.clients where id = $1 and user_id = $2", [id, user.id]);
  });
}

// ---------------------------------------------------------------- Movements
export async function fetchMovements(clientId: string): Promise<{ accounts: Account[]; payments: Payment[] }> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const [acc, pay] = await Promise.all([
      db.query<Account>("select * from public.accounts where client_id = $1 and user_id = $2 order by created_at, id", [
        clientId,
        user.id,
      ]),
      db.query<Payment>("select * from public.payments where client_id = $1 and user_id = $2 order by created_at, id", [
        clientId,
        user.id,
      ]),
    ]);
    return {
      accounts: acc.rows.map(toAccount),
      payments: pay.rows.map(toPayment),
    };
  });
}

export async function addAccount(clientId: string, description: string, amount: number): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query(
      "insert into public.accounts (user_id, client_id, description, amount) values ($1, $2, $3, $4)",
      [user.id, clientId, description.trim(), amount],
    );
  });
}

export async function deleteAccount(id: string): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.accounts where id = $1 and user_id = $2", [id, user.id]);
  });
}

export async function addPayment(
  clientId: string,
  amount: number,
  note: string | null,
  accountId: string | null,
  coffee?: { kg: number; pricePerKg: number } | null,
): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query(
      "insert into public.payments (user_id, client_id, amount, note, account_id, coffee_kg, coffee_price_per_kg) values ($1, $2, $3, $4, $5, $6, $7)",
      [
        user.id,
        clientId,
        amount,
        note?.trim() || null,
        accountId,
        coffee?.kg ?? null,
        coffee?.pricePerKg ?? null,
      ],
    );
  });
}

export async function deletePayment(id: string): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.payments where id = $1 and user_id = $2", [id, user.id]);
  });
}

export async function closeAccount(accountId: string, note?: string): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("select public.close_account($1, $2, $3)", [user.id, accountId, note ?? null]);
  });
}

export async function closeAll(clientId: string, note?: string): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("select public.close_all($1, $2, $3)", [user.id, clientId, note ?? null]);
  });
}

// ---------------------------------------------------------------- Café (inventario y ventas)
export async function fetchCoffeeStatsAction(): Promise<CoffeeStats> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const [entriesRes, salesRes] = await Promise.all([
      db.query<CoffeeEntry>(
        `select p.id, p.client_id, c.name as client_name, p.amount, p.coffee_kg, p.coffee_price_per_kg, p.note, p.created_at
           from public.payments p
           join public.clients c on c.id = p.client_id
          where p.user_id = $1 and p.coffee_kg is not null
          order by p.created_at desc, p.id desc`,
        [user.id],
      ),
      db.query<CoffeeSale>(
        "select id, kg_sold, price_per_kg_sold, total_received_usd, note, created_at from public.coffee_sales where user_id = $1 order by created_at desc, id desc",
        [user.id],
      ),
    ]);
    const entries = entriesRes.rows.map((e) => num(e, ["amount", "coffee_kg", "coffee_price_per_kg"]));
    const sales = salesRes.rows.map(toCoffeeSale);
    const total_received_kg = Math.round(entries.reduce((s, e) => s + e.coffee_kg, 0) * 10000) / 10000;
    const total_received_usd = Math.round(entries.reduce((s, e) => s + e.amount, 0) * 100) / 100;
    const total_sold_kg = Math.round(sales.reduce((s, x) => s + x.kg_sold, 0) * 10000) / 10000;
    const total_sold_usd = Math.round(sales.reduce((s, x) => s + x.total_received_usd, 0) * 100) / 100;
    const stock_kg = Math.max(0, Math.round((total_received_kg - total_sold_kg) * 10000) / 10000);
    return {
      total_received_kg,
      total_received_usd,
      total_sold_kg,
      total_sold_usd,
      stock_kg,
      entries,
      sales,
    };
  });
}

export async function addCoffeeSaleAction(input: {
  kgSold: number;
  pricePerKgSold: number;
  totalReceivedUsd: number;
  note?: string;
}): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query(
      "insert into public.coffee_sales (user_id, kg_sold, price_per_kg_sold, total_received_usd, note) values ($1, $2, $3, $4, $5)",
      [user.id, input.kgSold, input.pricePerKgSold, input.totalReceivedUsd, input.note?.trim() || null],
    );
  });
}

export async function deleteCoffeeSaleAction(id: string): Promise<void> {
  const user = await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.coffee_sales where id = $1 and user_id = $2", [id, user.id]);
  });
}

// ---------------------------------------------------------------- Backup & Restore (aislado por tenant)
export async function exportFullBackupAction(): Promise<BackupData> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const [settingsRes, clientsRes, accountsRes, paymentsRes, salesRes] = await Promise.all([
      db.query<Settings>(`select ${SETTINGS_COLS} from public.settings where user_id = $1`, [user.id]),
      db.query<Client>("select * from public.clients where user_id = $1 order by created_at, id", [user.id]),
      db.query<Account>("select * from public.accounts where user_id = $1 order by created_at, id", [user.id]),
      db.query<Payment>("select * from public.payments where user_id = $1 order by created_at, id", [user.id]),
      db.query<CoffeeSale>("select id, kg_sold, price_per_kg_sold, total_received_usd, note, created_at from public.coffee_sales where user_id = $1 order by created_at, id", [user.id]),
    ]);
    const settings = toSettings(settingsRes.rows[0]);
    return {
      app: "CuentasClaras",
      version: 1,
      exported_at: new Date().toISOString(),
      settings: {
        business_name: settings.business_name,
        exchange_rate_bcv: settings.exchange_rate_bcv,
        rate_updated_at: settings.rate_updated_at,
        currency_base: settings.currency_base,
        whatsapp_include_bs: settings.whatsapp_include_bs,
        coffee_enabled: settings.coffee_enabled,
        coffee_price_per_kg: settings.coffee_price_per_kg,
      },
      clients: clientsRes.rows.map(toClient),
      accounts: accountsRes.rows.map(toAccount),
      payments: paymentsRes.rows.map(toPayment),
      coffee_sales: salesRes.rows.map(toCoffeeSale),
    };
  });
}

export async function restoreFullBackupAction(
  payload: unknown,
): Promise<{ clients: number; accounts: number; payments: number }> {
  const user = await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ res: { clients: number; accounts: number; payments: number } }>(
      "select public.restore_backup($1, $2::jsonb) as res",
      [user.id, JSON.stringify(payload)],
    );
    return rows[0].res;
  });
}

// ---------------------------------------------------------------- Super-Admin (/admin)
export async function adminListAction(): Promise<{ users: TenantUser[]; invites: InviteCode[] }> {
  await requireAdmin();
  return runQuery(async () => {
    const db = await getDb();
    const [usersRes, invitesRes] = await Promise.all([
      db.query<TenantUser>(
        `select u.id, u.username, coalesce(s.business_name, 'Mi Negocio') as business_name,
                u.is_active, u.is_admin, u.created_at,
                (select count(*)::int from public.clients c where c.user_id = u.id) as clients_count
           from public.users u
           left join public.settings s on s.user_id = u.id
          order by u.is_admin desc, u.created_at desc`,
      ),
      db.query<InviteCode>("select * from public.invite_codes order by created_at desc"),
    ]);
    return { users: usersRes.rows, invites: invitesRes.rows };
  });
}

export async function adminCreateUserAction(input: {
  username: string;
  password: string;
  businessName: string;
}): Promise<void> {
  await requireAdmin();
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new Error("Usuario inválido (3-32 caracteres: letras, números, punto o guion).");
  }
  if (input.password.length < 6) {
    throw new Error("La contraseña debe tener al menos 6 caracteres.");
  }
  await runQuery(async () => {
    const db = await getDb();
    const res = await db.query<{ id: string }>(
      "insert into public.users (username, password_hash, is_active, is_admin) values ($1, $2, true, false) returning id",
      [username, hashSecret(input.password)],
    );
    await db.query("insert into public.settings (user_id, business_name) values ($1, $2)", [
      res.rows[0].id,
      input.businessName.trim() || "Mi Negocio",
    ]);
  });
}

export async function adminToggleUserAction(userId: string, isActive: boolean): Promise<void> {
  const admin = await requireAdmin();
  if (admin.id === userId) throw new Error("No puedes suspender tu propia cuenta de administrador.");
  await runQuery(async () => {
    const db = await getDb();
    await db.query("update public.users set is_active = $1 where id = $2", [isActive, userId]);
  });
}

export async function adminResetPasswordAction(userId: string, newPassword: string): Promise<void> {
  await requireAdmin();
  if (newPassword.length < 6) throw new Error("La contraseña debe tener al menos 6 caracteres.");
  await runQuery(async () => {
    const db = await getDb();
    await db.query("update public.users set password_hash = $1 where id = $2", [hashSecret(newPassword), userId]);
  });
}

export async function adminDeleteUserAction(userId: string): Promise<void> {
  const admin = await requireAdmin();
  if (admin.id === userId) throw new Error("No puedes eliminar tu propia cuenta.");
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.users where id = $1", [userId]);
  });
}

export async function adminCreateInviteAction(note: string, maxUses: number): Promise<string> {
  await requireAdmin();
  const code = randomBytes(4).toString("hex").toUpperCase();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("insert into public.invite_codes (code, note, max_uses) values ($1, $2, $3)", [
      code,
      note.trim() || null,
      Math.max(1, maxUses),
    ]);
  });
  return code;
}

export async function adminDeleteInviteAction(code: string): Promise<void> {
  await requireAdmin();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.invite_codes where code = $1", [code]);
  });
}
