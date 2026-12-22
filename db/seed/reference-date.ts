import { brazilDay } from "../../lib/dates";

/**
 * Dia-base da carga, como data pura: hoje no Brasil, `DEMO_SEED_DATE`
 * (AAAA-MM-DD) ou a data injetada pelos testes.
 */
export function resolveSeedDate(reference?: Date) {
  const fixed = process.env.DEMO_SEED_DATE;
  const raw = !reference && fixed ? new Date(`${fixed}T00:00:00Z`) : reference ?? new Date();
  if (Number.isNaN(raw.getTime())) throw new Error("Invalid DEMO_SEED_DATE (use YYYY-MM-DD)");
  return !reference && fixed ? raw : brazilDay(raw);
}
