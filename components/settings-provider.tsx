"use client";

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { fetchSettings, syncBcvRateAction } from "@/lib/data";
import { useLoader } from "@/lib/use-loader";
import type { Settings } from "@/types";

interface Ctx {
  settings: Settings | undefined;
  rate: number | null;
  businessName: string;
  whatsappIncludeBs: boolean;
  keepSessionOpen: boolean;
  coffeeEnabled: boolean;
  coffeePricePerKg: number | null;
  isAdmin: boolean;
  username: string;
  reload: () => void;
}

const SettingsContext = createContext<Ctx>({
  settings: undefined,
  rate: null,
  businessName: "CuentasClaras",
  whatsappIncludeBs: true,
  keepSessionOpen: false,
  coffeeEnabled: false,
  coffeePricePerKg: null,
  isAdmin: false,
  username: "",
  reload: () => {},
});

const AUTO_SYNC_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 horas

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { data, reload } = useLoader(fetchSettings, "settings");
  const autoSyncedRef = useRef(false);

  // Si no hay tasa o tiene más de 12 horas sin actualizarse, sincroniza BCV en segundo plano
  useEffect(() => {
    if (!data || autoSyncedRef.current) return;
    const updatedMs = data.rate_updated_at ? new Date(data.rate_updated_at).getTime() : 0;
    const needsSync = !data.exchange_rate_bcv || Date.now() - updatedMs > AUTO_SYNC_MAX_AGE_MS;
    if (!needsSync) return;

    autoSyncedRef.current = true;
    syncBcvRateAction()
      .then(() => reload())
      .catch(() => {
        // Silencioso: si falla la API externa, el usuario puede usar la tasa previa o manual
      });
  }, [data, reload]);

  return (
    <SettingsContext.Provider
      value={{
        settings: data,
        rate: data?.exchange_rate_bcv ?? null,
        businessName: data?.business_name || "CuentasClaras",
        whatsappIncludeBs: data?.whatsapp_include_bs ?? true,
        keepSessionOpen: Boolean(data?.keep_session_open),
        coffeeEnabled: Boolean(data?.coffee_enabled),
        coffeePricePerKg: data?.coffee_price_per_kg ?? null,
        isAdmin: Boolean(data?.is_admin),
        username: data?.username || "",
        reload,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export const useSettings = () => useContext(SettingsContext);
