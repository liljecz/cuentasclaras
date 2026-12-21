"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui/button";
import { Field, Input, MoneyInput } from "./ui/field";
import { Modal } from "./ui/modal";
import { useToast } from "./ui/toast";
import { createClient, updateClient } from "@/lib/data";
import { formatUSD, parseAmount } from "@/lib/money";
import { COUNTRY_PREFIXES, DEFAULT_PREFIX, normalizePhone } from "@/lib/phone";
import type { Client } from "@/types";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Si se pasa, el modal edita este cliente (sin deuda inicial). */
  client?: Client;
}

function splitPhone(phone: string): { prefix: string; local: string } {
  const match = [...COUNTRY_PREFIXES]
    .sort((a, b) => b.code.length - a.code.length)
    .find((p) => phone.startsWith(p.code));
  if (!match) return { prefix: DEFAULT_PREFIX, local: phone };
  const local = phone.slice(match.code.length);
  return { prefix: match.code, local: match.code === "+58" ? `0${local}` : local };
}

export function ClientFormModal({ open, onClose, onSaved, client }: Props) {
  const initial = client ? splitPhone(client.phone) : { prefix: DEFAULT_PREFIX, local: "" };
  const [name, setName] = useState(client?.name ?? "");
  const [prefix, setPrefix] = useState(initial.prefix);
  const [phone, setPhone] = useState(initial.local);
  const [debt, setDebt] = useState("");
  const [errors, setErrors] = useState<{ name?: string; phone?: string; debt?: string }>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const normalized = phone ? normalizePhone(phone, prefix) : null;
  const debtValue = debt ? parseAmount(debt) : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!name.trim()) errs.name = "Escribe el nombre del cliente";
    if (!normalized) errs.phone = "Teléfono inválido. Ej: 0414-1234567";
    if (debtValue === null || debtValue < 0) errs.debt = "Monto inválido";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      if (client) {
        await updateClient(client.id, { name: name.trim(), phone: normalized! });
        toast.success("Cliente actualizado");
        onSaved();
        onClose();
      } else {
        const created = await createClient(name.trim(), normalized!, debtValue ?? 0);
        toast.success(`Cliente ${created.name} creado`);
        onSaved();
        onClose();
        router.push(`/clientes/${created.id}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={client ? "Editar cliente" : "Nuevo cliente"}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre" error={errors.name}>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: María Pérez" autoComplete="off" />
        </Field>

        <Field
          label="Teléfono (WhatsApp)"
          error={errors.phone}
          hint={normalized ? `Se guardará como ${normalized}` : "Solo números. Ej: 0414-1234567"}
        >
          <div className="grid grid-cols-[6.75rem_1fr] gap-2">
            <select
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-2 text-base text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15"
              aria-label="Código de país"
            >
              {COUNTRY_PREFIXES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
            <Input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^\d+\s\-().]/g, ""))}
              placeholder="0414-1234567"
              autoComplete="off"
              className="min-w-0"
            />
          </div>
        </Field>

        {!client && (
          <Field
            label="Deuda pendiente inicial (opcional)"
            error={errors.debt}
            hint={
              debtValue && debtValue > 0
                ? `Se creará la nota "Deuda inicial migrada" por ${formatUSD(debtValue)}`
                : "Lo que ya debía antes (cuaderno o chats viejos)"
            }
          >
            <MoneyInput value={debt} onChange={(e) => setDebt(e.target.value)} />
          </Field>
        )}

        <Button type="submit" size="lg" className="w-full" loading={saving}>
          {client ? "Guardar cambios" : "Crear cliente"}
        </Button>
      </form>
    </Modal>
  );
}
