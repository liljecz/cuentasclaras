"use server";

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  createSessionToken,
  expectedUsername,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  verifySessionToken,
} from "@/lib/session";
import type { Account, BackupData, Client, Payment, Settings } from "@/types";

// ---------------------------------------------------------------- Helpers
function friendlyPgError(err: unknown): string {
  const e = err as { message?: string; code?: string } | null;
  const msg = e?.message ?? String(err);
  if (e?.code === "23505" || /duplicate key/i.test(msg)) {
    if (/phone/i.test(msg)) return "Ya existe un cliente con ese teléfono.";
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

async function requireAuth(): Promise<void> {
  const jar = await cookies();
  const session = await verifySessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!session) throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");
}

function num<T extends object>(row: T, keys: (keyof T)[]): T {
  const copy = { ...row };
  for (const k of keys) {
    if (copy[k] !== null && copy[k] !== undefined) copy[k] = Number(copy[k]) as T[keyof T];
  }
  return copy;
}

const toSettings = (r: Settings) => num(r, ["exchange_rate_bcv"]);
const toClient = (r: Client) => num(r, ["initial_debt", "total_debt"]);
const toAccount = (r: Account) => num(r, ["amount", "balance"]);
const toPayment = (r: Payment) => num(r, ["amount"]);

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function checkPinHash(pin: string, stored: string | null): boolean {
  if (!stored || !stored.includes(":")) return false;
  const [salt, expectedHex] = stored.split(":");
  const actual = scryptSync(pin, salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

// ---------------------------------------------------------------- Auth
export async function loginAction(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
  const expectedPass = process.env.APP_PASSWORD ?? "";
  const expectedUser = expectedUsername();
  if (!expectedPass) return { ok: false, error: "Falta configurar APP_PASSWORD en el servidor." };

  const userOk = safeCompare(username.trim().toLowerCase(), expectedUser.toLowerCase());
  const passOk = safeCompare(password, expectedPass);
  if (!userOk || !passOk) {
    return { ok: false, error: "Usuario o contraseña incorrectos." };
  }

  // Aseguramos conexión e inicialización de esquema al iniciar sesión
  try {
    await getDb();
  } catch (err) {
    return { ok: false, error: friendlyPgError(err) };
  }

  const token = await createSessionToken(expectedUser);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_INSECURE !== "true",
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
  });
  return { ok: true };
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

// ---------------------------------------------------------------- Settings & PIN
const SETTINGS_COLS = "id, business_name, exchange_rate_bcv, rate_updated_at, currency_base, updated_at";

export async function fetchSettings(): Promise<Settings> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<Settings>(`select ${SETTINGS_COLS} from public.settings where id = 1`);
    return toSettings(rows[0]);
  });
}

export async function updateSettings(patch: Partial<Pick<Settings, "business_name" | "exchange_rate_bcv">>) {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    if ("business_name" in patch && patch.business_name !== undefined) {
      await db.query("update public.settings set business_name = $1, updated_at = now() where id = 1", [
        patch.business_name,
      ]);
    }
    if ("exchange_rate_bcv" in patch) {
      await db.query(
        "update public.settings set exchange_rate_bcv = $1, rate_updated_at = now(), updated_at = now() where id = 1",
        [patch.exchange_rate_bcv ?? null],
      );
    }
  });
}

export async function hasPin(): Promise<boolean> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ has: boolean }>("select (pin_hash is not null) as has from public.settings where id = 1");
    return Boolean(rows[0]?.has);
  });
}

export async function verifyPin(pin: string): Promise<boolean> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ pin_hash: string | null }>("select pin_hash from public.settings where id = 1");
    return checkPinHash(pin, rows[0]?.pin_hash ?? null);
  });
}

export async function setPin(oldPin: string | null, newPin: string): Promise<void> {
  await requireAuth();
  if (!/^[0-9]{4,6}$/.test(newPin)) {
    throw new Error("El PIN debe tener entre 4 y 6 dígitos.");
  }
  await runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ pin_hash: string | null }>("select pin_hash from public.settings where id = 1");
    const currentHash = rows[0]?.pin_hash ?? null;
    if (currentHash && (!oldPin || !checkPinHash(oldPin, currentHash))) {
      throw new Error("PIN actual incorrecto.");
    }
    await db.query("update public.settings set pin_hash = $1, updated_at = now() where id = 1", [hashPin(newPin)]);
  });
}

