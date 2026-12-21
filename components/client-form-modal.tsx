"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui/button";
import { Field, Input, MoneyInput } from "./ui/field";
import { Modal } from "./ui/modal";
import { useToast } from "./ui/toast";
import { createClient, updateClient } from "@/lib/data";
import { formatUSD, parseAmount } from "@/lib/money";
import { COUNTRY_PREFIXES, DEFAULT_PREFIX, normalizeCedula, normalizePhone } from "@/lib/phone";
import type { Client } from "@/types";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  client?: Client;
}

function splitPhone(phone: string | null | undefined): { prefix: string; local: string } {
  if (!phone) return { prefix: DEFAULT_PREFIX, local: "" };
  const match = [...COUNTRY_PREFIXES]
    .sort((a, b) => b.code.length - a.code.length)
    .find((p) => phone.startsWith(p.code));
  if (!match) return { prefix: DEFAULT_PREFIX, local: phone };
  const local = phone.slice(match.code.length);
  return { prefix: match.code, local: match.code === "+58" ? `0${local}` : local };
}

export function ClientFormModal({ open, onClose, onSaved, client }: Props) {
  const initial = splitPhone(client?.phone);
  const [name, setName] = useState(client?.name ?? "");
  const [prefix, setPrefix] = useState(initial.prefix);
  const [phone, setPhone] = useState(initial.local);
  const [cedula, setCedula] = useState(client?.cedula ?? "");
  const [telegram, setTelegram] = useState(client?.telegram_username ?? "");
  const [debt, setDebt] = useState("");
  const [errors, setErrors] = useState<{ name?: string; phone?: string; cedula?: string; debt?: string }>({});
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const router = useRouter();

  const normalizedPhone = phone.trim() ? normalizePhone(phone, prefix) : null;
  const normalizedCedula = cedula.trim() ? normalizeCedula(cedula) : null;
  const debtValue = debt ? parseAmount(debt) : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!name.trim()) errs.name = "Escribe el nombre del cliente";
    if (phone.trim() && !normalizedPhone) errs.phone = "Teléfono inválido. Ej: 0414-1234567";
    if (cedula.trim() && !normalizedCedula) errs.cedula = "Cédula inválida. Ej: V-12345678";
    if (!normalizedPhone && !normalizedCedula) {
      errs.phone = "Ingresa al menos un Teléfono o una Cédula (ID único)";
    }
    if (debtValue === null || debtValue < 0) errs.debt = "Monto inválido";
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setSaving(true);
    try {
      const cleanTg = telegram.trim().replace(/^@/, "") || null;
      if (client) {
        await updateClient(client.id, {
          name: name.trim(),
          phone: normalizedPhone,
          cedula: normalizedCedula,
          telegram_username: cleanTg,
        });
        toast.success("Cliente actualizado");
        onSaved();
        onClose();
      } else {
        const created = await createClient(name.trim(), normalizedPhone, debtValue ?? 0, normalizedCedula, cleanTg);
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
          label="Cédula / CI (ID único anti-duplicados)"
          error={errors.cedula}
          hint={normalizedCedula ? `Se guardará como ${normalizedCedula}` : "Opcional si pones teléfono. Ej: V-12345678"}
        >
          <Input
            value={cedula}
            onChange={(e) => setCedula(e.target.value.toUpperCase())}
            placeholder="V-12345678"
            autoComplete="off"
          />
        </Field>

        <Field
          label="Teléfono (WhatsApp / Telegram)"
          error={errors.phone}
          hint={normalizedPhone ? `Se guardará como ${normalizedPhone}` : "Opcional si pones cédula. Ej: 0414-1234567"}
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

        <Field label="Usuario de Telegram (opcional)" hint="Útil si el cliente perdió el chip o prefiere Telegram (@usuario)">
          <Input
            value={telegram}
            onChange={(e) => setTelegram(e.target.value.replace(/\s+/g, ""))}
            placeholder="@usuario"
            autoComplete="off"
          />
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
