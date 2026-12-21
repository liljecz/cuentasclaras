"use client";

import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { PinGate } from "@/components/pin-gate";
import { SettingsProvider } from "@/components/settings-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <PinGate>
      <SettingsProvider>
        <AppShell>{children}</AppShell>
      </SettingsProvider>
    </PinGate>
  );
}
