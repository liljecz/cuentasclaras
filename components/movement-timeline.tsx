"use client";

import { formatDateTime, formatUSD } from "@/lib/money";
import type { Account, Movement, Payment } from "@/types";

interface Props {
  accounts: Account[];
  payments: Payment[];
  onCloseAccount: (a: Account) => void;
  onDeleteAccount: (a: Account) => void;
  onDeletePayment: (p: Payment) => void;
}

/** Historial cronológico (más reciente arriba) de cuentas y abonos. */
export function MovementTimeline({ accounts, payments, onCloseAccount, onDeleteAccount, onDeletePayment }: Props) {
  const movements: Movement[] = [
    ...accounts.map((a) => ({ ...a, kind: "account" as const })),
    ...payments.map((p) => ({ ...p, kind: "payment" as const })),
  ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  const accountLabel = new Map(accounts.map((a) => [a.id, a.description.split("\n")[0].slice(0, 30)]));

  if (!movements.length) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-500">
        Sin movimientos todavía.
      </p>
    );
  }

  return (
    <ol className="space-y-2">
      {movements.map((m) =>
        m.kind === "account" ? (
          <li key={`a-${m.id}`} className={`rounded-2xl border bg-white p-4 shadow-sm ${m.is_paid ? "border-slate-200 opacity-80" : "border-amber-200"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  📝 Cuenta · {formatDateTime(m.created_at)}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-slate-800">{m.description}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-lg font-bold tabular-nums text-slate-900">{formatUSD(m.amount)}</p>
                {m.is_paid ? (
                  <span className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                    ✓ Pagada
                  </span>
                ) : m.balance < m.amount ? (
                  <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                    Resta {formatUSD(m.balance)}
                  </span>
                ) : (
                  <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                    Pendiente
                  </span>
                )}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              {m.is_paid && m.paid_at ? (
                <span className="text-xs text-slate-500">Pagada el {formatDateTime(m.paid_at)}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onCloseAccount(m)}
                  className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  ✓ Cerrar con check
                </button>
              )}
              <button
                type="button"
                onClick={() => onDeleteAccount(m)}
                className="rounded-lg px-2 py-2 text-sm text-slate-400 hover:bg-red-50 hover:text-red-600"
                aria-label="Eliminar cuenta"
              >
                🗑️
              </button>
            </div>
          </li>
        ) : (
          <li key={`p-${m.id}`} className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  💵 Abono · {formatDateTime(m.created_at)}
                </p>
                {m.note && <p className="mt-1 break-words text-slate-700">{m.note}</p>}
                {m.account_id && accountLabel.has(m.account_id) && (
                  <p className="mt-0.5 text-xs text-slate-500">Aplicado a: {accountLabel.get(m.account_id)}</p>
                )}
              </div>
              <div className="flex shrink-0 items-start gap-1">
                <p className="text-lg font-bold tabular-nums text-emerald-700">− {formatUSD(m.amount)}</p>
                <button
                  type="button"
                  onClick={() => onDeletePayment(m)}
                  className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label="Eliminar abono"
                >
                  🗑️
                </button>
              </div>
            </div>
          </li>
        ),
      )}
    </ol>
  );
}
