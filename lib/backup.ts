import JSZip from "jszip";
import { z } from "zod";
import { exportFullBackupAction, restoreFullBackupAction } from "./data";
import { formatDate, formatUSD } from "./money";
import type { Account, BackupData, Payment } from "@/types";

/** Consulta toda la base de datos en PostgreSQL para exportar un respaldo completo. */
export async function exportBackupData(): Promise<BackupData> {
  return exportFullBackupAction();
}

function dateStamp(iso = new Date().toISOString()): string {
  return iso.slice(0, 10);
}

/** Genera el archivo .json para restauración completa. */
export function buildJsonFile(backup: BackupData): File {
  const content = JSON.stringify(backup, null, 2);
  return new File([content], `cuentasclaras-respaldo-${dateStamp(backup.exported_at)}.json`, {
    type: "application/json",
  });
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v).replace(/\r?\n/g, " ");
  return /[",;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))];
  return "\uFEFF" + lines.join("\r\n");
}

/** Genera un archivo .csv legible para humanos con el resumen de clientes y movimientos. */
export function buildSummaryCsvFile(backup: BackupData): File {
  const accByClient = new Map<string, Account[]>();
  const payByClient = new Map<string, Payment[]>();
  for (const a of backup.accounts) {
    accByClient.set(a.client_id, [...(accByClient.get(a.client_id) ?? []), a]);
  }
  for (const p of backup.payments) {
    payByClient.set(p.client_id, [...(payByClient.get(p.client_id) ?? []), p]);
  }

  const headers = [
    "Cliente",
    "Telefono",
    "Saldo_Pendiente_USD",
    "Total_Notas_USD",
    "Total_Abonos_USD",
    "Notas_Pendientes",
    "Creado",
  ];
  const rows = backup.clients.map((c) => {
    const accs = accByClient.get(c.id) ?? [];
    const pays = payByClient.get(c.id) ?? [];
    const sumAcc = accs.reduce((s, a) => s + a.amount, 0);
    const sumPay = pays.reduce((s, p) => s + p.amount, 0);
    const pendingCount = accs.filter((a) => !a.is_paid).length;
    return [
      c.name,
      c.phone,
      c.total_debt.toFixed(2),
      sumAcc.toFixed(2),
      sumPay.toFixed(2),
      pendingCount,
      formatDate(c.created_at),
    ];
  });

  const csv = toCsv(headers, rows);
  return new File([csv], `cuentasclaras-clientes-${dateStamp(backup.exported_at)}.csv`, {
    type: "text/csv;charset=utf-8",
  });
}

