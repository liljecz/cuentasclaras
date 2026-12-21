import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center p-6 text-center">
      <h1 className="text-2xl font-bold text-slate-900">Página no encontrada</h1>
      <p className="mt-2 text-sm text-slate-600">La dirección que buscas no existe.</p>
      <Link
        href="/"
        className="mt-5 inline-flex h-12 items-center rounded-xl bg-emerald-600 px-6 font-semibold text-white hover:bg-emerald-700"
      >
        Ir a Clientes
      </Link>
    </main>
  );
}
