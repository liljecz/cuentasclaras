"use client";

import Link from "next/link";
import { useState } from "react";
import { StreetPlusCoffeeModal, TotalWithCoffeeModal } from "@/components/coffee-stats-modals";
import { useSettings } from "@/components/settings-provider";
import { Button } from "@/components/ui/button";
import { Field, Input, MoneyInput } from "@/components/ui/field";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { ErrorBox, FullScreenLoader } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { addCoffeeSaleAction, deleteCoffeeSaleAction, fetchClients, fetchCoffeeStatsAction } from "@/lib/data";
import { formatDateTime, formatDual, formatUSD, parseAmount } from "@/lib/money";
import { useLoader } from "@/lib/use-loader";
import type { CoffeeSale } from "@/types";

export default function CafePage() {
  const { coffeeEnabled, coffeePricePerKg, rate } = useSettings();
  const { data: stats, error, loading, reload } = useLoader(fetchCoffeeStatsAction, "coffee-stats");
  const { data: clients } = useLoader(fetchClients, "coffee-clients");
  const toast = useToast();

  const [showSaleModal, setShowSaleModal] = useState(false);
  const [kgInput, setKgInput] = useState("");
  const [priceInput, setPriceInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteSale, setDeleteSale] = useState<CoffeeSale | null>(null);
  const [coffeeModal, setCoffeeModal] = useState<"street" | "total" | null>(null);

  if (!coffeeEnabled) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p className="text-lg font-bold text-slate-900">☕ Módulo de Café desactivado</p>
        <p className="mt-1 text-sm text-slate-500">
          Actívalo en Configuración cuando necesites recibir café como forma de pago y llevar su contabilidad.
        </p>
        <Link
          href="/configuracion"
          className="mt-4 inline-flex h-11 items-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Ir a Configuración
        </Link>
      </div>
    );
  }

  if (loading && !stats) return <FullScreenLoader label="Cargando inventario de café…" />;
  if (error && !stats) return <ErrorBox message={error} onRetry={reload} />;
  if (!stats) return null;

  const totalReceivable = (clients ?? []).filter((c) => c.total_debt > 0).reduce((s, c) => s + c.total_debt, 0);
  const avgReceivedPrice = stats.total_received_kg > 0 ? stats.total_received_usd / stats.total_received_kg : 0;
  const avgSoldPrice = stats.total_sold_kg > 0 ? stats.total_sold_usd / stats.total_sold_kg : 0;
  const netOnSold = stats.total_sold_usd - stats.total_sold_kg * avgReceivedPrice;
  const stockValueAtCurrent = coffeePricePerKg ? Math.round(stats.stock_kg * coffeePricePerKg * 100) / 100 : 0;

  const kgVal = parseAmount(kgInput);
  const priceVal = parseAmount(priceInput);
  const saleTotalUsd = kgVal && priceVal ? Math.round(kgVal * priceVal * 100) / 100 : 0;

  const handleSaveSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kgVal || kgVal <= 0) return toast.error("Escribe los kg vendidos");
    if (!priceVal || priceVal <= 0) return toast.error("Escribe el precio por kg obtenido ($)");
    if (kgVal > stats.stock_kg + 0.001) {
      return toast.error(`Solo tienes ${stats.stock_kg.toFixed(3).replace(".", ",")} kg en posesión`);
    }
    setSaving(true);
    try {
      await addCoffeeSaleAction({
        kgSold: kgVal,
        pricePerKgSold: priceVal,
        totalReceivedUsd: saleTotalUsd,
        note: noteInput,
      });
      toast.success("Venta de café registrada");
      setShowSaleModal(false);
      setKgInput("");
      setPriceInput("");
      setNoteInput("");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo registrar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">☕ Contabilidad de Café</h1>
          <p className="text-sm text-slate-500">
            Control exacto de kg recibidos en abonos, ventas por saco/total y rentabilidad.
          </p>
        </div>
        <Button
          size="md"
          variant="amber"
          disabled={stats.stock_kg <= 0}
          onClick={() => {
            setKgInput(String(stats.stock_kg).replace(".", ","));
            setPriceInput(coffeePricePerKg ? String(coffeePricePerKg).replace(".", ",") : "");
            setNoteInput("");
            setShowSaleModal(true);
          }}
        >
          💰 Registrar venta de café
        </Button>
      </div>

      {/* Tarjetas resumen */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-3xl bg-gradient-to-br from-amber-600 to-amber-800 p-5 text-white shadow-md">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-100">Café en posesión actual</p>
          <p className="mt-1 text-4xl font-black tabular-nums">{stats.stock_kg.toFixed(3).replace(".", ",")} kg</p>
          <p className="mt-1 text-sm text-amber-100">
            {coffeePricePerKg
              ? `Valor a ${formatUSD(coffeePricePerKg)}/kg: ${formatDual(stockValueAtCurrent, rate)}`
              : "Configura el precio por kg en Config."}
          </p>
        </div>

        <div
          className={`rounded-3xl border p-5 shadow-sm ${netOnSold >= 0 ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Factibilidad (Recibido vs. Vendido)
          </p>
          {stats.total_sold_kg > 0 ? (
            <>
              <p className={`mt-1 text-3xl font-black tabular-nums ${netOnSold >= 0 ? "text-emerald-800" : "text-red-700"}`}>
                {netOnSold >= 0 ? `+ ${formatUSD(netOnSold)}` : `− ${formatUSD(-netOnSold)}`}
              </p>
              <p className="mt-1 text-xs text-slate-700">
                Recibido prom. <strong>{formatUSD(avgReceivedPrice)}/kg</strong> · Vendido prom.{" "}
                <strong>{formatUSD(avgSoldPrice)}/kg</strong>
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-600">
              Recibido a prom. <strong>{formatUSD(avgReceivedPrice)}/kg</strong>. Registra una venta para calcular ganancia o
              pérdida.
            </p>
          )}
        </div>
      </div>

      {/* Botones para abrir los 2 modales */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button variant="secondary" size="md" onClick={() => setCoffeeModal("street")}>
          📊 Ver Calle + Café en posesión
        </Button>
        <Button variant="secondary" size="md" onClick={() => setCoffeeModal("total")}>
          💰 Ver Dinero total + Rentabilidad
        </Button>
      </div>

      {/* Estadísticas comparativas */}
      <section className="grid grid-cols-2 gap-3 rounded-3xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">Total recibido</p>
          <p className="font-bold tabular-nums text-slate-900">{stats.total_received_kg.toFixed(2).replace(".", ",")} kg</p>
          <p className="text-xs text-slate-500">{formatUSD(stats.total_received_usd)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Total vendido</p>
          <p className="font-bold tabular-nums text-emerald-700">{stats.total_sold_kg.toFixed(2).replace(".", ",")} kg</p>
          <p className="text-xs text-emerald-700">{formatUSD(stats.total_sold_usd)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Precio prom. recibido</p>
          <p className="font-bold tabular-nums text-slate-900">{formatUSD(avgReceivedPrice)}/kg</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Precio prom. venta</p>
          <p className="font-bold tabular-nums text-slate-900">{formatUSD(avgSoldPrice)}/kg</p>
        </div>
      </section>

      {/* Ventas registradas */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">🏷️ Ventas de café ({stats.sales.length})</h2>
        {stats.sales.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Aún no has registrado ventas de café.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {stats.sales.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3 text-sm">
                <div>
                  <p className="font-bold text-slate-900">
                    {s.kg_sold.toFixed(3).replace(".", ",")} kg × {formatUSD(s.price_per_kg_sold)}/kg ={" "}
                    <span className="text-emerald-700">{formatUSD(s.total_received_usd)}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(s.created_at)}
                    {s.note ? ` · ${s.note}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteSale(s)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label="Eliminar venta"
                >
                  🗑️
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Entradas por abonos */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">📥 Café recibido en abonos ({stats.entries.length})</h2>
        {stats.entries.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Aún no hay abonos pagados con café.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {stats.entries.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3 text-sm">
                <div className="min-w-0">
                  <Link href={`/clientes/${e.client_id}`} className="font-bold text-slate-900 hover:underline">
                    {e.client_name}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(e.created_at)} · Tasa puesta: {formatUSD(e.coffee_price_per_kg)}/kg
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold tabular-nums text-amber-800">{e.coffee_kg.toFixed(3).replace(".", ",")} kg</p>
                  <p className="text-xs text-slate-600">{formatUSD(e.amount)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Modal registrar venta */}
      <Modal open={showSaleModal} onClose={() => setShowSaleModal(false)} title="Registrar venta de café">
        <form onSubmit={handleSaveSale} className="space-y-4">
          <Field label={`Kilogramos vendidos (máx. ${stats.stock_kg.toFixed(3).replace(".", ",")} kg)`}>
            <Input
              autoFocus
              inputMode="decimal"
              value={kgInput}
              onChange={(e) => setKgInput(e.target.value)}
              placeholder="Ej: 50"
              className="font-bold tabular-nums"
            />
          </Field>
          <Field label="Precio de venta obtenido por kg ($)">
            <MoneyInput value={priceInput} onChange={(e) => setPriceInput(e.target.value)} />
          </Field>
          <Field label="Nota (opcional)">
            <Input
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Ej: Venta 1 saco 50 kg"
            />
          </Field>
          <div className="rounded-2xl bg-slate-100 p-4 text-sm">
            <div className="flex justify-between font-bold text-slate-900">
              <span>Total obtenido</span>
              <span className="tabular-nums">{formatDual(saleTotalUsd, rate)}</span>
            </div>
          </div>
          <Button type="submit" size="lg" className="w-full" loading={saving}>
            Guardar venta
          </Button>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteSale)}
        danger
        title="Eliminar venta de café"
        message={
          deleteSale && (
            <p>
              ¿Eliminar la venta de <strong>{deleteSale.kg_sold.toFixed(2)} kg</strong> ({formatUSD(deleteSale.total_received_usd)}
              )? Esos kg volverán a tu inventario.
            </p>
          )
        }
        confirmLabel="Eliminar"
        onClose={() => setDeleteSale(null)}
        onConfirm={async () => {
          if (!deleteSale) return;
          await deleteCoffeeSaleAction(deleteSale.id);
          setDeleteSale(null);
          toast.success("Venta eliminada");
          reload();
        }}
      />

      <StreetPlusCoffeeModal
        open={coffeeModal === "street"}
        onClose={() => setCoffeeModal(null)}
        totalReceivable={totalReceivable}
        stats={stats}
      />
      <TotalWithCoffeeModal
        open={coffeeModal === "total"}
        onClose={() => setCoffeeModal(null)}
        totalReceivable={totalReceivable}
        stats={stats}
      />
    </div>
  );
}
