/** A calendar day in UTC, injected in tests or reproducible local captures. */
export function resolveSeedDate(reference?: Date) {
  const raw = reference ?? (process.env.DEMO_SEED_DATE
    ? new Date(process.env.DEMO_SEED_DATE + "T00:00:00Z")
    : new Date());
  if (Number.isNaN(raw.getTime())) throw new Error("Invalid DEMO_SEED_DATE (use YYYY-MM-DD)");
  return new Date(Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate()));
}