// ---------------------------------------------------------------- Clients
export async function fetchClients(): Promise<Client[]> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<Client>("select * from public.clients order by lower(name), created_at");
    return rows.map(toClient);
  });
}

export async function fetchClient(id: string): Promise<Client | null> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<Client>("select * from public.clients where id = $1", [id]);
    return rows[0] ? toClient(rows[0]) : null;
  });
}

export async function createClient(name: string, phone: string, initialDebt: number): Promise<Client> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<Client>("select * from public.create_client($1, $2, $3)", [
      name,
      phone,
      initialDebt,
    ]);
    return toClient(rows[0]);
  });
}

export async function updateClient(id: string, patch: Pick<Client, "name" | "phone">): Promise<void> {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("update public.clients set name = $1, phone = $2 where id = $3", [
      patch.name.trim(),
      patch.phone,
      id,
    ]);
  });
}

export async function deleteClient(id: string): Promise<void> {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.clients where id = $1", [id]);
  });
}

// ---------------------------------------------------------------- Movements
export async function fetchMovements(clientId: string): Promise<{ accounts: Account[]; payments: Payment[] }> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const [acc, pay] = await Promise.all([
      db.query<Account>("select * from public.accounts where client_id = $1 order by created_at, id", [clientId]),
      db.query<Payment>("select * from public.payments where client_id = $1 order by created_at, id", [clientId]),
    ]);
    return {
      accounts: acc.rows.map(toAccount),
      payments: pay.rows.map(toPayment),
    };
  });
}

export async function addAccount(clientId: string, description: string, amount: number): Promise<void> {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("insert into public.accounts (client_id, description, amount) values ($1, $2, $3)", [
      clientId,
      description.trim(),
      amount,
    ]);
  });
}

export async function deleteAccount(id: string): Promise<void> {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.accounts where id = $1", [id]);
  });
}

export async function addPayment(
  clientId: string,
  amount: number,
  note: string | null,
  accountId: string | null,
): Promise<void> {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("insert into public.payments (client_id, amount, note, account_id) values ($1, $2, $3, $4)", [
      clientId,
      amount,
      note?.trim() || null,
      accountId,
    ]);
  });
}

export async function deletePayment(id: string): Promise<void> {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("delete from public.payments where id = $1", [id]);
  });
}

export async function closeAccount(accountId: string, note?: string): Promise<void> {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("select public.close_account($1, $2)", [accountId, note ?? null]);
  });
}

export async function closeAll(clientId: string, note?: string): Promise<void> {
  await requireAuth();
  await runQuery(async () => {
    const db = await getDb();
    await db.query("select public.close_all($1, $2)", [clientId, note ?? null]);
  });
}

// ---------------------------------------------------------------- Backup & Restore
export async function exportFullBackupAction(): Promise<BackupData> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const [settingsRes, clientsRes, accountsRes, paymentsRes] = await Promise.all([
      db.query<Settings>(`select ${SETTINGS_COLS} from public.settings where id = 1`),
      db.query<Client>("select * from public.clients order by created_at, id"),
      db.query<Account>("select * from public.accounts order by created_at, id"),
      db.query<Payment>("select * from public.payments order by created_at, id"),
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
      },
      clients: clientsRes.rows.map(toClient),
      accounts: accountsRes.rows.map(toAccount),
      payments: paymentsRes.rows.map(toPayment),
    };
  });
}

export async function restoreFullBackupAction(
  payload: unknown,
): Promise<{ clients: number; accounts: number; payments: number }> {
  await requireAuth();
  return runQuery(async () => {
    const db = await getDb();
    const { rows } = await db.query<{ res: { clients: number; accounts: number; payments: number } }>(
      "select public.restore_backup($1::jsonb) as res",
      [JSON.stringify(payload)],
    );
    return rows[0].res;
  });
}
