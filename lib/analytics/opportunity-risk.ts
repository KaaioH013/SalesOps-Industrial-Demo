import { differenceInDays } from "date-fns";
import { ATTENTION_DAYS, CRITICAL_DAYS } from "@/lib/analytics/alert-thresholds";
import { weightedPipelineValue } from "@/lib/analytics/pipeline";
import { brazilDaysBetween } from "@/lib/dates";

export { weightedPipelineValue as weightedValue };

export type StalenessLevel = "ok" | "attention" | "critical";

export function daysBetween(a: Date, b: Date): number {
  return differenceInDays(b, a);
}

export function daysInStage(stageEnteredAt: Date, now: Date = new Date()): number {
  return brazilDaysBetween(stageEnteredAt, now);
}

export function daysSinceActivity(
  lastActivityAt: Date,
  now: Date = new Date(),
): number {
  return brazilDaysBetween(lastActivityAt, now);
}

export function stalenessLevel(daysSinceActivityCount: number): StalenessLevel {
  if (daysSinceActivityCount >= CRITICAL_DAYS) {
    return "critical";
  }
  if (daysSinceActivityCount >= ATTENTION_DAYS) {
    return "attention";
  }
  return "ok";
}

/**
 * Tempo sem contato. `daysSinceActivity` é nulo quando não há atividade; nesse
 * caso `idleDays`, que define o risco, conta desde a criação da oportunidade.
 */
export function opportunityIdleTime(
  opportunity: { lastActivityAt: Date | null; createdAt: Date },
  now: Date,
): { daysSinceActivity: number | null; idleDays: number } {
  const { lastActivityAt, createdAt } = opportunity;
  const idleDays = Math.max(0, daysSinceActivity(lastActivityAt ?? createdAt, now));
  return { daysSinceActivity: lastActivityAt ? idleDays : null, idleDays };
}

/** Negócio encerrado não tem risco de inatividade (nulo). */
export function opportunityStaleness(isClosed: boolean, idleDays: number): StalenessLevel | null {
  return isClosed ? null : stalenessLevel(idleDays);
}

/** "hoje", "há 1 dia", "há 14 dias". */
export function daysAgo(days: number): string {
  if (days === 0) return "hoje";
  return `há ${days} ${days === 1 ? "dia" : "dias"}`;
}

export function buildStalenessExplanation(
  staleness: StalenessLevel | null,
  daysSinceActivityCount: number | null,
  daysInStageCount: number,
  idleDays: number,
): string {
  if (staleness == null) {
    return "Oportunidade encerrada: o risco de inatividade não se aplica.";
  }

  if (daysSinceActivityCount == null) {
    const created = `Nenhuma atividade registrada. A oportunidade foi criada ${daysAgo(idleDays)}`;
    if (staleness === "critical") {
      return `${created} (limite crítico: ${CRITICAL_DAYS} dias) e precisa de contato imediato para evitar perda.`;
    }
    if (staleness === "attention") {
      return `${created} (atenção a partir de ${ATTENTION_DAYS} dias): agende o primeiro contato em breve.`;
    }
    return `${created} e está em dia (atenção a partir de ${ATTENTION_DAYS} dias sem contato).`;
  }

  if (staleness === "critical") {
    return `Sem atividade há ${daysSinceActivityCount} dias (limite crítico: ${CRITICAL_DAYS} dias). A oportunidade está há ${daysInStageCount} dias no estágio atual e precisa de follow-up imediato para evitar perda.`;
  }

  if (staleness === "attention") {
    return `Sem atividade há ${daysSinceActivityCount} dias (atenção a partir de ${ATTENTION_DAYS} dias). Permanece há ${daysInStageCount} dias no estágio atual — agende contato em breve.`;
  }

  return `Atividade recente há ${daysSinceActivityCount} dias. A oportunidade está em dia, com ${daysInStageCount} dias no estágio atual.`;
}
