import { z } from "zod";

import {
  activityStatuses,
  activityTypes,
  opportunityPriorities,
  opportunityStages,
} from "@/db/schema/enums";
import { isClosedStage, STAGE_PROBABILITY } from "@/lib/analytics/stage-probability";
import { parseBrazilDateTime } from "@/lib/dates";

const dateString = (parse: (value: string) => Date) =>
  z
    .string()
    .trim()
    .min(1, "Informe a data")
    .refine((value) => !Number.isNaN(parse(value).getTime()), "Data inválida")
    .transform(parse);

// O campo datetime-local não informa fuso: o horário digitado é o do Brasil.
const requiredInstant = z.union([z.date(), dateString(parseBrazilDateTime)]);

// O campo date envia só o dia, lido como meia-noite UTC.
const optionalDate = z
  .union([z.date(), dateString((value) => new Date(value)), z.literal("")])
  .optional()
  .transform((value) => (value === "" ? undefined : value));

const optionalText = z
  .string()
  .trim()
  .max(2_000, "Use no máximo 2.000 caracteres")
  .optional()
  .transform((value) => value || undefined);

export const createActivitySchema = z.object({
  customerId: z.string().trim().min(1, "Cliente é obrigatório"),
  type: z.enum(activityTypes),
  status: z.enum(activityStatuses).default("planned"),
  subject: z
    .string()
    .trim()
    .min(1, "Assunto é obrigatório")
    .max(200, "Use no máximo 200 caracteres"),
  description: optionalText,
  scheduledAt: requiredInstant,
});

export const createOpportunitySchema = z
  .object({
    customerId: z.string().trim().min(1, "Cliente é obrigatório"),
    title: z
      .string()
      .trim()
      .min(1, "Título é obrigatório")
      .max(200, "Use no máximo 200 caracteres"),
    stage: z.enum(opportunityStages).default("novo"),
    source: z
      .string()
      .trim()
      .max(100, "Use no máximo 100 caracteres")
      .optional()
      .transform((value) => value || undefined),
    estimatedValueCents: z
      .number()
      .int("Informe um valor válido")
      .min(0, "O valor não pode ser negativo"),
    probability: z
      .number()
      .int("Informe uma probabilidade válida")
      .min(0, "A probabilidade mínima é 0")
      .max(100, "A probabilidade máxima é 100"),
    expectedCloseAt: optionalDate,
    priority: z.enum(opportunityPriorities).default("medium"),
    nextStep: optionalText,
  })
  .superRefine(({ stage, probability }, context) => {
    const { min, max } = STAGE_PROBABILITY[stage];
    if (probability < min || probability > max) {
      context.addIssue({
        code: "custom",
        path: ["probability"],
        message:
          min === max
            ? `Neste estágio, a probabilidade é ${min}%`
            : `Neste estágio, use de ${min}% a ${max}%`,
      });
    }
  })
  .transform((data) => ({
    ...data,
    nextStep: isClosedStage(data.stage) ? undefined : data.nextStep,
  }));

export type CreateActivityInput = z.input<typeof createActivitySchema>;
export type CreateOpportunityInput = z.input<typeof createOpportunitySchema>;
