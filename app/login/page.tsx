"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { loginAction } from "@/lib/data";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const timedOut = params.get("timeout") === "1";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [keepOpen, setKeepOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await loginAction(username, password, keepOpen);
      if (!res.ok) {
        setError(res.error ?? "Credenciales incorrectas.");
        setLoading(false);
        return;
      }
      localStorage.setItem("cc_session_active", String(Date.now()));
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
      <div className="mb-5 text-center">
        <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-emerald-600 text-2xl font-black text-white">
          C
        </div>
        <h1 className="text-2xl font-bold text-slate-900">CuentasClaras</h1>
        <p className="text-sm text-slate-500">Inicia sesión para gestionar tus cuentas</p>
      </div>

      {timedOut && (
        <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
          ⏱️ Tu sesión anterior se cerró automáticamente tras 10 minutos de inactividad por seguridad.
        </p>
      )}

      <div className="space-y-4">
        <Field label="Usuario">
          <Input
            type="text"
            autoComplete="username"
            required
            placeholder="tu-usuario"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </Field>
        <Field label="Contraseña">
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>

        <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          <p className="leading-relaxed">
            🔒 <strong>Aviso de seguridad:</strong> Si mantienes la sesión inactiva durante <strong>10 minutos</strong>,
            se cerrará automáticamente por motivos de seguridad.
          </p>
          <label className="flex cursor-pointer items-center gap-2 pt-1 font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={keepOpen}
              onChange={(e) => setKeepOpen(e.target.checked)}
              className="size-4 accent-emerald-600"
            />
            Mantener sesión abierta (desactivar cierre automático)
          </label>
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Entrar
        </Button>
        <p className="pt-1 text-center text-sm text-slate-500">
          ¿Tienes un código de invitación?{" "}
          <Link href="/registro" className="font-semibold text-emerald-700 underline">
            Crear cuenta
          </Link>
        </p>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-emerald-700 to-emerald-900 px-5 py-8">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
