"use client";

import { useMemo, useState } from "react";
import { Button, buttonClass } from "./ui/button";
import { Modal } from "./ui/modal";
import { Field, Textarea, inputClass } from "./ui/field";
import { useToast } from "./ui/toast";
import { useSettings } from "./settings-provider";
import { updateSettings } from "@/lib/data";
import { formatPhone } from "@/lib/phone";
import {
  TEMPLATE_OPTIONS,
  buildMessage,
  generateCordial,
  telegramUrl,
  whatsappUrl,
  type TemplateMode,
} from "@/lib/whatsapp-templates";
import type { Account, Client, Payment } from "@/types";

interface Props {
  open: boolean;
  onClose: () => void;
  client: Client;
  accounts: Account[];
  payments: Payment[];
  initialMode?: TemplateMode;
}

/** Componente reutilizable de envío "Click to Message" por WhatsApp o Telegram. */
export function WhatsAppComposer({ open, onClose, client, accounts, payments, initialMode = "current" }: Props) {
  const { rate, businessName, whatsappIncludeBs, reload } = useSettings();
  const toast = useToast();
  const [channel, setChannel] = useState<"whatsapp" | "telegram">(client.phone ? "whatsapp" : "telegram");
  const [openMode, setOpenMode] = useState<"web" | "native">("web");
  const [mode, setMode] = useState<TemplateMode>(initialMode);
  const [text, setText] = useState(() => generateCordial(initialMode, client.name, businessName));
  const [includeBs, setIncludeBs] = useState(whatsappIncludeBs);

  const message = useMemo(
    () =>
      buildMessage(mode, {
        businessName,
        client,
        accounts,
        payments,
        rate,
        includeBs: includeBs && Boolean(rate),
        companion: text.companion,
        closing: text.closing,
      }),
    [mode, businessName, client, accounts, payments, rate, includeBs, text],
  );

  const changeMode = (m: TemplateMode) => {
    // Cambiar entre saludo normal y de agradecimiento regenera el texto
    if ((m === "paid") !== (mode === "paid")) setText(generateCordial(m, client.name, businessName));
    setMode(m);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Mensaje copiado. Pégalo en el chat.");
    } catch {
      toast.error("No se pudo copiar. Selecciona el texto manualmente.");
    }
  };

  const sendHref =
    channel === "whatsapp" ? whatsappUrl(client.phone, message, openMode) : telegramUrl(client, message, openMode);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Enviar estado de cuenta"
      wide
      footer={
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <a
            href={sendHref}
            target={openMode === "web" ? "_blank" : undefined}
            rel={openMode === "web" ? "noopener noreferrer" : undefined}
            className={
              channel === "whatsapp"
                ? buttonClass("whatsapp", "lg", "w-full")
                : "inline-flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#229ED9] px-5 text-lg font-semibold text-white shadow-sm hover:bg-[#1c89be]"
            }
          >
            {channel === "whatsapp" ? <WhatsAppIcon /> : <span>✈️</span>}
            {channel === "whatsapp" ? "Enviar por WhatsApp" : "Enviar por Telegram"}
          </a>
          <Button variant="secondary" size="lg" onClick={copy} aria-label="Copiar texto">
            📋 <span className="hidden sm:inline">Copiar</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-500">
          Para: <strong className="text-slate-800">{client.name}</strong>
          {client.cedula ? ` · ${client.cedula}` : ""} · {formatPhone(client.phone)}
          {client.telegram_username ? ` · @${client.telegram_username}` : ""}
        </p>

        {/* Selector de canal y modo (Web vs App nativa) */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setChannel("whatsapp")}
              className={`h-9 rounded-lg text-sm font-bold ${channel === "whatsapp" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600"}`}
            >
              💬 WhatsApp
            </button>
            <button
              type="button"
              onClick={() => setChannel("telegram")}
              className={`h-9 rounded-lg text-sm font-bold ${channel === "telegram" ? "bg-white text-[#229ED9] shadow-sm" : "text-slate-600"}`}
            >
              ✈️ Telegram
            </button>
          </div>
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setOpenMode("web")}
              className={`h-9 rounded-lg text-xs font-bold ${openMode === "web" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
            >
              🌐 Web / Navegador
            </button>
            <button
              type="button"
              onClick={() => setOpenMode("native")}
              className={`h-9 rounded-lg text-xs font-bold ${openMode === "native" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
            >
              💻 App nativa
            </button>
          </div>
        </div>

        {/* Selector de plantilla */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Plantilla">
          {TEMPLATE_OPTIONS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={mode === t.value}
              onClick={() => changeMode(t.value)}
              className={`rounded-xl border p-2.5 text-left transition-colors ${mode === t.value ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20" : "border-slate-200 bg-white hover:bg-slate-50"}`}
            >
              <span className="block text-sm font-bold text-slate-800">{t.label}</span>
              <span className="block text-xs leading-snug text-slate-500">{t.description}</span>
            </button>
          ))}
        </div>

        {/* Mensaje acompañante */}
        <Field label="Mensaje acompañante">
          <Textarea
            rows={3}
            value={text.companion}
            onChange={(e) => setText((t) => ({ ...t, companion: e.target.value }))}
            placeholder="Escribe tu propio saludo…"
          />
        </Field>
        <Field label="Despedida">
          <input
            value={text.closing}
            onChange={(e) => setText((t) => ({ ...t, closing: e.target.value }))}
            className={`${inputClass} h-11`}
            placeholder="Opcional"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" onClick={() => setText((prev) => generateCordial(mode, client.name, businessName, prev))}>
            ✨ Generar saludo cordial
          </Button>
          {rate ? (
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includeBs}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIncludeBs(checked);
                  updateSettings({ whatsapp_include_bs: checked })
                    .then(() => reload())
                    .catch(() => {});
                }}
                className="size-4 accent-emerald-600"
              />
              Incluir Bs. en el mensaje ($ y Bs. · tasa {rate})
            </label>
          ) : (
            <span className="text-xs text-slate-400">Configura la tasa BCV para incluir Bs.</span>
          )}
        </div>

        {/* Vista previa */}
        <div>
          <p className="mb-1.5 text-sm font-semibold text-slate-700">Vista previa</p>
          <div className="rounded-2xl bg-[#e5ddd5] p-3">
            <div className="ml-auto max-w-[92%] whitespace-pre-wrap break-words rounded-xl rounded-tr-sm bg-[#dcf8c6] px-3 py-2 text-[15px] leading-snug text-slate-900 shadow-sm">
              <WhatsAppFormatted text={message} />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Renderiza *negritas* como lo hace WhatsApp. */
function WhatsAppFormatted({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("*") && p.endsWith("*") && p.length > 2 ? <strong key={i}>{p.slice(1, -1)}</strong> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

export function WhatsAppIcon({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.18.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.45 9.45 0 0 1-4.82-1.32l-.35-.2-3.58.94.96-3.49-.23-.36a9.42 9.42 0 0 1-1.45-5.03c0-5.21 4.25-9.46 9.48-9.46 2.53 0 4.9.99 6.7 2.78a9.4 9.4 0 0 1 2.77 6.69c0 5.22-4.25 9.46-9.47 9.46m8.06-17.52A11.32 11.32 0 0 0 12.05.64C5.77.64.66 5.75.66 12.03c0 2 .52 3.97 1.52 5.7L.56 23.64l6.04-1.58a11.36 11.36 0 0 0 5.44 1.39h.01c6.28 0 11.39-5.11 11.39-11.39 0-3.04-1.18-5.9-3.34-8.05" />
    </svg>
  );
}
