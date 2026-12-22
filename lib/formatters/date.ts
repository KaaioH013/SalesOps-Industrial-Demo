// UTC fixo: é o mesmo fuso do agrupamento mensal do dashboard e evita que o
// servidor (UTC) e o navegador (Brasil) mostrem dias diferentes.
const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

export function formatDatePtBR(d: Date | string): string {
  return dateFormatter.format(new Date(d));
}
