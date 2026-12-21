/** Formato de dinero: moneda base (USD) y referencia en Bs. */

const usdFormatter = new Intl.NumberFormat("es-VE", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const bsFormatter = new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$ 25,00" → usamos formato simple "$25,00" para WhatsApp */
export function formatUSD(value: number): string {
  return usdFormatter.format(Number(value) || 0).replace(/\s/g, "").replace("US$", "$");
}

export function formatBs(value: number): string {
  return `Bs. ${bsFormatter.format(Number(value) || 0)}`;
}

export function toBs(usd: number, rate: number | null | undefined): number | null {
  if (!rate || rate <= 0) return null;
  return Math.round(usd * rate * 100) / 100;
}

/** "$25,00 (Bs. 1.150,00)" o solo "$25,00" si no hay tasa */
export function formatDual(usd: number, rate: number | null | undefined): string {
  const bs = toBs(usd, rate);
  return bs === null ? formatUSD(usd) : `${formatUSD(usd)} (${formatBs(bs)})`;
}

/** Acepta "25,50", "25.50", "1.250,50" y devuelve número o null */
export function parseAmount(raw: string): number | null {
  let s = raw.trim().replace(/[^\d.,]/g, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (lastDot > lastComma && lastComma !== -1) {
    s = s.replace(/,/g, "");
  } else if (lastComma === -1 && (s.match(/\./g)?.length ?? 0) > 1) {
    s = s.replace(/\./g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

const dateFormatter = new Intl.DateTimeFormat("es-VE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const dateTimeFormatter = new Intl.DateTimeFormat("es-VE", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}
