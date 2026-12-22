import { ATTENTION_DAYS, CRITICAL_DAYS } from "@/lib/analytics/alert-thresholds";
import { daysAgo } from "@/lib/analytics/opportunity-risk";

const oneDecimal = (bps: number) => (bps / 100).toFixed(1).replace(".", ",");

type GeneratedAlert = {
  type: "quote_margin" | "opportunity_staleness";
  severity: "warning" | "critical";
  title: string;
  description: string;
  recommendation: string;
  customerId: string | null;
  opportunityId: string | null;
};

export function buildQuoteMarginAlert(input: {
  quoteId: string;
  quoteNumber: string;
  grossMarginBps: number;
  targetMarginBps: number;
  customerId?: string;
}): GeneratedAlert | null {
  const gapBps = input.targetMarginBps - input.grossMarginBps;
  if (gapBps <= 0) return null;

  return {
    type: "quote_margin",
    severity: gapBps >= 1_000 ? "critical" : "warning",
    title: `Margem em risco na cotação ${input.quoteNumber}`,
    description: `Margem de ${oneDecimal(input.grossMarginBps)}%, ${oneDecimal(gapBps)} p.p. abaixo da meta.`,
    recommendation: `Revisar descontos e custos da cotação ${input.quoteNumber}.`,
    customerId: input.customerId ?? null,
    opportunityId: null,
  };
}

export function buildOpportunityStalenessAlert(input: {
  opportunityId: string;
  title: string;
  customerId: string;
  daysSinceActivity: number | null;
  /** Dias desde a última atividade ou, sem nenhuma, desde a criação. */
  idleDays: number;
}): GeneratedAlert | null {
  const days = input.idleDays;
  if (days < ATTENTION_DAYS) return null;

  return {
    type: "opportunity_staleness",
    severity: days >= CRITICAL_DAYS ? "critical" : "warning",
    title: `Oportunidade sem atividade: ${input.title}`,
    description:
      input.daysSinceActivity == null
        ? `Nenhuma atividade registrada; oportunidade criada ${daysAgo(days)}.`
        : `Sem atividade há ${days} dias.`,
    recommendation: "Definir próximo passo e realizar follow-up comercial.",
    customerId: input.customerId,
    opportunityId: input.opportunityId,
  };
}
