import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { ToastProvider } from "@/components/ui/toast";
import { isAppConfigured } from "@/lib/session";
import "./globals.css";

// Evaluar variables de entorno en tiempo de ejecución (indispensable en Docker / Dokploy)
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "CuentasClaras",
  description: "Gestión de cuentas pendientes y abonos de clientes",
  applicationName: "CuentasClaras",
  appleWebApp: { capable: true, title: "CuentasClaras", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#047857",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const configured = isAppConfigured();
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900">
        <ToastProvider>{configured ? children : <SetupNotice />}</ToastProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}

function SetupNotice() {
  return (
    <main className="mx-auto max-w-lg p-6">
      <h1 className="text-2xl font-bold">Configura PostgreSQL</h1>
      <p className="mt-3 text-slate-600">
        Agrega estas variables de entorno en <strong>Dokploy</strong> (o en un archivo{" "}
        <code className="rounded bg-slate-200 px-1">.env.local</code> si estás en local) y reinicia el contenedor:
      </p>
      <pre className="mt-4 overflow-x-auto rounded-xl bg-slate-900 p-4 text-sm text-emerald-300">
        {`DATABASE_URL=postgresql://postgres:clave@host-interno:5432/cuentasclaras
APP_USER=admin
APP_PASSWORD=una-clave-segura
AUTH_SECRET=cadena-aleatoria-larga`}
      </pre>
      <p className="mt-4 text-slate-600">
        Las tablas y triggers (<code className="rounded bg-slate-200 px-1">db/schema.sql</code>) se crean{" "}
        <strong>automáticamente</strong> al iniciar sesión por primera vez.
      </p>
    </main>
  );
}
