"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { ErrorBox, FullScreenLoader } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import {
  adminCreateInviteAction,
  adminCreateUserAction,
  adminDeleteInviteAction,
  adminDeleteUserAction,
  adminListAction,
  adminResetPasswordAction,
  adminToggleUserAction,
} from "@/lib/data";
import { formatDate } from "@/lib/money";
import { useLoader } from "@/lib/use-loader";
import type { TenantUser } from "@/types";

export default function AdminPage() {
  const { data, error, loading, reload } = useLoader(adminListAction, "admin-list");
  const toast = useToast();

  const [newUser, setNewUser] = useState({ username: "", businessName: "", password: "" });
  const [creatingUser, setCreatingUser] = useState(false);

  const [inviteNote, setInviteNote] = useState("");
  const [inviteUses, setInviteUses] = useState("1");
  const [creatingInvite, setCreatingInvite] = useState(false);

  const [resetTarget, setResetTarget] = useState<TenantUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<TenantUser | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <FullScreenLoader label="Cargando panel…" />;
  if (error && !data) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const { users, invites } = data;
  const activeCount = users.filter((u) => u.is_active).length;

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    try {
      await adminCreateUserAction(newUser);
      setNewUser({ username: "", businessName: "", password: "" });
      toast.success("Cuenta creada y activa");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo crear");
    } finally {
      setCreatingUser(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const code = await adminCreateInviteAction(inviteNote, Number(inviteUses) || 1);
      setInviteNote("");
      setInviteUses("1");
      toast.success(`Código ${code} creado`);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo crear");
    } finally {
      setCreatingInvite(false);
    }
  };

  const copyInviteLink = async (code: string) => {
    const url = `${window.location.origin}/registro?code=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Enlace de registro copiado");
    } catch {
      toast.info(`Código: ${code}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Panel de Administración</h1>
        <p className="text-sm text-slate-500">
          {users.length} cuentas registradas ({activeCount} activas) · Cada negocio tiene sus datos totalmente aislados.
        </p>
      </div>

      {/* Crear cuenta manualmente */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">➕ Crear cuenta para un cliente</h2>
        <p className="mt-0.5 text-sm text-slate-500">Úsalo cuando un cliente te pague y quieras darle acceso directo.</p>

        <form onSubmit={handleCreateUser} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Usuario">
            <Input
              required
              placeholder="ej. imprenta_luz"
              value={newUser.username}
              onChange={(e) => setNewUser((s) => ({ ...s, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, "") }))}
            />
          </Field>
          <Field label="Nombre del negocio">
            <Input
              required
              placeholder="Imprenta Luz"
              value={newUser.businessName}
              onChange={(e) => setNewUser((s) => ({ ...s, businessName: e.target.value }))}
            />
          </Field>
          <Field label="Contraseña inicial">
            <Input
              required
              minLength={6}
              placeholder="Mínimo 6 caracteres"
              value={newUser.password}
              onChange={(e) => setNewUser((s) => ({ ...s, password: e.target.value }))}
            />
          </Field>
          <div className="sm:col-span-3">
            <Button type="submit" size="md" loading={creatingUser}>
              Crear y activar cuenta
            </Button>
          </div>
        </form>
      </section>

      {/* Lista de cuentas */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">👥 Cuentas ({users.length})</h2>
        <ul className="mt-3 space-y-2.5">
          {users.map((u) => (
            <li
              key={u.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${u.is_active ? "border-slate-200 bg-white" : "border-red-200 bg-red-50/50"}`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{u.business_name}</span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">@{u.username}</span>
                  {u.is_admin && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Admin</span>
                  )}
                  {!u.is_active && (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">Suspendida</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {u.clients_count} clientes registrados · Creada {formatDate(u.created_at)}
                </p>
              </div>

              {!u.is_admin && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={u.is_active ? "secondary" : "primary"}
                    onClick={async () => {
                      try {
                        await adminToggleUserAction(u.id, !u.is_active);
                        toast.success(u.is_active ? "Cuenta suspendida" : "Cuenta reactivada");
                        reload();
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Error");
                      }
                    }}
                  >
                    {u.is_active ? "Suspender" : "Activar"}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setNewPassword("");
                      setResetTarget(u);
                    }}
                  >
                    🔑 Clave
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setDeleteTarget(u)}>
                    🗑️
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* Códigos de invitación */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">🎟️ Códigos de invitación</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Genera un enlace para que el cliente cree su propia cuenta desde <code className="rounded bg-slate-100 px-1">/registro</code>.
        </p>

        <form onSubmit={handleCreateInvite} className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-[180px] flex-1">
            <Field label="Nota (opcional)">
              <Input
                placeholder="Ej: Pago mensual Juan"
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
              />
            </Field>
          </div>
          <div className="w-28">
            <Field label="Usos máx.">
              <Input
                type="number"
                min={1}
                max={100}
                value={inviteUses}
                onChange={(e) => setInviteUses(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" size="md" loading={creatingInvite}>
            Generar código
          </Button>
        </form>

        {invites.length > 0 && (
          <ul className="mt-4 space-y-2">
            {invites.map((inv) => {
              const exhausted = inv.uses >= inv.max_uses;
              return (
                <li
                  key={inv.code}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 px-4 py-3 text-sm"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-900">{inv.code}</span>
                    {inv.note && <span className="ml-2 text-slate-600">· {inv.note}</span>}
                    <span className={`ml-2 text-xs font-semibold ${exhausted ? "text-slate-400" : "text-emerald-700"}`}>
                      ({inv.uses}/{inv.max_uses} usos)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {!exhausted && (
                      <Button size="sm" variant="secondary" onClick={() => copyInviteLink(inv.code)}>
                        📋 Copiar link
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await adminDeleteInviteAction(inv.code);
                        reload();
                      }}
                    >
                      🗑️
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Modal cambiar contraseña */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Cambiar contraseña — @${resetTarget?.username ?? ""}`}
        footer={
          <Button
            size="lg"
            className="w-full"
            loading={busy}
            disabled={newPassword.length < 6}
            onClick={async () => {
              if (!resetTarget) return;
              setBusy(true);
              try {
                await adminResetPasswordAction(resetTarget.id, newPassword);
                toast.success("Contraseña actualizada");
                setResetTarget(null);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Error");
              } finally {
                setBusy(false);
              }
            }}
          >
            Guardar nueva contraseña
          </Button>
        }
      >
        <Field label="Nueva contraseña (mínimo 6 caracteres)">
          <Input
            type="text"
            autoFocus
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Escribe la nueva clave"
          />
        </Field>
      </Modal>

      {/* Confirmar eliminar cuenta */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        danger
        title="Eliminar cuenta de cliente"
        message={
          deleteTarget && (
            <p>
              Se eliminará permanentemente la cuenta <strong>@{deleteTarget.username}</strong> ({deleteTarget.business_name})
              con sus <strong>{deleteTarget.clients_count}</strong> clientes. Esta acción no se puede deshacer.
            </p>
          )
        }
        confirmLabel="Eliminar"
        loading={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await adminDeleteUserAction(deleteTarget.id);
            toast.success("Cuenta eliminada");
            setDeleteTarget(null);
            reload();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Error");
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
