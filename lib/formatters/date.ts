import { BRAZIL_TIME_ZONE } from "@/lib/dates";

const day = { day: "2-digit", month: "2-digit", year: "numeric" } as const;
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { ...day, timeZone: "UTC" });
const instantFormatter = new Intl.DateTimeFormat("pt-BR", { ...day, timeZone: BRAZIL_TIME_ZONE });

/** Data pura: pedido, validade, previsão de fechamento, última compra. */
export function formatDatePtBR(d: Date | string): string {
  return dateFormatter.format(new Date(d));
}

/** Dia de um instante com hora: atividade, criação, mudança de estágio. */
export function formatInstantPtBR(d: Date | string): string {
  return instantFormatter.format(new Date(d));
}
