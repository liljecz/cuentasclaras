/**
 * Plantillas de mensajes de WhatsApp ("Click to Message") y generador de saludo cordial.
 * Todo se genera localmente: gratis y sin conexión.
 */
import { formatBs, formatDate, formatUSD, toBs } from "./money";
import { phoneForWhatsApp } from "./phone";
import type { Account, Client, Payment } from "@/types";

export type TemplateMode = "current" | "total" | "history" | "short" | "paid";

export const TEMPLATE_OPTIONS: { value: TemplateMode; label: string; description: string }[] = [
  { value: "current", label: "Deuda actual", description: "Saldo vigente + último movimiento" },
  { value: "total", label: "Deuda total", description: "Saldo acumulado con todas las notas pendientes" },
  { value: "history", label: "Deuda + abonos", description: "Saldo + historial de abonos con fechas" },
  { value: "short", label: "Recordatorio corto", description: "Mensaje breve con nombre y deuda total" },
  { value: "paid", label: "Cuenta saldada", description: "Agradecimiento por pago completo" },
];

export interface MessageContext {
  businessName: string;
  client: Client;
  accounts: Account[];
  payments: Payment[];
  rate: number | null;
  includeBs: boolean;
  companion: string;
  closing: string;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

function money(usd: number, ctx: MessageContext): string {
  const bs = ctx.includeBs ? toBs(usd, ctx.rate) : null;
  return bs === null ? formatUSD(usd) : `${formatUSD(usd)} (${formatBs(bs)})`;
}

function lastMovement(ctx: MessageContext): { kind: "account"; item: Account } | { kind: "payment"; item: Payment } | null {
  const a = ctx.accounts.at(-1);
  const p = ctx.payments.at(-1);
  if (!a && !p) return null;
  if (a && (!p || a.created_at >= p.created_at)) return { kind: "account", item: a };
  return { kind: "payment", item: p! };
}

function indent(text: string): string {
  return text
    .trim()
    .split(/\r?\n/)
    .map((l) => `   ${l.trim()}`)
    .join("\n");
}

/** Construye el texto completo del mensaje según la plantilla. */
export function buildMessage(mode: TemplateMode, ctx: MessageContext): string {
  const { client } = ctx;
  const debt = client.total_debt;
  const lines: string[] = [];

  if (mode === "short") {
    const totalStr = debt > 0 ? money(debt, ctx) : debt < 0 ? `Saldo a favor: ${formatUSD(-debt)}` : formatUSD(0);
    lines.push(`Estimado cliente ${client.name}, por acá recordándole su compromiso de pago.`);
    lines.push("");
    lines.push(`Adeudas: *${totalStr}*`);
    lines.push("");
    lines.push("Se le agradece cancelar de inmediato.");
    return lines.join("\n");
  }

  if (ctx.companion.trim()) lines.push(ctx.companion.trim(), "");

  if (mode === "paid") {
    lines.push(`✅ *Cuenta saldada — ${ctx.businessName}*`);
    lines.push(`Cliente: ${client.name}`);
    lines.push(`Fecha: ${formatDate(new Date().toISOString())}`);
    const lastPay = ctx.payments.at(-1);
    if (lastPay) lines.push(`Último pago: ${formatUSD(lastPay.amount)} (${formatDate(lastPay.created_at)})`);
    lines.push("");
    lines.push(debt <= 0 ? "*Saldo pendiente: $0,00* 🎉" : `*Saldo pendiente: ${money(debt, ctx)}*`);
    if (debt < 0) lines.push(`Saldo a tu favor: ${formatUSD(-debt)}`);
  } else {
    lines.push(`🧾 *Estado de cuenta — ${ctx.businessName}*`);
    lines.push(`Cliente: ${client.name}`);
    lines.push(`Fecha: ${formatDate(new Date().toISOString())}`);
    lines.push("");

    if (mode === "current") {
      const last = lastMovement(ctx);
      if (last?.kind === "account") {
        lines.push(`📝 *Última nota* (${formatDate(last.item.created_at)}):`);
        lines.push(indent(last.item.description));
        lines.push(`   Monto: ${money(last.item.amount, ctx)}`);
        lines.push("");
        lines.push(`Saldo anterior: ${money(debt - last.item.amount, ctx)}`);
      } else if (last?.kind === "payment") {
        lines.push(`💵 *Último abono* (${formatDate(last.item.created_at)}): ${money(last.item.amount, ctx)}${last.item.note ? ` — ${last.item.note}` : ""}`);
        lines.push(`Saldo anterior: ${money(debt + last.item.amount, ctx)}`);
      }
    }

    if (mode === "total") {
      const pending = ctx.accounts.filter((a) => !a.is_paid && a.balance > 0);
      if (pending.length) {
        lines.push(`📋 *Notas pendientes* (${pending.length}):`);
        pending.forEach((a, i) => {
          const desc = a.description.trim().split(/\r?\n/).join(", ");
          const partial = a.balance < a.amount ? ` (resta ${money(a.balance, ctx)})` : "";
          lines.push(`${i + 1}. ${formatDate(a.created_at)} — ${desc}: ${money(a.amount, ctx)}${partial}`);
        });
        lines.push("");
      }
    }

    if (mode === "history") {
      const totalNotes = ctx.accounts.reduce((s, a) => s + a.amount, 0);
      lines.push(`Total de notas: ${money(totalNotes, ctx)}`);
      if (ctx.payments.length) {
        lines.push(`💵 *Abonos realizados* (${ctx.payments.length}):`);
        ctx.payments.forEach((p) => {
          lines.push(`• ${formatDate(p.created_at)} — ${money(p.amount, ctx)}${p.note ? ` (${p.note})` : ""}`);
        });
        const totalPaid = ctx.payments.reduce((s, p) => s + p.amount, 0);
        lines.push(`Total abonado: ${money(totalPaid, ctx)}`);
      } else {
        lines.push("Aún no hay abonos registrados.");
      }
      lines.push("");
    }

    if (debt > 0) {
      lines.push(`💰 *Total pendiente: ${formatUSD(debt)}*`);
      const bs = ctx.includeBs ? toBs(debt, ctx.rate) : null;
      if (bs !== null) lines.push(`≈ ${formatBs(bs)} (tasa BCV ${ctx.rate}, referencial)`);
    } else if (debt < 0) {
      lines.push(`✅ Saldo a tu favor: ${formatUSD(-debt)}`);
    } else {
      lines.push("✅ *Tu cuenta está al día.* ¡Gracias!");
    }
  }

  if (ctx.closing.trim()) lines.push("", ctx.closing.trim());
  return lines.join("\n");
}

/** Enlace Click to Message de WhatsApp (Web o App nativa Windows/Móvil). */
export function whatsappUrl(phone: string | null | undefined, text: string, target: "web" | "native" = "web"): string {
  const digits = phoneForWhatsApp(phone);
  const encoded = encodeURIComponent(text);
  if (target === "native") {
    return digits ? `whatsapp://send?phone=${digits}&text=${encoded}` : `whatsapp://send?text=${encoded}`;
  }
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

/** Enlace Click to Message de Telegram (Web o App nativa Windows/Móvil). */
export function telegramUrl(
  client: Pick<Client, "phone" | "telegram_username">,
  text: string,
  target: "web" | "native" = "web",
): string {
  const encoded = encodeURIComponent(text);
  const tgUser = client.telegram_username?.trim().replace(/^@/, "");
  const digits = phoneForWhatsApp(client.phone);

  if (target === "native") {
    if (tgUser) return `tg://resolve?domain=${encodeURIComponent(tgUser)}&text=${encoded}`;
    if (digits) return `tg://resolve?phone=${digits}&text=${encoded}`;
    return `tg://msg?text=${encoded}`;
  }
  if (tgUser) return `https://t.me/${encodeURIComponent(tgUser)}?text=${encoded}`;
  if (digits) return `https://t.me/+${digits}?text=${encoded}`;
  return `https://t.me/share/url?url=${encodeURIComponent("https://cuentasclaras.app")}&text=${encoded}`;
}

// ------------------------------------------------------------------ Saludo cordial

function timeGreeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
}

const OPENINGS = [
  "{saludo}, {nombre} 😊 Espero que estés muy bien.",
  "¡Hola, {nombre}! {saludo}. Ojalá estés teniendo un excelente día.",
  "{saludo}, {nombre}. Un saludo cordial de parte de {negocio}.",
  "¡Hola {nombre}! 👋 Espero que tú y los tuyos estén muy bien.",
  "{saludo}, {nombre}. ¡Qué gusto saludarte!",
  "¡{saludo}, {nombre}! Te escribo con mucho cariño desde {negocio}.",
];

const BODIES = [
  "Te comparto el resumen de tu cuenta para que lo tengas a mano, sin ningún apuro.",
  "Solo paso a dejarte el estado de tu cuenta como recordatorio amistoso.",
  "Te envío el detalle actualizado de tu cuenta para que estés al tanto.",
  "Aquí te dejo tu estado de cuenta por si te sirve para organizarte.",
  "Te comparto cómo va tu cuenta con nosotros, para que lleves el control.",
  "Te dejo por aquí el resumen de tu cuenta; cuando te quede cómodo lo revisas.",
];

const CLOSINGS = [
  "Cualquier duda, con gusto te atiendo. ¡Gracias por tu confianza! 🙏",
  "Cuando puedas, me avisas. ¡Muchas gracias por preferirnos!",
  "Quedo atento a cualquier consulta. ¡Feliz día! ☀️",
  "Gracias por seguir confiando en nosotros. ¡Un abrazo!",
  "Si necesitas algo más, aquí estamos para servirte. 😊",
  "Mil gracias por tu apoyo de siempre. ¡Bendiciones!",
];

const PAID_OPENINGS = [
  "¡Muchas gracias, {nombre}! 🙌 Recibimos tu pago y tu cuenta quedó totalmente saldada.",
  "{saludo}, {nombre} 😊 Te confirmo que tu cuenta está al día. ¡Gracias por tu puntualidad!",
  "¡Hola {nombre}! ✅ Tu pago fue registrado y no tienes saldo pendiente. ¡Gracias!",
  "{saludo}, {nombre}. ¡Cuenta cerrada! Gracias por cumplir, es un gusto atenderte.",
];

const PAID_CLOSINGS = [
  "Aquí estamos para lo que necesites. ¡Gracias por preferir {negocio}! 🙏",
  "Fue un placer atenderte. ¡Te esperamos pronto!",
  "Gracias por tu confianza. ¡Que tengas un excelente día! ☀️",
  "¡Un abrazo y hasta la próxima!",
];

function pick<T>(list: T[], avoid?: T): T {
  const options = list.length > 1 && avoid !== undefined ? list.filter((x) => x !== avoid) : list;
  return options[Math.floor(Math.random() * options.length)];
}

function fill(template: string, name: string, business: string): string {
  return template
    .replaceAll("{saludo}", timeGreeting())
    .replaceAll("{nombre}", firstName(name))
    .replaceAll("{negocio}", business);
}

export interface CordialText {
  companion: string;
  closing: string;
}

/**
 * Genera un saludo cálido y respetuoso (sin tono de reclamo).
 * Pasa el texto anterior en `previous` para obtener una variación distinta.
 */
export function generateCordial(mode: TemplateMode, clientName: string, businessName: string, previous?: CordialText): CordialText {
  if (mode === "paid") {
    return {
      companion: fill(pick(PAID_OPENINGS), clientName, businessName),
      closing: fill(pick(PAID_CLOSINGS), clientName, businessName),
    };
  }
  let companion = "";
  for (let i = 0; i < 5; i++) {
    companion = `${fill(pick(OPENINGS), clientName, businessName)} ${pick(BODIES)}`;
    if (companion !== previous?.companion) break;
  }
  return { companion, closing: fill(pick(CLOSINGS), clientName, businessName) };
}
