import { describe, expect, it } from "vitest";

import {
  createActivitySchema,
  createOpportunitySchema,
} from "@/lib/validations/crm";

describe("createActivitySchema", () => {
  it("normaliza uma atividade válida e aplica o status padrão", () => {
    const result = createActivitySchema.parse({
      customerId: "customer-1",
      type: "visita",
      subject: "  Visita técnica  ",
      scheduledAt: "2026-08-25T14:30",
    });

    expect(result).toMatchObject({
      customerId: "customer-1",
      type: "visita",
      status: "planned",
      subject: "Visita técnica",
    });
    expect(result.scheduledAt).toBeInstanceOf(Date);
  });

  it.each(["UTC", "America/Sao_Paulo", "Asia/Tokyo"])(
    "grava o horário digitado como horário do Brasil (processo em %s)",
    (timeZone) => {
      const previous = process.env.TZ;
      process.env.TZ = timeZone;
      try {
        const { scheduledAt } = createActivitySchema.parse({
          customerId: "customer-1",
          type: "ligacao",
          subject: "Ligação à noite",
          scheduledAt: "2026-12-28T22:00",
        });
        expect(scheduledAt.toISOString()).toBe("2026-12-29T01:00:00.000Z");
      } finally {
        if (previous === undefined) delete process.env.TZ;
        else process.env.TZ = previous;
      }
    },
  );

  it.each(["", "2026-13-01T10:00", "amanhã"])("recusa a data %j", (scheduledAt) => {
    expect(
      createActivitySchema.safeParse({
        customerId: "customer-1",
        type: "ligacao",
        subject: "Ligação",
        scheduledAt,
      }).success,
    ).toBe(false);
  });

  it("rejeita tipo inválido e assunto vazio", () => {
    expect(() =>
      createActivitySchema.parse({
        customerId: "customer-1",
        type: "mensagem",
        subject: " ",
        scheduledAt: "2026-08-25T14:30",
      }),
    ).toThrow();
  });
});

describe("createOpportunitySchema", () => {
  it("normaliza uma oportunidade válida e aplica padrões", () => {
    const result = createOpportunitySchema.parse({
      customerId: "customer-1",
      title: "  Retrofit da linha  ",
      estimatedValueCents: 150000,
      probability: 10,
      expectedCloseAt: "2026-10-01",
    });

    expect(result).toMatchObject({
      customerId: "customer-1",
      title: "Retrofit da linha",
      stage: "novo",
      estimatedValueCents: 150000,
      probability: 10,
      priority: "medium",
    });
    // Data pura: o dia escolhido, sem horário nem fuso.
    expect(result.expectedCloseAt?.toISOString()).toBe("2026-10-01T00:00:00.000Z");
  });

  it("rejeita probabilidade e valor fora dos limites", () => {
    expect(() =>
      createOpportunitySchema.parse({
        customerId: "customer-1",
        title: "Projeto",
        estimatedValueCents: -1,
        probability: 101,
      }),
    ).toThrow();
  });

  const parse = (stage: string, probability: number, nextStep?: string) =>
    createOpportunitySchema.safeParse({
      customerId: "customer-1",
      title: "Projeto",
      stage,
      estimatedValueCents: 1,
      probability,
      nextStep,
    });

  it.each([
    ["novo", 90],
    ["negociacao", 10],
    ["proposta", 100],
    ["diagnostico", 0],
    ["ganho", 60],
    ["perdido", 60],
  ])("recusa probabilidade incompatível com o estágio %s (%i%%)", (stage, probability) => {
    const result = parse(stage, probability);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["probability"]]);
  });

  it("negócio encerrado entra com 100% ou 0% e sem próximo passo", () => {
    expect(parse("ganho", 100, "Ligar amanhã").data).toMatchObject({ probability: 100, nextStep: undefined });
    expect(parse("perdido", 0, "Ligar amanhã").data).toMatchObject({ probability: 0, nextStep: undefined });
    expect(parse("proposta", 55, "Ligar amanhã").data?.nextStep).toBe("Ligar amanhã");
  });
});
