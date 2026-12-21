"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ClientFormModal } from "@/components/client-form-modal";
import { StreetPlusCoffeeModal, TotalWithCoffeeModal } from "@/components/coffee-stats-modals";
import { useSettings } from "@/components/settings-provider";
import { ConfirmDialog } from "@/components/ui/modal";
import { ErrorBox, FullScreenLoader } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { deleteClient, fetchClients, fetchCoffeeStatsAction, syncBcvRateAction } from "@/lib/data";
import { formatBs, formatUSD, toBs } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { useLoader } from "@/lib/use-loader";
import type { Client } from "@/types";

type Tab = "debt" | "clear" | "all";

const normalizeText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export default function DashboardPage() {
  const { data: clients, error, loading, reload } = useLoader(fetchClients, "clients");
  const { rate, coffeeEnabled, coffeePricePerKg, reload: reloadSettings } = useSettings();
  const { data: coffeeStats } = useLoader(
    () => (coffeeEnabled ? fetchCoffeeStatsAction() : Promise.resolve(undefined)),
    `coffee-dash-${coffeeEnabled}`,
  );
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("debt");
  const [showNew, setShowNew] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [syncingBcv, setSyncingBcv] = useState(false);
  const [coffeeModal, setCoffeeModal] = useState<"street" | "total" | null>(null);

  const { totalReceivable, debtors, clear, creditCount } = useMemo(() => {
    const list = clients ?? [];
    const debtors = list.filter((c) => c.total_debt > 0);
    const clear = list.filter((c) => c.total_debt <= 0);
    return {
      totalReceivable: debtors.reduce((s, c) => s + c.total_debt, 0),
      debtors,
      clear,
      creditCount: clear.filter((c) => c.total_debt < 0).length,
    };
  }, [clients]);

  const filtered = useMemo(() => {
    const allList = clients ?? [];
    const base =
      tab === "debt"
        ? [...debtors].sort((a, b) => b.total_debt - a.total_debt)
        : tab === "clear"
          ? clear
          : allList;
    const q = normalizeText(query.trim());
    if (!q) return base;
    const digits = q.replace(/\D/g, "");
    return base.filter(
      (c) =>
        normalizeText(c.name).includes(q) ||
        (c.cedula && normalizeText(c.cedula).includes(q)) ||
        (digits.length >= 3 && (c.phone ?? "").replace(/\D/g, "").includes(digits.replace(/^0/, ""))),
    );
  }, [tab, debtors, clear, clients, query]);

  const bs = toBs(totalReceivable, rate);

  return (
    <div className="space-y-4">
      {/* Total por cobrar */}
      <section className="sticky top-14 z-20 -mx-4 bg-slate-50 px-4 pb-2 pt-1">
        <div className="rounded-3xl bg-gradient-to-br from-emerald-600 to-emerald-800 p-5 text-white shadow-lg">
          <p className="text-sm font-medium text-emerald-100">Total por cobrar en la calle</p>
          <p className="mt-1 text-4xl font-black tabular-nums tracking-tight">{formatUSD(totalReceivable)}</p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-emerald-100">
            <span className="flex flex-wrap items-center gap-2">
              <span>{bs !== null ? `≈ ${formatBs(bs)} (tasa BCV ${rate})` : "Sin tasa BCV"}</span>
              <button
                type="button"
                disabled={syncingBcv}
                onClick={async () => {
                  setSyncingBcv(true);
                  try {
                    const res = await syncBcvRateAction();
                    reloadSettings();
                    toast.success(`Tasa BCV: Bs. ${String(res.rate).replace(".", ",")}`);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "No se pudo consultar BCV");
                  } finally {
                    setSyncingBcv(false);
                  }
                }}
                className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-white/25 disabled:opacity-50"
              >
                {syncingBcv ? "Actualizando…" : "🔄 BCV hoy"}
              </button>
            </span>
            <span>
              {debtors.length} {debtors.length === 1 ? "cliente debe" : "clientes deben"}
            </span>
          </div>

          {coffeeEnabled && (
            <div className="mt-3 border-t border-white/15 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-100">
                <span>
                  ☕ Café: <strong>{coffeePricePerKg ? `${formatUSD(coffeePricePerKg)}/kg` : "Sin precio"}</strong> · En
                  posesión: <strong>{(coffeeStats?.stock_kg ?? 0).toFixed(2).replace(".", ",")} kg</strong>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCoffeeModal("street")}
                    className="rounded-lg bg-white/15 px-2.5 py-1 font-semibold text-white hover:bg-white/25"
                  >
                    📊 Calle + Café
                  </button>
                  <button
                    type="button"
                    onClick={() => setCoffeeModal("total")}
                    className="rounded-lg bg-white/15 px-2.5 py-1 font-semibold text-white hover:bg-white/25"
                  >
                    💰 Total + Café
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Buscador */}
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-slate-400">🔍</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre, teléfono o cédula (CI)…"
          className="h-12 w-full rounded-2xl border border-slate-200 bg-white pl-11 pr-4 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-4 focus:ring-emerald-500/15"
          aria-label="Buscar cliente"
        />
      </div>

      {/* Pestañas */}
      <div className="grid grid-cols-3 rounded-2xl bg-slate-200/70 p-1" role="tablist">
        <TabButton active={tab === "debt"} onClick={() => setTab("debt")}>
          Con deuda ({debtors.length})
        </TabButton>
        <TabButton active={tab === "clear"} onClick={() => setTab("clear")}>
          Al día ({clear.length}){creditCount > 0 ? ` · ${creditCount} a favor` : ""}
        </TabButton>
        <TabButton active={tab === "all"} onClick={() => setTab("all")}>
          Todos ({clients?.length ?? 0})
        </TabButton>
      </div>

      {/* Lista */}
      {loading && !clients ? (
        <FullScreenLoader label="Cargando clientes…" />
      ) : error && !clients ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          {query
            ? "No hay clientes que coincidan con la búsqueda."
            : tab === "debt"
              ? "🎉 Nadie debe nada. ¡Todo al día!"
              : "Aún no hay clientes al día."}
          {!clients?.length && (
            <p className="mt-2 text-sm">Toca &quot;Nuevo cliente&quot; para registrar el primero.</p>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map((c) => (
            <ClientRow
              key={c.id}
              client={c}
              rate={rate}
              onEdit={() => setEditingClient(c)}
              onDelete={() => setDeletingClient(c)}
            />
          ))}
        </ul>
      )}

      {/* Botón flotante */}
      <button
        type="button"
        onClick={() => setShowNew(true)}
        className="fixed bottom-24 right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-amber-500 px-5 text-lg font-bold text-white shadow-xl hover:bg-amber-600 active:bg-amber-700 sm:bottom-8 sm:right-[max(1rem,calc(50vw-24rem))]"
      >
        <span className="text-2xl leading-none">＋</span> Nuevo cliente
      </button>

      {showNew && <ClientFormModal open onClose={() => setShowNew(false)} onSaved={reload} />}
      {editingClient && (
        <ClientFormModal open client={editingClient} onClose={() => setEditingClient(null)} onSaved={reload} />
      )}
      <ConfirmDialog
        open={Boolean(deletingClient)}
        danger
        title="Eliminar cliente"
        message={
          deletingClient && (
            <p>
              ¿Seguro que deseas eliminar a <strong>{deletingClient.name}</strong> con todo su historial de cuentas y abonos?
              Esta acción no se puede deshacer.
            </p>
          )
        }
        confirmLabel="Eliminar"
        loading={deletingBusy}
        onClose={() => !deletingBusy && setDeletingClient(null)}
        onConfirm={async () => {
          if (!deletingClient) return;
          setDeletingBusy(true);
          try {
            await deleteClient(deletingClient.id);
            toast.success("Cliente eliminado");
            setDeletingClient(null);
            reload();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
          } finally {
            setDeletingBusy(false);
          }
        }}
      />
      {coffeeEnabled && (
        <>
          <StreetPlusCoffeeModal
            open={coffeeModal === "street"}
            onClose={() => setCoffeeModal(null)}
            totalReceivable={totalReceivable}
            stats={coffeeStats}
          />
          <TotalWithCoffeeModal
            open={coffeeModal === "total"}
            onClose={() => setCoffeeModal(null)}
            totalReceivable={totalReceivable}
            stats={coffeeStats}
          />
        </>
      )}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`h-10 rounded-xl text-sm font-semibold transition-colors ${active ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
    >
      {children}
    </button>
  );
}

function ClientRow({
  client,
  rate,
  onEdit,
  onDelete,
}: {
  client: Client;
  rate: number | null;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const owes = client.total_debt > 0;
  const favor = client.total_debt < 0;
  const bs = owes ? toBs(client.total_debt, rate) : null;
  const severe = client.total_debt >= 50;

  return (
    <li className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 pl-4 shadow-sm transition-colors hover:border-emerald-300">
      <Link href={`/clientes/${client.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-1">
        <span
          className={`grid size-11 shrink-0 place-items-center rounded-full text-lg font-bold ${owes ? (severe ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700") : "bg-emerald-100 text-emerald-700"}`}
        >
          {client.name.trim().charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-slate-900">{client.name}</span>
          <span className="block truncate text-xs text-slate-500">
            {client.cedula ? `${client.cedula} · ` : ""}
            {formatPhone(client.phone)}
            {client.telegram_username ? ` · @${client.telegram_username}` : ""}
          </span>
        </span>
        <span className="shrink-0 text-right">
          {owes ? (
            <>
              <span className={`block text-lg font-bold tabular-nums ${severe ? "text-red-600" : "text-amber-600"}`}>
                {formatUSD(client.total_debt)}
              </span>
              {bs !== null && <span className="block text-xs text-slate-500">{formatBs(bs)}</span>}
            </>
          ) : favor ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-3 py-1 text-sm font-semibold text-sky-700">
              💎 A favor {formatUSD(-client.total_debt)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-700">
              ✓ Al día
            </span>
          )}
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-1 border-l border-slate-100 pl-2">
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${client.name}`}
          className="grid size-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          ✏️
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Eliminar ${client.name}`}
          className="grid size-9 place-items-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600"
        >
          🗑️
        </button>
      </div>
    </li>
  );
}
