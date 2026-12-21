"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { signOut } from "@/lib/data";
import { usePinLock } from "./pin-gate";
import { useSettings } from "./settings-provider";

const IDLE_LOGOUT_MS = 10 * 60 * 1000; // 10 minutos
const IDLE_KEY = "cc_session_active";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { settings, businessName, isAdmin, coffeeEnabled, keepSessionOpen } = useSettings();
  const { lock, pinEnabled } = usePinLock();

  // Cierre de sesión automático tras 10 minutos de inactividad (si no eligió mantener sesión abierta)
  useEffect(() => {
    if (!settings || keepSessionOpen) return;

    const touch = () => localStorage.setItem(IDLE_KEY, String(Date.now()));
    const checkIdle = async () => {
      const last = Number(localStorage.getItem(IDLE_KEY) || 0);
      if (last > 0 && Date.now() - last >= IDLE_LOGOUT_MS) {
        localStorage.removeItem(IDLE_KEY);
        await signOut().catch(() => {});
        router.replace("/login?timeout=1");
        router.refresh();
      }
    };

    touch();
    let throttle = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - throttle > 10_000) {
        throttle = now;
        touch();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkIdle();
    };

    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    window.addEventListener("scroll", onActivity, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(() => void checkIdle(), 15_000);

    return () => {
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("scroll", onActivity);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [settings, keepSessionOpen, router]);

  const nav = [
    { href: "/", label: "Clientes", icon: "👥", active: pathname === "/" || pathname.startsWith("/clientes") },
    ...(coffeeEnabled ? [{ href: "/cafe", label: "Café", icon: "☕", active: pathname.startsWith("/cafe") }] : []),
    { href: "/configuracion", label: "Config.", icon: "⚙️", active: pathname.startsWith("/configuracion") },
    ...(isAdmin ? [{ href: "/admin", label: "Admin", icon: "🛡️", active: pathname.startsWith("/admin") }] : []),
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-emerald-800/20 bg-emerald-700 text-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <Link href="/" className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/15 font-black">C</span>
            <span className="truncate font-bold">{businessName}</span>
          </Link>
          <nav className="hidden items-center gap-1 sm:flex">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${n.active ? "bg-white/20" : "hover:bg-white/10"}`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          {pinEnabled && (
            <button
              type="button"
              onClick={lock}
              className="rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white/10"
              aria-label="Bloquear con PIN"
            >
              🔒
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-4 sm:pb-10">{children}</main>

      {/* Navegación inferior en móvil */}
      <nav
        className={`fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden ${nav.length === 4 ? "grid-cols-4" : nav.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}
      >
        {nav.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold ${n.active ? "text-emerald-700" : "text-slate-500"}`}
          >
            <span className="text-xl leading-none">{n.icon}</span>
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
