"use client";

import { useState } from "react";
import { Button } from "./ui/button";
import { Field, MoneyInput, Textarea, inputClass } from "./ui/field";
import { Modal } from "./ui/modal";
import { useToast } from "./ui/toast";
import { useSettings } from "./settings-provider";
import { addAccount, addPayment } from "@/lib/data";
import { formatBs, formatDate, formatDual, formatUSD, parseAmount } from "@/lib/money";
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

const QUICK_NOTES = ["Efectivo $", "Pago Móvil", "Transferencia", "Zelle", "Efectivo Bs.", "Binance", "Café"];

/** Registrar abono (pago parcial o total, en divisa $, en Bs. o en Café kg/gr). */
export function PaymentFormModal({ open, onClose, client, onSaved, pendingAccounts }: BaseProps & { pendingAccounts: Account[] }) {
  const { rate: defaultRate, coffeeEnabled, coffeePricePerKg } = useSettings();
  const [currency, setCurrency] = useState<"USD" | "BS" | "COFFEE">("USD");
  const [amount, setAmount] = useState("");
  const [customRate, setCustomRate] = useState(() => (defaultRate ? String(defaultRate).replace(".", ",") : ""));
  const [coffeeUnit, setCoffeeUnit] = useState<"gr" | "kg">("gr");
  const [customCoffeePrice, setCustomCoffeePrice] = useState(() =>
    coffeePricePerKg ? String(coffeePricePerKg).replace(".", ",") : "",
  );
  const [excessMode, setExcessMode] = useState<"credit" | "exact">("credit");
  const [note, setNote] = useState("");
  const [target, setTarget] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  const rawValue = parseAmount(amount);
  const activeRate = parseAmount(customRate) ?? defaultRate;
  const activeCoffeePrice = parseAmount(customCoffeePrice) ?? coffeePricePerKg;
  const coffeeKg =
    currency === "COFFEE" && rawValue && rawValue > 0
      ? coffeeUnit === "gr"
        ? Math.round((rawValue / 1000) * 10000) / 10000
        : Math.round(rawValue * 10000) / 10000
      : null;

  const usdValue =
    currency === "USD"
      ? rawValue
      : currency === "BS"
        ? rawValue && activeRate && activeRate > 0
          ? Math.round((rawValue / activeRate) * 100) / 100
          : null
        : coffeeKg && activeCoffeePrice && activeCoffeePrice > 0
          ? Math.round(coffeeKg * activeCoffeePrice * 100) / 100
          : null;

  const hasExcess = client.total_debt > 0 && usdValue !== null && usdValue > client.total_debt;
  const finalUsd = hasExcess && excessMode === "exact" ? client.total_debt : usdValue;
  const next = client.total_debt - (finalUsd ?? 0);

  const switchCurrency = (nextCurrency: "USD" | "BS" | "COFFEE") => {
    if (nextCurrency === currency) return;
    setCurrency(nextCurrency);
    setAmount("");
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawValue || rawValue <= 0) {
      return setError(currency === "COFFEE" ? "Escribe el peso del café" : "Escribe el monto del abono");
    }
    if (currency === "BS" && (!activeRate || activeRate <= 0)) {
      return setError("Ingresa una tasa válida para convertir los Bolívares");
    }
    if (currency === "COFFEE" && (!activeCoffeePrice || activeCoffeePrice <= 0)) {
      return setError("Ingresa el precio por kg de café ($)");
    }
    if (!finalUsd || finalUsd <= 0) return setError("El monto equivalente en divisa debe ser mayor a $0,00");

    setSaving(true);
    setError(null);
    const bsDetail =
      currency === "BS" && activeRate ? `${formatBs(rawValue)} (tasa ${String(activeRate).replace(".", ",")})` : null;
    const coffeeDetail =
      currency === "COFFEE" && coffeeKg && activeCoffeePrice
        ? `☕ ${coffeeKg.toFixed(3).replace(".", ",")} kg café (${formatUSD(activeCoffeePrice)}/kg)`
        : null;
    const creditTag = next < 0 ? "Saldo a favor" : null;
    const fullNote = [note.trim(), bsDetail, coffeeDetail, creditTag].filter(Boolean).join(" · ") || null;

    try {
      await addPayment(
        client.id,
        finalUsd,
        fullNote,
        target || null,
        currency === "COFFEE" && coffeeKg && activeCoffeePrice
          ? { kg: coffeeKg, pricePerKg: activeCoffeePrice }
          : null,
      );
      toast.success(next < 0 ? "Saldo a favor registrado" : "Abono registrado");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
      setSaving(false);
    }
  };

  const fullBsAmount =
    defaultRate || activeRate ? Math.round(client.total_debt * (activeRate ?? defaultRate ?? 0) * 100) / 100 : null;
  const fullCoffeeKg =
    activeCoffeePrice && activeCoffeePrice > 0
      ? Math.round((client.total_debt / activeCoffeePrice) * 10000) / 10000
      : null;

  return (
    <Modal open={open} onClose={onClose} title="Registrar abono">
      <form onSubmit={submit} className="space-y-4">
        {/* Selector de moneda / método */}
        <div
          className={`grid rounded-2xl bg-slate-100 p-1 ${coffeeEnabled ? "grid-cols-3" : "grid-cols-2"}`}
          role="tablist"
          aria-label="Forma de pago"
        >
          <button
            type="button"
            role="tab"
            aria-selected={currency === "USD"}
            onClick={() => switchCurrency("USD")}
            className={`h-10 rounded-xl text-xs font-bold transition-colors sm:text-sm ${currency === "USD" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600"}`}
          >
            💵 Divisa ($)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={currency === "BS"}
            onClick={() => switchCurrency("BS")}
            className={`h-10 rounded-xl text-xs font-bold transition-colors sm:text-sm ${currency === "BS" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600"}`}
          >
            🇻🇪 Bolívares
          </button>
          {coffeeEnabled && (
            <button
              type="button"
              role="tab"
              aria-selected={currency === "COFFEE"}
              onClick={() => switchCurrency("COFFEE")}
              className={`h-10 rounded-xl text-xs font-bold transition-colors sm:text-sm ${currency === "COFFEE" ? "bg-white text-amber-800 shadow-sm" : "text-slate-600"}`}
            >
              ☕ Café
            </button>
          )}
        </div>

        {currency === "USD" ? (
          <Field label="Monto abonado ($)">
            <MoneyInput autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        ) : currency === "BS" ? (
          <div className="space-y-3">
            <Field label="Monto abonado (Bs.)">
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-base font-semibold text-slate-400">
                  Bs.
                </span>
                <input
                  autoFocus
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={`${inputClass} h-14 pl-12 text-2xl font-bold tabular-nums`}
                />
              </div>
            </Field>
            <Field
              label="Tasa de cambio (Bs. por $1)"
              hint={defaultRate ? `Tasa guardada: ${defaultRate} (puedes cambiarla para este pago)` : "Ingresa la tasa del día"}
            >
              <input
                inputMode="decimal"
                autoComplete="off"
                placeholder="Ej: 68,50"
                value={customRate}
                onChange={(e) => setCustomRate(e.target.value)}
                className={`${inputClass} h-11 font-semibold tabular-nums`}
              />
            </Field>
          </div>
        ) : (
          <div className="space-y-3">
            <Field
              label={`Peso de café entregado (${coffeeUnit})`}
              hint={coffeeKg ? `Equivale a ${coffeeKg.toFixed(3).replace(".", ",")} kg` : "Ej: 800 gr o 1,5 kg"}
            >
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <input
                  autoFocus
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={coffeeUnit === "gr" ? "Ej: 800" : "Ej: 1,5"}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={`${inputClass} h-14 text-2xl font-bold tabular-nums`}
                />
                <div className="grid grid-cols-2 rounded-xl border border-slate-300 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setCoffeeUnit("gr")}
                    className={`rounded-lg px-3 text-sm font-bold ${coffeeUnit === "gr" ? "bg-white text-amber-800 shadow-sm" : "text-slate-600"}`}
                  >
                    gr
                  </button>
                  <button
                    type="button"
                    onClick={() => setCoffeeUnit("kg")}
                    className={`rounded-lg px-3 text-sm font-bold ${coffeeUnit === "kg" ? "bg-white text-amber-800 shadow-sm" : "text-slate-600"}`}
                  >
                    kg
                  </button>
                </div>
              </div>
            </Field>
            <Field
              label="Precio de 1 kg de café ($)"
              hint={
                coffeePricePerKg
                  ? `Tasa guardada: ${formatUSD(coffeePricePerKg)}/kg (editable)`
                  : "Configura el precio por kg"
              }
            >
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-base font-semibold text-slate-400">
                  $
                </span>
                <input
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ej: 6,00"
                  value={customCoffeePrice}
                  onChange={(e) => setCustomCoffeePrice(e.target.value)}
                  className={`${inputClass} h-11 pl-9 font-semibold tabular-nums`}
                />
              </div>
            </Field>
          </div>
        )}

        {client.total_debt > 0 &&
          ((currency === "USD") ||
            (currency === "BS" && fullBsAmount !== null) ||
            (currency === "COFFEE" && fullCoffeeKg !== null)) && (
            <button
              type="button"
              className="-mt-2 text-sm font-semibold text-emerald-700 underline"
              onClick={() => {
                if (currency === "USD") setAmount(String(client.total_debt).replace(".", ","));
                else if (currency === "BS") setAmount(String(fullBsAmount).replace(".", ","));
                else if (fullCoffeeKg !== null) {
                  setAmount(
                    coffeeUnit === "gr"
                      ? String(Math.round(fullCoffeeKg * 1000))
                      : String(fullCoffeeKg).replace(".", ","),
                  );
                }
              }}
            >
              Paga todo:{" "}
              {currency === "USD"
                ? formatUSD(client.total_debt)
                : currency === "BS"
                  ? formatBs(fullBsAmount ?? 0)
                  : `${(fullCoffeeKg ?? 0).toFixed(3).replace(".", ",")} kg`}
            </button>
          )}

        <Field label="Nota (opcional)">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={`${inputClass} h-12`}
            placeholder={currency === "BS" ? "Ej: Pago Móvil ref 1234" : "Ej: Efectivo / Zelle"}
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
          <Row label={client.total_debt < 0 ? "Saldo a favor actual" : "Saldo actual"} value={formatUSD(Math.abs(client.total_debt))} />
          {currency === "BS" && rawValue ? (
            <Row label="Monto en Bs." value={formatBs(rawValue)} />
          ) : null}
          <Row label="Abono en divisa" value={`− ${formatUSD(finalUsd ?? 0)}`} />
          <div className="my-2 border-t border-slate-300" />
          <Row
            label={next < 0 ? "Saldo a favor del cliente" : "Nuevo saldo pendiente"}
            value={next < 0 ? formatUSD(-next) : formatDual(next, activeRate)}
            strong
          />
        </div>

        {client.total_debt <= 0 && (usdValue ?? 0) > 0 && (
          <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">
            💎 El cliente no tiene deuda; este monto quedará como <strong>saldo a favor</strong> para sus próximas cuentas.
          </p>
        )}

        {hasExcess && usdValue !== null && (
          <div className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50/70 p-3 text-sm">
            <p className="font-semibold text-sky-900">
              El pago supera la deuda por {formatUSD(usdValue - client.total_debt)}. ¿Qué deseas hacer?
            </p>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-white p-2.5 border border-sky-200">
              <input
                type="radio"
                name="excessMode"
                checked={excessMode === "credit"}
                onChange={() => setExcessMode("credit")}
                className="size-4 accent-emerald-600"
              />
              <span>
                <strong>Dejar saldo a favor</strong> ({formatUSD(usdValue - client.total_debt)} para próximas cuentas)
              </span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-white p-2.5 border border-slate-200">
              <input
                type="radio"
                name="excessMode"
                checked={excessMode === "exact"}
                onChange={() => setExcessMode("exact")}
                className="size-4 accent-emerald-600"
              />
              <span>
                <strong>Solo cancelar deuda exacta</strong> ({formatUSD(client.total_debt)}, sin saldo a favor)
              </span>
            </label>
          </div>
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
