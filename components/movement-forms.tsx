"use client";

import { useState } from "react";
import { Button } from "./ui/button";
import { Field, MoneyInput, Textarea, inputClass } from "./ui/field";
import { Modal } from "./ui/modal";
import { useToast } from "./ui/toast";
import { useSettings } from "./settings-provider";
import { addAccount, addPayment } from "@/lib/data";
import { formatDate, formatDual, formatUSD, parseAmount } from "@/lib/money";
import type { Account, Client } from "@/types";

interface BaseProps {
  open: boolean;
  onClose: () => void;
  client: Client;
  onSaved: () => void;
}

/** Nueva cuenta / actualizar deuda: detalle libre + total. */
export function AccountFormModal({ open, onClose, client, onSaved }: BaseProps) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const { rate } = useSettings();

  const value = parseAmount(amount);
  const previous = client.total_debt;
  const next = previous + (value ?? 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return setError("Describe los servicios o productos");
    if (!value || value <= 0) return setError("Escribe el total de la nota");
    setSaving(true);
    setError(null);
    try {
      await addAccount(client.id, description, value);
      toast.success("Cuenta agregada");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Nueva cuenta">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Detalle de servicios / ventas" hint="Escribe libremente. Ej: Estampado 3 franelas + restauración de foto">
          <Textarea
            autoFocus
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={"• 3 franelas sublimadas\n• 50 copias a color"}
          />
        </Field>
        <Field label="Total de la nota">
          <MoneyInput value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>

        <div className="rounded-2xl bg-slate-100 p-4 text-sm">
          <Row label="Saldo anterior" value={formatUSD(previous)} />
          <Row label="Esta nota" value={`+ ${formatUSD(value ?? 0)}`} />
          <div className="my-2 border-t border-slate-300" />
          <Row label="Nuevo total acumulado" value={formatDual(next, rate)} strong />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={saving}>
          Guardar cuenta
        </Button>
      </form>
    </Modal>
  );
}

const QUICK_NOTES = ["Efectivo $", "Pago Móvil", "Transferencia", "Zelle", "Efectivo Bs.", "Binance"];

/** Registrar abono (pago parcial o total). */
export function PaymentFormModal({ open, onClose, client, onSaved, pendingAccounts }: BaseProps & { pendingAccounts: Account[] }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [target, setTarget] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const { rate } = useSettings();

  const value = parseAmount(amount);
  const next = client.total_debt - (value ?? 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value || value <= 0) return setError("Escribe el monto del abono");
    setSaving(true);
    setError(null);
    try {
      await addPayment(client.id, value, note, target || null);
      toast.success("Abono registrado");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Registrar abono">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Monto abonado">
          <MoneyInput autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        {client.total_debt > 0 && (
          <button
            type="button"
            className="-mt-2 text-sm font-semibold text-emerald-700 underline"
            onClick={() => setAmount(String(client.total_debt).replace(".", ","))}
          >
            Paga todo: {formatUSD(client.total_debt)}
          </button>
        )}

        <Field label="Nota (opcional)">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${inputClass} h-12`}
            placeholder="Ej: Pago Móvil ref 1234"
          />
        </Field>
        <div className="-mt-2 flex flex-wrap gap-2">
          {QUICK_NOTES.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setNote(q)}
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            >
              {q}
            </button>
          ))}
        </div>

        {pendingAccounts.length > 1 && (
          <Field label="Aplicar a" hint="Por defecto se descuenta de las notas más antiguas primero">
            <select value={target} onChange={(e) => setTarget(e.target.value)} className={`${inputClass} h-12`}>
              <option value="">Automático (notas más antiguas)</option>
              {pendingAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {formatDate(a.created_at)} · {a.description.split("\n")[0].slice(0, 40)} · resta {formatUSD(a.balance)}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="rounded-2xl bg-slate-100 p-4 text-sm">
          <Row label="Saldo actual" value={formatUSD(client.total_debt)} />
          <Row label="Abono" value={`− ${formatUSD(value ?? 0)}`} />
          <div className="my-2 border-t border-slate-300" />
          <Row
            label={next < 0 ? "Saldo a favor" : "Nuevo saldo pendiente"}
            value={next < 0 ? formatUSD(-next) : formatDual(next, rate)}
            strong
          />
        </div>
        {next < 0 && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
            ⚠️ El abono supera la deuda. Quedará un saldo a favor del cliente de {formatUSD(-next)}.
          </p>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={saving}>
          Registrar abono
        </Button>
      </form>
    </Modal>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-0.5 ${strong ? "text-base font-bold text-slate-900" : "text-slate-600"}`}>
      <span>{label}</span>
      <span className="text-right tabular-nums">{value}</span>
    </div>
  );
}
