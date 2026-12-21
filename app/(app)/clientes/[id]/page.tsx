"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ClientFormModal } from "@/components/client-form-modal";
import { AccountFormModal, PaymentFormModal } from "@/components/movement-forms";
import { MovementTimeline } from "@/components/movement-timeline";
import { useSettings } from "@/components/settings-provider";
import { WhatsAppComposer, WhatsAppIcon } from "@/components/whatsapp-composer";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/modal";
import { ErrorBox, FullScreenLoader } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import {
  closeAccount,
  closeAll,
  deleteAccount,
  deleteClient,
  deletePayment,
  fetchClient,
  fetchMovements,
} from "@/lib/data";
import { formatBs, formatUSD, toBs } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import type { TemplateMode } from "@/lib/whatsapp-templates";
import type { Account, Client, Payment } from "@/types";

interface Data {
  client: Client;
  accounts: Account[];
  payments: Payment[];
}

type Dialog =
  | { type: "account" }
  | { type: "payment" }
  | { type: "edit" }
  | { type: "whatsapp"; mode: TemplateMode }
  | { type: "closeAccount"; account: Account }
  | { type: "closeAll" }
  | { type: "deleteAccount"; account: Account }
  | { type: "deletePayment"; payment: Payment }
  | { type: "deleteClient" }
  | null;

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { rate } = useSettings();

  const [data, setData] = useState<Data | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [waiveDebt, setWaiveDebt] = useState(false);
  const [busy, setBusy] = useState(false);

  const fetchDetail = useCallback(async (): Promise<Data | null> => {
    const [client, movements] = await Promise.all([fetchClient(id), fetchMovements(id)]);
    return client ? { client, ...movements } : null;
  }, [id]);

  const reload = useCallback(async () => {
    try {
      const next = await fetchDetail();
      if (!next) {
        setNotFound(true);
        return null;
      }
      setData(next);
      setError(null);
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [fetchDetail]);

  useEffect(() => {
    let active = true;
    fetchDetail().then(
      (next) => {
        if (!active) return;
        if (!next) setNotFound(true);
        else {
          setData(next);
          setError(null);
        }
      },
      (e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      },
    );
    return () => {
      active = false;
    };
  }, [fetchDetail]);

  /** Recarga datos y abre WhatsApp con la plantilla adecuada. */
  const afterChange = async (suggest?: TemplateMode) => {
    const fresh = await reload();
    if (!fresh) return setDialog(null);
    if (suggest) setDialog({ type: "whatsapp", mode: fresh.client.total_debt <= 0 ? "paid" : suggest });
    else setDialog(null);
  };

  const run = async (fn: () => Promise<void>, success: string, suggest?: TemplateMode) => {
    setBusy(true);
    try {
      await fn();
      toast.success(success);
      await afterChange(suggest);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Ocurrió un error");
    } finally {
      setBusy(false);
    }
  };

  if (notFound)
    return (
      <div className="space-y-4 text-center">
        <p className="text-slate-600">Este cliente no existe o fue eliminado.</p>
        <Link href="/" className="font-semibold text-emerald-700 underline">
          Volver a clientes
        </Link>
      </div>
    );
  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <FullScreenLoader />;

  const { client, accounts, payments } = data;
  const owes = client.total_debt > 0;
  const bs = owes ? toBs(client.total_debt, rate) : null;
  const pending = accounts.filter((a) => !a.is_paid && a.balance > 0);

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
        ← Clientes
      </Link>

      {/* Cabecera */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold text-slate-900">{client.name}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-slate-500">
              {client.cedula && <span className="font-mono font-semibold text-slate-700">{client.cedula}</span>}
              {client.phone ? (
                <a href={`tel:${client.phone}`} className="hover:underline">
                  {formatPhone(client.phone)}
                </a>
              ) : (
                <span>Sin teléfono</span>
              )}
              {client.telegram_username && <span>✈️ @{client.telegram_username}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDialog({ type: "edit" })}
            className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
          >
            ✏️ Editar
          </button>
        </div>

        <div className={`mt-4 rounded-2xl p-4 ${owes ? "bg-amber-50" : client.total_debt < 0 ? "bg-sky-50" : "bg-emerald-50"}`}>
          <p className={`text-sm font-medium ${owes ? "text-amber-800" : client.total_debt < 0 ? "text-sky-800" : "text-emerald-800"}`}>
            {owes ? "Saldo pendiente" : client.total_debt < 0 ? "💎 Saldo a favor del cliente" : "Cuenta al día"}
          </p>
          <p className={`text-4xl font-black tabular-nums ${owes ? "text-amber-700" : client.total_debt < 0 ? "text-sky-700" : "text-emerald-700"}`}>
            {owes || client.total_debt < 0 ? formatUSD(Math.abs(client.total_debt)) : "✓ $0,00"}
          </p>
          {bs !== null && <p className="text-sm text-amber-800">≈ {formatBs(bs)}</p>}
          {client.total_debt < 0 && (
            <p className="mt-1 text-xs text-sky-700">Se descontará automáticamente de sus próximas cuentas.</p>
          )}
        </div>
      </section>

      {/* Acciones principales */}
      <section className="grid grid-cols-2 gap-3">
        <Button size="lg" variant="amber" onClick={() => setDialog({ type: "account" })} className="col-span-1 h-16">
          📝 Nueva cuenta
        </Button>
        <Button size="lg" onClick={() => setDialog({ type: "payment" })} className="col-span-1 h-16">
          💵 {owes ? "Abono" : "Saldo a favor"}
        </Button>
        <Button size="lg" variant="whatsapp" onClick={() => setDialog({ type: "whatsapp", mode: owes ? "current" : "paid" })} className="col-span-2 h-14">
          <WhatsAppIcon /> Enviar estado (WhatsApp / Telegram)
        </Button>
        {owes && (
          <Button
            size="md"
            variant="secondary"
            onClick={() => {
              setWaiveDebt(false);
              setDialog({ type: "closeAll" });
            }}
            className="col-span-2"
          >
            ✓ Saldar / Exonerar toda la deuda
          </Button>
        )}
      </section>

      {/* Historial */}
      <section>
        <h2 className="mb-2 text-lg font-bold text-slate-900">Historial</h2>
        <MovementTimeline
          accounts={accounts}
          payments={payments}
          onCloseAccount={(account) => setDialog({ type: "closeAccount", account })}
          onDeleteAccount={(account) => setDialog({ type: "deleteAccount", account })}
          onDeletePayment={(payment) => setDialog({ type: "deletePayment", payment })}
        />
      </section>

      <div className="pt-4 text-center">
        <button type="button" onClick={() => setDialog({ type: "deleteClient" })} className="text-sm text-red-600 underline">
          Eliminar cliente
        </button>
      </div>

      {/* Modales */}
      {dialog?.type === "account" && (
        <AccountFormModal open client={client} onClose={() => setDialog(null)} onSaved={() => afterChange("current")} />
      )}
      {dialog?.type === "payment" && (
        <PaymentFormModal
          open
          client={client}
          pendingAccounts={pending}
          onClose={() => setDialog(null)}
          onSaved={() => afterChange("current")}
        />
      )}
      {dialog?.type === "edit" && (
        <ClientFormModal open client={client} onClose={() => setDialog(null)} onSaved={reload} />
      )}
      {dialog?.type === "whatsapp" && (
        <WhatsAppComposer
          open
          client={client}
          accounts={accounts}
          payments={payments}
          initialMode={dialog.mode}
          onClose={() => setDialog(null)}
        />
      )}
      <ConfirmDialog
        open={dialog?.type === "closeAccount"}
        title="Cerrar cuenta con check"
        message={
          dialog?.type === "closeAccount" && (
            <p>
              Se registrará un pago de <strong>{formatUSD(dialog.account.balance)}</strong> (&quot;Cierre con check&quot;) y la
              cuenta quedará marcada como <strong>Pagada</strong>.
            </p>
          )
        }
        confirmLabel="✓ Cerrar cuenta"
        loading={busy}
        onClose={() => setDialog(null)}
        onConfirm={() => dialog?.type === "closeAccount" && run(() => closeAccount(dialog.account.id), "Cuenta cerrada", "current")}
      />
      <ConfirmDialog
        open={dialog?.type === "closeAll"}
        title={waiveDebt ? "Exonerar y cancelar deuda" : "Saldar toda la deuda"}
        message={
          <div className="space-y-3">
            <p>
              Se cerrará el saldo de <strong>{formatUSD(client.total_debt)}</strong> y todas las cuentas quedarán marcadas como
              pagadas.
            </p>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <input
                type="checkbox"
                checked={waiveDebt}
                onChange={(e) => setWaiveDebt(e.target.checked)}
                className="size-4 accent-emerald-600"
              />
              Exonerar deuda / descuento (sin cobro de dinero)
            </label>
          </div>
        }
        confirmLabel={waiveDebt ? "✓ Exonerar deuda" : "✓ Saldar todo"}
        loading={busy}
        onClose={() => setDialog(null)}
        onConfirm={() =>
          run(
            () => closeAll(client.id, waiveDebt ? "Deuda exonerada / cancelada" : undefined),
            waiveDebt ? "Deuda exonerada" : "Deuda saldada",
            "paid",
          )
        }
      />
      <ConfirmDialog
        open={dialog?.type === "deleteAccount"}
        danger
        title="Eliminar cuenta"
        message={
          dialog?.type === "deleteAccount" && (
            <p>
              ¿Eliminar la cuenta de <strong>{formatUSD(dialog.account.amount)}</strong>? Los abonos aplicados a ella pasarán a
              descontarse de las demás cuentas.
            </p>
          )
        }
        confirmLabel="Eliminar"
        loading={busy}
        onClose={() => setDialog(null)}
        onConfirm={() => dialog?.type === "deleteAccount" && run(() => deleteAccount(dialog.account.id), "Cuenta eliminada")}
      />
      <ConfirmDialog
        open={dialog?.type === "deletePayment"}
        danger
        title="Eliminar abono"
        message={
          dialog?.type === "deletePayment" && (
            <p>
              ¿Eliminar el abono de <strong>{formatUSD(dialog.payment.amount)}</strong>? El saldo del cliente aumentará.
            </p>
          )
        }
        confirmLabel="Eliminar"
        loading={busy}
        onClose={() => setDialog(null)}
        onConfirm={() => dialog?.type === "deletePayment" && run(() => deletePayment(dialog.payment.id), "Abono eliminado")}
      />
      <ConfirmDialog
        open={dialog?.type === "deleteClient"}
        danger
        title="Eliminar cliente"
        message={
          <p>
            Se eliminará a <strong>{client.name}</strong> con todo su historial ({accounts.length} cuentas y {payments.length}{" "}
            abonos). Esta acción no se puede deshacer. Te recomendamos generar un respaldo antes.
          </p>
        }
        confirmLabel="Eliminar definitivamente"
        loading={busy}
        onClose={() => setDialog(null)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await deleteClient(client.id);
            toast.success("Cliente eliminado");
            router.replace("/");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "No se pudo eliminar");
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
