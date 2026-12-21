"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { hasPin, signOut, verifyPin } from "@/lib/data";
import { FullScreenLoader } from "./ui/spinner";

const LOCK_AFTER_MS = 5 * 60 * 1000; // 5 minutos sin actividad
const KEY_ACTIVE = "cc_last_active";

type Status = "checking" | "locked" | "unlocked";

const PinContext = createContext<{ lock: () => void; pinEnabled: boolean; refreshPin: () => void }>({
  lock: () => {},
  pinEnabled: false,
  refreshPin: () => {},
});
export const usePinLock = () => useContext(PinContext);

function lastActive(): number {
  return Number(sessionStorage.getItem(KEY_ACTIVE) || 0);
}
function touch() {
  sessionStorage.setItem(KEY_ACTIVE, String(Date.now()));
}

/** Bloqueo rápido por PIN encima de la sesión de Supabase. */
export function PinGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("checking");
  const [pinEnabled, setPinEnabled] = useState(false);
  const [checkTick, setCheckTick] = useState(0);

  useEffect(() => {
    let active = true;
    hasPin()
      .then((enabled) => {
        if (!active) return;
        setPinEnabled(enabled);
        const recent = Date.now() - lastActive() < LOCK_AFTER_MS;
        if (!enabled || recent) {
          touch();
          setStatus("unlocked");
        } else {
          setStatus("locked");
        }
      })
      .catch(() => active && setStatus("unlocked")); // si falla la red, la sesión de Supabase sigue protegiendo
    return () => {
      active = false;
    };
  }, [checkTick]);

  const lock = useCallback(() => {
    sessionStorage.removeItem(KEY_ACTIVE);
    setStatus("locked");
  }, []);

  const refreshPin = useCallback(() => setCheckTick((t) => t + 1), []);

  // Seguimiento de actividad y auto-bloqueo
  useEffect(() => {
    if (status !== "unlocked" || !pinEnabled) return;
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last > 10_000) {
        last = now;
        touch();
      }
    };
    const checkIdle = () => {
      if (Date.now() - lastActive() > LOCK_AFTER_MS) lock();
    };
    const onVisible = () => document.visibilityState === "visible" && checkIdle();

    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(checkIdle, 30_000);
    return () => {
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [status, pinEnabled, lock]);

  if (status === "checking") return <FullScreenLoader />;
  if (status === "locked")
    return (
      <PinPad
        onUnlock={() => {
          touch();
          setStatus("unlocked");
        }}
      />
    );

  return <PinContext.Provider value={{ lock, pinEnabled, refreshPin }}>{children}</PinContext.Provider>;
}

function PinPad({ onUnlock }: { onUnlock: () => void }) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (value: string) => {
    if (value.length < 4 || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (await verifyPin(value)) onUnlock();
      else {
        setError("PIN incorrecto");
        setPin("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al verificar");
    } finally {
      setBusy(false);
    }
  };

  const press = (d: string) => {
    setError(null);
    setPin((p) => (p.length < 6 ? p + d : p));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 6 ? p + e.key : p));
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-emerald-700 to-emerald-900 px-6 text-white">
      <div className="mb-2 grid size-16 place-items-center rounded-2xl bg-white/15 text-3xl">🔒</div>
      <h1 className="text-2xl font-bold">CuentasClaras</h1>
      <p className="mt-1 text-emerald-100">Ingresa tu PIN para continuar</p>

      <div className="my-8 flex h-5 gap-3" aria-label={`${pin.length} dígitos ingresados`}>
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
          <span key={i} className={`size-4 rounded-full border-2 border-white ${i < pin.length ? "bg-white" : ""}`} />
        ))}
      </div>
      <p className="h-6 text-sm font-semibold text-amber-300" role="alert">
        {error}
      </p>

      <form
        className="mt-2 grid w-full max-w-xs grid-cols-3 gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit(pin);
        }}
      >
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <PadKey key={d} onClick={() => press(d)}>
            {d}
          </PadKey>
        ))}
        <PadKey onClick={() => setPin((p) => p.slice(0, -1))} label="Borrar">
          ⌫
        </PadKey>
        <PadKey onClick={() => press("0")}>0</PadKey>
        <button
          type="submit"
          disabled={pin.length < 4 || busy}
          className="h-16 rounded-2xl bg-amber-400 text-lg font-bold text-emerald-950 disabled:opacity-40"
        >
          {busy ? "…" : "OK"}
        </button>
      </form>

      <button
        type="button"
        className="mt-10 text-sm text-emerald-100 underline"
        onClick={async () => {
          await signOut();
          router.replace("/login");
          router.refresh();
        }}
      >
        ¿Olvidaste el PIN? Cerrar sesión
      </button>
    </main>
  );
}

function PadKey({ children, onClick, label }: { children: ReactNode; onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="h-16 rounded-2xl bg-white/10 text-2xl font-semibold transition-colors hover:bg-white/20 active:bg-white/30"
    >
      {children}
    </button>
  );
}
