"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center p-6 text-center">
      <h1 className="text-2xl font-bold text-slate-900">Ocurrió un problema</h1>
      <p className="mt-2 text-sm text-slate-600">{error.message || "Error inesperado en la aplicación."}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-5 h-12 rounded-xl bg-emerald-600 px-6 font-semibold text-white hover:bg-emerald-700"
      >
        Intentar de nuevo
      </button>
    </main>
  );
}
