"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { usePinLock } from "@/components/pin-gate";
import { useSettings } from "@/components/settings-provider";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import {
  buildAiContextFile,
  buildBackupSummaryText,
  buildExcelFile,
  buildJsonFile,
  buildMarkdownProjectFile,
  buildPdfFile,
  buildSummaryCsvFile,
  buildZipCsvFile,
  canNativeShareFile,
  downloadFile,
  exportBackupData,
  mailtoBackupUrl,
  parseBackupFile,
  restoreBackup,
  shareFilesNative,
  telegramShareUrl,
  whatsappBackupNoteUrl,
  type ValidatedBackup,
} from "@/lib/backup";
import { changeOwnPasswordAction, setPin, signOut, syncBcvRateAction, updateSettings } from "@/lib/data";
import { formatDate, formatDateTime, parseAmount } from "@/lib/money";
import type { BackupData } from "@/types";

export default function ConfiguracionPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Respaldo y Configuración</h1>
        <p className="text-sm text-slate-500">Tasa del día, seguridad por PIN y copias de seguridad de tus cuentas.</p>
      </div>

      <BusinessAndRateCard />
      <BackupSection />
      <RestoreSection />
      <PinSecurityCard />
      <PasswordCard />
      <SessionCard />
    </div>
  );
}

// ------------------------------------------------------------------ Negocio y Tasa BCV
function BusinessAndRateCard() {
  const { settings, reload } = useSettings();
  const toast = useToast();
  const [name, setName] = useState<string | null>(null);
  const [rateInput, setRateInput] = useState<string | null>(null);
  const [includeBsInput, setIncludeBsInput] = useState<boolean | null>(null);
  const [coffeeEnabledInput, setCoffeeEnabledInput] = useState<boolean | null>(null);
  const [coffeePriceInput, setCoffeePriceInput] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const currentName = name ?? settings?.business_name ?? "";
  const currentRate =
    rateInput ?? (settings?.exchange_rate_bcv ? String(settings.exchange_rate_bcv).replace(".", ",") : "");
  const currentIncludeBs = includeBsInput ?? settings?.whatsapp_include_bs ?? true;
  const currentCoffeeEnabled = coffeeEnabledInput ?? settings?.coffee_enabled ?? false;
  const currentCoffeePrice =
    coffeePriceInput ?? (settings?.coffee_price_per_kg ? String(settings.coffee_price_per_kg).replace(".", ",") : "");

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentName.trim()) return toast.error("Escribe el nombre del negocio");
    const parsedRate = currentRate.trim() ? parseAmount(currentRate) : null;
    if (currentRate.trim() && (!parsedRate || parsedRate <= 0)) {
      return toast.error("La tasa BCV debe ser un número mayor a 0");
    }
    const parsedCoffeePrice = currentCoffeePrice.trim() ? parseAmount(currentCoffeePrice) : null;
    if (currentCoffeeEnabled && currentCoffeePrice.trim() && (!parsedCoffeePrice || parsedCoffeePrice <= 0)) {
      return toast.error("El precio por kg de café debe ser mayor a 0");
    }
    setSaving(true);
    try {
      await updateSettings({
        business_name: currentName.trim(),
        exchange_rate_bcv: parsedRate,
        whatsapp_include_bs: currentIncludeBs,
        coffee_enabled: currentCoffeeEnabled,
        coffee_price_per_kg: parsedCoffeePrice,
      });
      setName(null);
      setRateInput(null);
      setIncludeBsInput(null);
      setCoffeeEnabledInput(null);
      setCoffeePriceInput(null);
      reload();
      toast.success("Configuración guardada");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">💱 Tasa BCV y Negocio</h2>
      <p className="mt-0.5 text-sm text-slate-500">
        Se usa en el dashboard y en los mensajes de WhatsApp para mostrar la referencia en Bolívares.
      </p>

      <form onSubmit={onSave} className="mt-4 space-y-4">
        <Field label="Nombre del negocio">
          <Input
            value={currentName}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Impresiones y Sublimación El Taller"
          />
        </Field>

        <Field
          label="Tasa del día BCV (Bs. por $1)"
          hint={
            settings?.rate_updated_at
              ? `Última actualización: ${formatDateTime(settings.rate_updated_at)}`
              : "Déjala vacía si solo quieres mostrar montos en USD"
          }
        >
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[160px] flex-1">
              <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-sm font-semibold text-slate-400">
                Bs.
              </span>
              <Input
                inputMode="decimal"
                value={currentRate}
                onChange={(e) => setRateInput(e.target.value)}
                placeholder="Ej: 68,50"
                className="pl-12 font-bold tabular-nums"
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              size="md"
              loading={syncing}
              onClick={async () => {
                setSyncing(true);
                try {
                  const { rate } = await syncBcvRateAction();
                  setRateInput(null);
                  reload();
                  toast.success(`Tasa BCV actualizada: Bs. ${String(rate).replace(".", ",")}`);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "No se pudo consultar BCV");
                } finally {
                  setSyncing(false);
                }
              }}
            >
              🔄 Tasa BCV hoy
            </Button>
          </div>
        </Field>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={currentIncludeBs}
            onChange={(e) => setIncludeBsInput(e.target.checked)}
            className="size-4 accent-emerald-600"
          />
          Incluir conversión en Bs. ($ y Bs.) por defecto en mensajes de WhatsApp
        </label>

        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-slate-800">
            <input
              type="checkbox"
              checked={currentCoffeeEnabled}
              onChange={(e) => setCoffeeEnabledInput(e.target.checked)}
              className="size-4 accent-amber-700"
            />
            ☕ Activar módulo de pagos y contabilidad en Café (kg / gr)
          </label>
          <p className="text-xs text-slate-600">
            Si no recibes café como forma de pago, déjalo desmarcado para mantener la interfaz limpia.
          </p>
          {currentCoffeeEnabled && (
            <Field label="Precio de 1 kg de café ($ USD)" hint="Ej: 6,00 — se usa al recibir abonos en café">
              <div className="relative max-w-xs">
                <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-sm font-semibold text-slate-400">
                  $
                </span>
                <Input
                  inputMode="decimal"
                  value={currentCoffeePrice}
                  onChange={(e) => setCoffeePriceInput(e.target.value)}
                  placeholder="Ej: 6,00"
                  className="pl-9 font-bold tabular-nums"
                />
              </div>
            </Field>
          )}
        </div>

        <Button type="submit" size="md" loading={saving}>
          Guardar cambios
        </Button>
      </form>
    </section>
  );
}