/** Genera un .zip con los 3 CSV detallados (clientes, cuentas y abonos). */
export async function buildZipCsvFile(backup: BackupData): Promise<File> {
  const clientName = new Map(backup.clients.map((c) => [c.id, c.name]));
  const zip = new JSZip();

  zip.file(
    "clientes.csv",
    toCsv(
      ["ID", "Nombre", "Telefono", "Deuda_Inicial_USD", "Saldo_Pendiente_USD", "Fecha_Creacion"],
      backup.clients.map((c) => [c.id, c.name, c.phone, c.initial_debt.toFixed(2), c.total_debt.toFixed(2), c.created_at]),
    ),
  );

  zip.file(
    "cuentas.csv",
    toCsv(
      ["ID", "Cliente", "Detalle", "Monto_USD", "Resta_USD", "Pagada", "Fecha_Pago", "Fecha_Creacion"],
      backup.accounts.map((a) => [
        a.id,
        clientName.get(a.client_id) ?? a.client_id,
        a.description,
        a.amount.toFixed(2),
        a.balance.toFixed(2),
        a.is_paid ? "SI" : "NO",
        a.paid_at ?? "",
        a.created_at,
      ]),
    ),
  );

  zip.file(
    "abonos.csv",
    toCsv(
      ["ID", "Cliente", "Cuenta_ID", "Monto_USD", "Nota", "Fecha_Creacion"],
      backup.payments.map((p) => [
        p.id,
        clientName.get(p.client_id) ?? p.client_id,
        p.account_id ?? "",
        p.amount.toFixed(2),
        p.note ?? "",
        p.created_at,
      ]),
    ),
  );

  const blob = await zip.generateAsync({ type: "blob" });
  return new File([blob], `cuentasclaras-csv-${dateStamp(backup.exported_at)}.zip`, {
    type: "application/zip",
  });
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function canNativeShareFile(file: File): boolean {
  try {
    return typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export async function shareFilesNative(files: File[], summary: string): Promise<boolean> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  if (typeof navigator.canShare === "function" && !navigator.canShare({ files })) return false;
  await navigator.share({
    title: "Respaldo CuentasClaras",
    text: summary,
    files,
  });
  return true;
}

export function buildBackupSummaryText(backup: BackupData): string {
  const totalReceivable = backup.clients.filter((c) => c.total_debt > 0).reduce((s, c) => s + c.total_debt, 0);
  const debtors = backup.clients.filter((c) => c.total_debt > 0).length;
  return [
    `Respaldo CuentasClaras — ${backup.settings.business_name || "Mi Negocio"}`,
    `Fecha: ${formatDate(backup.exported_at)}`,
    `Clientes: ${backup.clients.length} (${debtors} con deuda)`,
    `Cuentas registradas: ${backup.accounts.length}`,
    `Abonos registrados: ${backup.payments.length}`,
    `Total por cobrar: ${formatUSD(totalReceivable)}`,
    "",
    "(Adjunta el archivo descargado en este mensaje para guardar tu copia).",
  ].join("\n");
}

export function mailtoBackupUrl(backup: BackupData): string {
  const subject = `Respaldo CuentasClaras (${dateStamp(backup.exported_at)})`;
  const body = buildBackupSummaryText(backup);
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function telegramShareUrl(backup: BackupData): string {
  const text = buildBackupSummaryText(backup);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://cuentasclaras.app";
  return `https://t.me/share/url?url=${encodeURIComponent(origin)}&text=${encodeURIComponent(text)}`;
}

export function whatsappBackupNoteUrl(backup: BackupData): string {
  return `https://wa.me/?text=${encodeURIComponent(buildBackupSummaryText(backup))}`;
}

// ------------------------------------------------------------------ Restauración (.json)
const uuidSchema = z.string().uuid();
const numCoerce = z
  .union([z.number(), z.string()])
  .transform((v) => Number(v))
  .refine((n) => Number.isFinite(n), "Número inválido");

const backupSchema = z.object({
  app: z.literal("CuentasClaras").optional(),
  version: z.number().int().positive().optional(),
  exported_at: z.string().optional(),
  settings: z
    .object({
      business_name: z.string().min(1).optional(),
      exchange_rate_bcv: z.union([numCoerce, z.null()]).optional(),
      rate_updated_at: z.string().nullable().optional(),
      currency_base: z.string().optional(),
      whatsapp_include_bs: z.boolean().optional(),
      coffee_enabled: z.boolean().optional(),
      coffee_price_per_kg: z.union([numCoerce, z.null()]).optional(),
    })
    .optional(),
  clients: z.array(
    z.object({
      id: uuidSchema,
      name: z.string().min(1),
      phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/, "Teléfono E.164 inválido"),
      initial_debt: numCoerce.optional().default(0),
      total_debt: numCoerce.optional().default(0),
      created_at: z.string(),
    }),
  ),
  accounts: z.array(
    z.object({
      id: uuidSchema,
      client_id: uuidSchema,
      description: z.string().min(1),
      amount: numCoerce.refine((n) => n > 0, "Monto debe ser > 0"),
      balance: numCoerce.optional().default(0),
      is_paid: z.boolean().optional().default(false),
      paid_at: z.string().nullable().optional().default(null),
      created_at: z.string(),
    }),
  ),
  payments: z.array(
    z.object({
      id: uuidSchema,
      client_id: uuidSchema,
      account_id: uuidSchema.nullable().optional().default(null),
      amount: numCoerce.refine((n) => n > 0, "Monto debe ser > 0"),
      coffee_kg: z.union([numCoerce, z.null()]).optional().default(null),
      coffee_price_per_kg: z.union([numCoerce, z.null()]).optional().default(null),
      note: z.string().nullable().optional().default(null),
      created_at: z.string(),
    }),
  ),
  coffee_sales: z
    .array(
      z.object({
        id: uuidSchema,
        kg_sold: numCoerce.refine((n) => n > 0, "Kg debe ser > 0"),
        price_per_kg_sold: numCoerce.refine((n) => n > 0, "Precio debe ser > 0"),
        total_received_usd: numCoerce.refine((n) => n > 0, "Total debe ser > 0"),
        note: z.string().nullable().optional().default(null),
        created_at: z.string(),
      }),
    )
    .optional()
    .default([]),
});

export type ValidatedBackup = z.infer<typeof backupSchema>;

export async function parseBackupFile(file: File): Promise<ValidatedBackup> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error("El archivo no es un JSON válido.");
  }
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(`Formato de respaldo inválido (${first?.path.join(".") || "raíz"}: ${first?.message ?? "error"})`);
  }
  return parsed.data;
}

export async function restoreBackup(data: ValidatedBackup): Promise<{ clients: number; accounts: number; payments: number }> {
  return restoreFullBackupAction(data);
}
