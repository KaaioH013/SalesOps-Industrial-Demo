/**
 * O sistema guarda dois tipos de data:
 *
 * - data pura (pedido, validade, previsão de fechamento, última compra): só o
 *   dia, gravado à meia-noite UTC e lido em UTC;
 * - instante (atividade, criação, mudança de estágio): dia e hora, lido no
 *   horário do Brasil, seja qual for o fuso do servidor ou do navegador.
 */
export const BRAZIL_TIME_ZONE = "America/Sao_Paulo";
export const DAY_MS = 86_400_000;

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BRAZIL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const wallClockFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BRAZIL_TIME_ZONE,
  dateStyle: "short",
  timeStyle: "medium",
  hourCycle: "h23",
});

/** Dia do calendário brasileiro em que o instante ocorreu, como data pura. */
export function brazilDay(instant: Date): Date {
  return new Date(`${dayFormatter.format(instant)}T00:00:00Z`);
}

/** Dias de calendário entre dois instantes, no horário do Brasil. */
export function brazilDaysBetween(from: Date, to: Date): number {
  return Math.round((brazilDay(to).getTime() - brazilDay(from).getTime()) / DAY_MS);
}

/** Dias desde uma data pura, como a última compra, até o dia do Brasil em `now`. */
export function daysSincePureDate(date: Date, now: Date): number {
  return Math.max(0, Math.floor((brazilDay(now).getTime() - date.getTime()) / DAY_MS));
}

/** Converte "AAAA-MM-DDTHH:mm", como envia o datetime-local, em instante. */
export function parseBrazilDateTime(value: string): Date {
  const asUtc = new Date(`${value}Z`);
  if (Number.isNaN(asUtc.getTime())) return asUtc;
  const wallClock = new Date(`${wallClockFormatter.format(asUtc).replace(", ", "T")}Z`);
  return new Date(asUtc.getTime() + (asUtc.getTime() - wallClock.getTime()));
}
