import type { OpportunityStage } from "@/db/schema/enums";

/**
 * Probabilidade por estágio, em %. As faixas são premissas da demonstração,
 * não taxas de conversão medidas: crescem com o estágio, sem se sobrepor, e só
 * negócio encerrado tem 100% ou 0%.
 */
export const STAGE_PROBABILITY: Record<
  OpportunityStage,
  { min: number; typical: number; max: number }
> = {
  novo: { min: 5, typical: 10, max: 15 },
  qualificacao: { min: 16, typical: 25, max: 30 },
  diagnostico: { min: 31, typical: 40, max: 45 },
  proposta: { min: 46, typical: 55, max: 65 },
  negociacao: { min: 66, typical: 80, max: 95 },
  ganho: { min: 100, typical: 100, max: 100 },
  perdido: { min: 0, typical: 0, max: 0 },
};

export const isClosedStage = (stage: OpportunityStage) =>
  stage === "ganho" || stage === "perdido";

/**
 * O que muda na oportunidade ao entrar em um estágio: a probabilidade vai para
 * a do estágio, se a atual estiver fora da faixa, e negócio encerrado não tem
 * próximo passo.
 */
export function stageFields(
  stage: OpportunityStage,
  current: { probability: number; nextStep: string | null },
) {
  const { min, typical, max } = STAGE_PROBABILITY[stage];
  return {
    probability:
      current.probability >= min && current.probability <= max ? current.probability : typical,
    nextStep: isClosedStage(stage) ? null : current.nextStep,
  };
}
