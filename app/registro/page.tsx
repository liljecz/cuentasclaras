"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { registerWithInviteAction } from "@/lib/data";

function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [inviteCode, setInviteCode] = useState(params.get("code") ?? "");
  const [username, setUsername] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await registerWithInviteAction({ inviteCode, username, businessName, password });
      if (!res.ok) {
        setError(res.error ?? "No se pudo crear la cuenta.");
        setLoading(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la cuenta.");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
      <div className="mb-5 text-center">
        <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-emerald-600 text-2xl font-black text-white">
          C
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Crear cuenta</h1>
        <p className="text-sm text-slate-500">Necesitas un código de invitación activo</p>
      </div>
      <div className="space-y-3.5">
        <Field label="Código de invitación">
          <Input
            required
            placeholder="Ej: A1B2C3D4"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            className="font-mono uppercase"
          />
        </Field>
        <Field label="Nombre del negocio">
          <Input
            required
            placeholder="Ej: Sublimación El Taller"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
          />
        </Field>
        <Field label="Usuario" hint="Sin espacios (letras, números, punto o guion)">
          <Input
            required
            autoComplete="username"
            placeholder="ej. pedro.taller"
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))}
          />
        </Field>
        <Field label="Contraseña" hint="Mínimo 6 caracteres">
          <Input
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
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
          Registrarme y entrar
        </Button>
        <p className="pt-1 text-center text-sm text-slate-500">
          ¿Ya tienes cuenta?{" "}
          <Link href="/login" className="font-semibold text-emerald-700 underline">
            Iniciar sesión
          </Link>
        </p>
      </div>
    </form>
  );
}

export default function RegistroPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-emerald-700 to-emerald-900 px-5 py-8">
      <Suspense fallback={null}>
        <RegisterForm />
      </Suspense>
    </main>
  );
}
