"use client";

import { createContext, useContext, type ReactNode } from "react";
import { fetchSettings } from "@/lib/data";
import { useLoader } from "@/lib/use-loader";
import type { Settings } from "@/types";

interface Ctx {
  settings: Settings | undefined;
  rate: number | null;
  businessName: string;
  reload: () => void;
}

const SettingsContext = createContext<Ctx>({ settings: undefined, rate: null, businessName: "CuentasClaras", reload: () => {} });

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { data, reload } = useLoader(fetchSettings, "settings");
  return (
    <SettingsContext.Provider
      value={{
        settings: data,
        rate: data?.exchange_rate_bcv ?? null,
        businessName: data?.business_name || "CuentasClaras",
        reload,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export const useSettings = () => useContext(SettingsContext);
