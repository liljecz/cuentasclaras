"use client";

import Link from "next/link";
import { Modal } from "./ui/modal";
import { useSettings } from "./settings-provider";
import { formatDual, formatUSD } from "@/lib/money";
import type { CoffeeStats } from "@/types";

interface Props {
  open: boolean;
  onClose: () => void;
  totalReceivable: number;
  stats: CoffeeStats | undefined;
}

/** Modal 1: Dinero en la calle + kg de café en posesión. */
export function StreetPlusCoffeeModal({ open, onClose, totalReceivable, stats }: Props) {
  const { rate, coffeePricePerKg } = useSettings();
  const stockKg = stats?.stock_kg ?? 0;
  const stockValueUsd = coffeePricePerKg ? Math.round(stockKg * coffeePricePerKg * 100) / 100 : 0;
  const combinedUsd = totalReceivable + stockValueUsd;

  return (
    <Modal open={open} onClose={onClose} title="📊 Dinero en la calle + Café en posesión">
      <div className="space-y-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Dinero por cobrar en la calle</p>
          <p className="mt-1 text-2xl font-black tabular-nums text-emerald-900">{formatDual(totalReceivable, rate)}</p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Café en posesión actual</p>
          <p className="mt-1 text-2xl font-black tabular-nums text-amber-900">
            {stockKg.toFixed(3).replace(".", ",")} kg
          </p>
          <p className="mt-0.5 text-sm text-amber-800">
            {coffeePricePerKg
              ? `Valor estimado a ${formatUSD(coffeePricePerKg)}/kg: ${formatDual(stockValueUsd, rate)}`
              : "Configura el precio por kg de café para estimar su valor"}
          </p>
        </div>

        <div className="rounded-2xl bg-slate-900 p-4 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-300">
            Total estimado (Calle + Café en almacén)
          </p>
          <p className="mt-1 text-3xl font-black tabular-nums">{formatDual(combinedUsd, rate)}</p>
        </div>

        <Link
          href="/cafe"
          onClick={onClose}
          className="block rounded-xl border border-slate-300 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Ir a Contabilidad de Café →
        </Link>
      </div>
    </Modal>
  );
}

/** Modal 2: Dinero total con café exonerado / vendido y factibilidad. */
export function TotalWithCoffeeModal({ open, onClose, totalReceivable, stats }: Props) {
  const { rate } = useSettings();
  const receivedKg = stats?.total_received_kg ?? 0;
  const receivedUsd = stats?.total_received_usd ?? 0;
  const soldKg = stats?.total_sold_kg ?? 0;
  const soldUsd = stats?.total_sold_usd ?? 0;
  const avgReceivedPrice = receivedKg > 0 ? receivedUsd / receivedKg : 0;
  const avgSoldPrice = soldKg > 0 ? soldUsd / soldKg : 0;
  const costOfSoldAtReceivedAvg = soldKg * avgReceivedPrice;
  const netDiffOnSold = soldUsd - costOfSoldAtReceivedAvg;
  const totalWithCoffeeSold = totalReceivable + soldUsd;

  return (
    <Modal open={open} onClose={onClose} title="💰 Dinero total + Rentabilidad Café">
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold text-slate-500">Deuda recibida en café</p>
            <p className="mt-1 text-xl font-black tabular-nums text-slate-900">{formatUSD(receivedUsd)}</p>
            <p className="text-xs text-slate-500">
              {receivedKg.toFixed(2).replace(".", ",")} kg · prom. {formatUSD(avgReceivedPrice)}/kg
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
            <p className="text-xs font-semibold text-emerald-700">Obtenido por ventas café</p>
            <p className="mt-1 text-xl font-black tabular-nums text-emerald-900">{formatUSD(soldUsd)}</p>
            <p className="text-xs text-emerald-700">
              {soldKg.toFixed(2).replace(".", ",")} kg · prom. {formatUSD(avgSoldPrice)}/kg
            </p>
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 ${netDiffOnSold >= 0 ? "border-emerald-200 bg-emerald-50/70 text-emerald-900" : "border-red-200 bg-red-50 text-red-900"}`}
        >
          <p className="text-xs font-semibold uppercase tracking-wide">
            Balance de venta sobre lo vendido ({soldKg.toFixed(2).replace(".", ",")} kg)
          </p>
          {soldKg > 0 ? (
            <>
              <p className="mt-1 text-2xl font-black tabular-nums">
                {netDiffOnSold >= 0 ? `+ ${formatUSD(netDiffOnSold)} (Ganancia)` : `− ${formatUSD(-netDiffOnSold)} (Pérdida)`}
              </p>
              <p className="mt-0.5 text-xs">
                Recibido a prom. {formatUSD(avgReceivedPrice)}/kg vs. vendido a prom. {formatUSD(avgSoldPrice)}/kg
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm">Aún no has registrado ventas de café para comparar el margen.</p>
          )}
        </div>

        <div className="rounded-2xl bg-slate-900 p-4 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-300">
            Dinero en la calle + Ventas de café cobradas
          </p>
          <p className="mt-1 text-3xl font-black tabular-nums">{formatDual(totalWithCoffeeSold, rate)}</p>
        </div>

        <Link
          href="/cafe"
          onClick={onClose}
          className="block rounded-xl border border-slate-300 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Registrar venta o ver historial de café →
        </Link>
      </div>
    </Modal>
  );
}
