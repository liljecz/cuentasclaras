/**
 * Gestión de sesión multi-tenant con cookies HttpOnly firmadas con HMAC-SHA256.
 */

export const SESSION_COOKIE = "cc_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 días

export interface SessionPayload {
  uid: string;
  u: string;
  admin: boolean;
  exp: number;
}

export function isAppConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.APP_PASSWORD);
}

export function expectedAdminUsername(): string {
  return (process.env.APP_USER || "admin").trim().toLowerCase();
}

function getSecretMaterial(): string {
  const secret = process.env.AUTH_SECRET || process.env.APP_PASSWORD || "";
  if (!secret) throw new Error("Falta AUTH_SECRET o APP_PASSWORD en variables de entorno.");
  return `cuentasclaras:${secret}`;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function importHmacKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    enc.encode(getSecretMaterial()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createSessionToken(uid: string, user: string, isAdmin: boolean): Promise<string> {
  const payloadObj: SessionPayload = {
    uid,
    u: user,
    admin: isAdmin,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify(payloadObj)));
  const key = await importHmacKey();
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token || !isAppConfigured()) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sigStr = token.slice(dot + 1);
  try {
    const key = await importHmacKey();
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      fromBase64Url(sigStr) as BufferSource,
      new TextEncoder().encode(payload),
    );
    if (!valid) return null;
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as Partial<SessionPayload>;
    if (!parsed.uid || !parsed.u || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { uid: parsed.uid, u: parsed.u, admin: Boolean(parsed.admin), exp: parsed.exp };
  } catch {
    return null;
  }
}
