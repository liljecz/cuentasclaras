"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { loginAction } from "@/lib/data";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await loginAction(username, password);
      if (!res.ok) {
        setError(res.error ?? "Credenciales incorrectas.");
        setLoading(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión.");
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-emerald-700 to-emerald-900 px-5">
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-emerald-600 text-2xl font-black text-white">
            C
          </div>
          <h1 className="text-2xl font-bold text-slate-900">CuentasClaras</h1>
          <p className="text-sm text-slate-500">Inicia sesión para gestionar tus cuentas</p>
        </div>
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
    </main>
  );
}