// ------------------------------------------------------------------ Respaldo y Compartir
function BackupSection() {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [backup, setBackup] = useState<BackupData | null>(null);
  const [files, setFiles] = useState<{
    json: File;
    csv: File;
    zip: File;
    xlsx: File;
    pdf: File;
    mdProject: File;
    mdAi: File;
  } | null>(null);

  const generate = async () => {
    setLoading(true);
    try {
      const data = await exportBackupData();
      const json = buildJsonFile(data);
      const csv = buildSummaryCsvFile(data);
      const [zip, xlsx, pdf] = await Promise.all([
        buildZipCsvFile(data),
        buildExcelFile(data),
        buildPdfFile(data),
      ]);
      const mdProject = buildMarkdownProjectFile(data);
      const mdAi = buildAiContextFile(data);
      setBackup(data);
      setFiles({ json, csv, zip, xlsx, pdf, mdProject, mdAi });
      toast.success("Respaldo generado en todos los formatos");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo generar el respaldo");
    } finally {
      setLoading(false);
    }
  };

  const shareSingle = async (file: File) => {
    if (!backup) return;
    try {
      const shared = await shareFilesNative([file], buildBackupSummaryText(backup));
      if (!shared) {
        downloadFile(file);
        toast.info("Archivo descargado. Adjúntalo en Correo, Telegram o WhatsApp.");
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      toast.error("No se pudo compartir. Usa la descarga directa.");
    }
  };

  const nativeSupported = files ? canNativeShareFile(files.json) : false;

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">📦 Generar Respaldo Completo</h2>
      <p className="mt-0.5 text-sm text-slate-500">
        Exporta todos los clientes, cuentas y abonos en formato <strong>.json</strong> (para restaurar) y{" "}
        <strong>.csv</strong> (para abrir en Excel o Google Sheets).
      </p>

      <div className="mt-4">
        <Button size="lg" className="w-full" onClick={generate} loading={loading}>
          {backup ? "🔄 Volver a generar respaldo" : "📥 Generar Respaldo Completo"}
        </Button>
      </div>

      {backup && files && (
        <div className="mt-4 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-bold text-emerald-900">
              ✓ Respaldo listo ({backup.clients.length} clientes · {backup.accounts.length} cuentas ·{" "}
              {backup.payments.length} abonos)
            </span>
            <span className="text-xs text-emerald-700">{formatDateTime(backup.exported_at)}</span>
          </div>

          {nativeSupported && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button variant="primary" size="md" onClick={() => shareSingle(files.json)}>
                📲 Compartir .JSON (WhatsApp / Telegram / Correo)
              </Button>
              <Button variant="secondary" size="md" onClick={() => shareSingle(files.csv)}>
                📲 Compartir .CSV (Excel)
              </Button>
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Descarga directa</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Button variant="secondary" size="sm" onClick={() => downloadFile(files.json)}>
                ⬇️ .JSON (Restaurar)
              </Button>
              <Button variant="secondary" size="sm" onClick={() => downloadFile(files.xlsx)}>
                ⬇️ Excel (.XLSX)
              </Button>
              <Button variant="secondary" size="sm" onClick={() => downloadFile(files.pdf)}>
                ⬇️ Reporte .PDF
              </Button>
              <Button variant="secondary" size="sm" onClick={() => downloadFile(files.csv)}>
                ⬇️ Resumen .CSV
              </Button>
              <Button variant="secondary" size="sm" onClick={() => downloadFile(files.zip)}>
                ⬇️ Tablas .ZIP (CSV)
              </Button>
              <Button variant="secondary" size="sm" onClick={() => downloadFile(files.mdProject)}>
                ⬇️ Markdown (.MD)
              </Button>
              <Button variant="secondary" size="sm" onClick={() => downloadFile(files.mdAi)} className="col-span-2 sm:col-span-3">
                🤖 Contexto para IA (.MD)
              </Button>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Enviar por Correo / Telegram / WhatsApp (escritorio)
            </p>
            <p className="mb-2 text-xs text-slate-500">
              Primero descarga el archivo arriba y luego abre tu canal para adjuntarlo:
            </p>
            <div className="flex flex-wrap gap-2">
              <a href={mailtoBackupUrl(backup)} className={buttonClass("secondary", "sm")}>
                ✉️ Abrir Correo
              </a>
              <a
                href={telegramShareUrl(backup)}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass("secondary", "sm")}
              >
                ✈️ Telegram
              </a>
              <a
                href={whatsappBackupNoteUrl(backup)}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass("secondary", "sm")}
              >
                💬 WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ Restaurar desde .JSON
function RestoreSection() {
  const toast = useToast();
  const { reload: reloadSettings } = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [candidate, setCandidate] = useState<{ name: string; data: ValidatedBackup } | null>(null);
  const [confirmWord, setConfirmWord] = useState("");
  const [restoring, setRestoring] = useState(false);

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = await parseBackupFile(file);
      setConfirmWord("");
      setCandidate({ name: file.name, data });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Archivo inválido");
    }
  };

  const executeRestore = async () => {
    if (!candidate || confirmWord.trim().toUpperCase() !== "RESTAURAR") return;
    setRestoring(true);
    try {
      const res = await restoreBackup(candidate.data);
      reloadSettings();
      toast.success(`Restauración completada: ${res.clients} clientes, ${res.accounts} cuentas, ${res.payments} abonos`);
      setCandidate(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo restaurar");
    } finally {
      setRestoring(false);
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">♻️ Restaurar desde archivo .JSON</h2>
      <p className="mt-0.5 text-sm text-slate-500">
        Carga un archivo <code className="rounded bg-slate-100 px-1">.json</code> generado por CuentasClaras. Se
        pedirá confirmación antes de reemplazar los datos actuales.
      </p>

      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onPickFile} />

      <div className="mt-4">
        <Button variant="secondary" size="md" onClick={() => fileRef.current?.click()}>
          📂 Seleccionar archivo .JSON
        </Button>
      </div>

      <Modal
        open={Boolean(candidate)}
        onClose={() => !restoring && setCandidate(null)}
        title="Confirmar restauración"
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" size="md" className="flex-1" onClick={() => setCandidate(null)} disabled={restoring}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              size="md"
              className="flex-1"
              disabled={confirmWord.trim().toUpperCase() !== "RESTAURAR"}
              loading={restoring}
              onClick={executeRestore}
            >
              Restaurar ahora
            </Button>
          </div>
        }
      >
        {candidate && (
          <div className="space-y-4 text-sm text-slate-700">
            <div className="rounded-2xl bg-amber-50 p-4 text-amber-900">
              <p className="font-bold">⚠️ Atención: se reemplazarán los datos actuales</p>
              <p className="mt-1">
                Archivo: <strong>{candidate.name}</strong>
                {candidate.data.exported_at ? ` (${formatDate(candidate.data.exported_at)})` : ""}
              </p>
              <ul className="mt-2 list-inside list-disc">
                <li>
                  <strong>{candidate.data.clients.length}</strong> clientes
                </li>
                <li>
                  <strong>{candidate.data.accounts.length}</strong> cuentas
                </li>
                <li>
                  <strong>{candidate.data.payments.length}</strong> abonos
                </li>
              </ul>
            </div>

            <Field label='Escribe "RESTAURAR" para confirmar'>
              <Input
                value={confirmWord}
                onChange={(e) => setConfirmWord(e.target.value)}
                placeholder="RESTAURAR"
                autoComplete="off"
              />
            </Field>
          </div>
        )}
      </Modal>
    </section>
  );
}

// ------------------------------------------------------------------ Seguridad PIN
function PinSecurityCard() {
  const { pinEnabled, refreshPin, lock } = usePinLock();
  const toast = useToast();
  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [saving, setSaving] = useState(false);

  const onSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(newPin)) return toast.error("El nuevo PIN debe tener entre 4 y 6 números");
    if (pinEnabled && !oldPin) return toast.error("Ingresa tu PIN actual");
    setSaving(true);
    try {
      await setPin(pinEnabled ? oldPin : null, newPin);
      setOldPin("");
      setNewPin("");
      refreshPin();
      toast.success(pinEnabled ? "PIN actualizado" : "PIN activado");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar el PIN");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">🔒 Bloqueo rápido por PIN</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {pinEnabled
              ? "Activo: se pide tras 5 minutos sin uso o al pulsar el candado."
              : "Configura un PIN de 4 a 6 dígitos para bloquear la pantalla rápidamente."}
          </p>
        </div>
        {pinEnabled && (
          <Button variant="secondary" size="sm" onClick={lock}>
            Bloquear ahora
          </Button>
        )}
      </div>

      <form onSubmit={onSavePin} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {pinEnabled && (
          <Field label="PIN actual">
            <Input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={oldPin}
              onChange={(e) => setOldPin(e.target.value.replace(/\D/g, ""))}
              placeholder="••••"
            />
          </Field>
        )}
        <Field label={pinEnabled ? "Nuevo PIN (4 a 6 dígitos)" : "Crear PIN (4 a 6 dígitos)"}>
          <Input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
            placeholder="••••"
          />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" size="md" loading={saving}>
            {pinEnabled ? "Cambiar PIN" : "Activar PIN"}
          </Button>
        </div>
      </form>
    </section>
  );
}

