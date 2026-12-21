/** Normalización y validación de teléfonos a formato E.164 (+58 por defecto). */

export const DEFAULT_PREFIX = "+58";

export const COUNTRY_PREFIXES = [
  { code: "+58", label: "🇻🇪 +58" },
  { code: "+57", label: "🇨🇴 +57" },
  { code: "+1", label: "🇺🇸 +1" },
  { code: "+34", label: "🇪🇸 +34" },
  { code: "+51", label: "🇵🇪 +51" },
  { code: "+56", label: "🇨🇱 +56" },
  { code: "+593", label: "🇪🇨 +593" },
  { code: "+507", label: "🇵🇦 +507" },
  { code: "+54", label: "🇦🇷 +54" },
] as const;

const E164 = /^\+[1-9]\d{7,14}$/;

/** Solo dígitos (y conserva un "+" inicial si lo hay). */
export function cleanPhoneInput(raw: string): string {
  const trimmed = raw.trim();
  const plus = trimmed.startsWith("+") ? "+" : "";
  return plus + trimmed.replace(/\D/g, "");
}

/**
 * Convierte la entrada del usuario a E.164.
 * - "0414-123.45.67" con prefijo +58  → "+584141234567"
 * - "414 1234567"    con prefijo +58  → "+584141234567"
 * - "+57 300 123 4567"                → "+573001234567" (respeta el + escrito)
 * - "00584141234567"                  → "+584141234567"
 */
export function normalizePhone(raw: string, prefix: string = DEFAULT_PREFIX): string | null {
  let value = cleanPhoneInput(raw);
  if (!value) return null;

  if (value.startsWith("+")) {
    return E164.test(value) ? value : null;
  }
  if (value.startsWith("00")) {
    value = "+" + value.slice(2);
    return E164.test(value) ? value : null;
  }

  const prefixDigits = prefix.replace(/\D/g, "");
  // Ya trae el código de país sin "+" (ej. 584141234567)
  if (value.startsWith(prefixDigits) && value.length >= prefixDigits.length + 9) {
    value = "+" + value;
    return E164.test(value) ? value : null;
  }
  // Quitar el 0 troncal nacional (0414 → 414)
  value = value.replace(/^0+/, "");
  const full = `+${prefixDigits}${value}`;
  if (!E164.test(full)) return null;
  // Venezuela: los móviles/fijos tienen 10 dígitos nacionales
  if (prefixDigits === "58" && value.length !== 10) return null;
  return full;
}

export function isValidE164(phone: string): boolean {
  return E164.test(phone);
}

/** Número sin "+" para wa.me / t.me */
export function phoneForWhatsApp(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "");
}

/** Presentación legible: +58 414-123.45.67 */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "Sin teléfono";
  const m = phone.match(/^\+58(\d{3})(\d{3})(\d{2})(\d{2})$/);
  if (m) return `+58 ${m[1]}-${m[2]}.${m[3]}.${m[4]}`;
  return phone;
}

/**
 * Normaliza Cédula / RIF:
 * - "12.345.678" -> "V-12345678"
 * - "v 12345678" -> "V-12345678"
 * - "E-84123456" -> "E-84123456"
 */
export function normalizeCedula(raw: string): string | null {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!clean) return null;
  const match = clean.match(/^([VEJG])?(\d{5,11})$/);
  if (!match) return null;
  const letter = match[1] ?? "V";
  return `${letter}-${match[2]}`;
}