function PasswordCard() {
  const { username } = useSettings();
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) return toast.error("La nueva contraseña debe tener al menos 6 caracteres");
    setSaving(true);
    try {
      await changeOwnPasswordAction(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Contraseña de acceso actualizada");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo cambiar la contraseña");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">🔑 Cambiar contraseña de acceso</h2>
      <p className="mt-0.5 text-sm text-slate-500">
        Usuario actual: <span className="font-mono font-semibold text-slate-700">@{username || "—"}</span>
      </p>

      <form onSubmit={onSubmit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Contraseña actual">
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="••••••"
          />
        </Field>
        <Field label="Nueva contraseña (mín. 6 caracteres)">
          <Input
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="••••••"
          />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" size="md" loading={saving}>
            Actualizar contraseña
          </Button>
        </div>
      </form>
    </section>
  );
}

function SessionCard() {
  const router = useRouter();
  const { keepSessionOpen, reload } = useSettings();
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const toggleKeepOpen = async (checked: boolean) => {
    setSaving(true);
    try {
      await updateSettings({ keep_session_open: checked });
      reload();
      toast.success(checked ? "Sesión permanente activada" : "Cierre automático a los 10 min activado");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Sesión de usuario</h2>
          <p className="text-sm text-slate-500">
            {keepSessionOpen
              ? "Sesión abierta activada (no se cierra por inactividad)."
              : "Por seguridad, la sesión se cierra tras 10 minutos de inactividad."}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={async () => {
            await signOut();
            router.replace("/login");
            router.refresh();
          }}
        >
          Cerrar sesión
        </Button>
      </div>

      <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-700">
        <input
          type="checkbox"
          disabled={saving}
          checked={keepSessionOpen}
          onChange={(e) => toggleKeepOpen(e.target.checked)}
          className="size-4 accent-emerald-600"
        />
        Mantener sesión abierta (desactivar cierre automático de 10 min)
      </label>
    </section>
  );
}
