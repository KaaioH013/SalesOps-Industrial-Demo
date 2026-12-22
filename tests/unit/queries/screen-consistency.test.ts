import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDashboardMetrics } from "@/db/queries/dashboard";
import { getInsights } from "@/db/queries/insights";
import { getOpportunityDetail, listOpportunities } from "@/db/queries/opportunities";
import { listQuotes } from "@/db/queries/quotes";
import { alerts, customerScores, forecastSnapshots, orders } from "@/db/schema";
import { DEMO_ORGANIZATION_ID as organizationId, DEMO_USER_IDS } from "@/db/seed/constants";
import { seedFullDatabase } from "@/db/seed/full";
import { recalculateOrganizationScores } from "@/features/scoring/recalculate-service";

import { createTestDatabase } from "../../helpers/test-db";

const to = new Date("2026-12-22T12:00:00Z");
const admin = { organizationId, role: "admin" as const, userId: DEMO_USER_IDS.admin };
const seller = { organizationId, role: "seller" as const, userId: DEMO_USER_IDS.seller };

let database: Awaited<ReturnType<typeof createTestDatabase>>;

beforeAll(async () => {
  database = await createTestDatabase("screen-consistency");
  await seedFullDatabase({ referenceDate: to });
  await recalculateOrganizationScores(organizationId, to);
}, 60_000);
afterAll(() => database.cleanup());

describe("alertas", () => {
  it("alerta de margem e tela de cotações usam a mesma meta", async () => {
    const pages = await Promise.all(
      [1, 2, 3, 4].map((page) => listQuotes({ ...admin, page, pageSize: 100 })),
    );
    const belowTarget = pages
      .flatMap((page) => page.data)
      .filter((q) => q.belowTarget && ["draft", "sent", "approved"].includes(q.status))
      .map((q) => q.number);
    const alerted = (await database.db.select().from(alerts).where(eq(alerts.type, "quote_margin")))
      .map((alert) => alert.title.replace("Margem em risco na cotação ", ""));
    expect(belowTarget.length).toBeGreaterThan(0);
    expect(alerted.sort()).toEqual(belowTarget.sort());
  });

  it("vendedor não recebe alerta sem cliente vinculado; a gestão recebe", async () => {
    const id = "alerta-sem-cliente";
    await database.db.insert(alerts).values({
      id,
      organizationId,
      type: "opportunity_staleness",
      severity: "warning",
      title: "Alerta geral da operação",
      description: "Sem cliente nem oportunidade.",
      // O mais recente: Insights mostra só os cinco primeiros.
      createdAt: new Date(to.getTime() + 60_000),
    });
    const screens = {
      dashboard: async (scope: typeof admin | typeof seller) =>
        (await getDashboardMetrics({ ...scope, to })).alerts,
      insights: async (scope: typeof admin | typeof seller) =>
        (await getInsights(scope)).opportunityRisk,
    };
    for (const [screen, read] of Object.entries(screens)) {
      const ids = async (scope: typeof admin | typeof seller) =>
        (await read(scope)).map((item) => item.id);
      expect(await ids(admin), screen).toContain(id);
      expect(await ids(seller), screen).not.toContain(id);
    }
    await database.db.delete(alerts).where(eq(alerts.id, id));
  });
});

describe("oportunidade encerrada", () => {
  it("não aparece com risco de inatividade", async () => {
    const rows = await listOpportunities(admin);
    const isClosed = (stage: string) => stage === "ganho" || stage === "perdido";
    const closed = rows.filter((row) => isClosed(row.stage));
    expect(closed.length).toBeGreaterThan(0);
    expect(closed.filter((row) => row.staleness !== null)).toEqual([]);
    expect(rows.filter((row) => !isClosed(row.stage) && row.staleness === null)).toEqual([]);

    const detail = await getOpportunityDetail({ ...admin, id: closed[0]!.id });
    expect(detail?.staleness).toBeNull();
    expect(detail?.riskExplanation).not.toMatch(/follow-up|evitar perda/);
  });
});

describe("pedido cancelado", () => {
  // Apagar os cancelados não pode mudar nenhum score nem a previsão.
  it("não entra no cálculo de scores nem na previsão", async () => {
    const calculate = async () => {
      await database.db.delete(forecastSnapshots);
      await recalculateOrganizationScores(organizationId, to);
      const scores = await database.db.select().from(customerScores);
      const [forecast] = await database.db.select().from(forecastSnapshots);
      return {
        forecastCents: forecast!.forecastCents,
        scores: scores
          .map(({ customerId, repurchaseScore, inactivityRiskScore, potentialScore, priorityScore }) =>
            [customerId, repurchaseScore, inactivityRiskScore, potentialScore, priorityScore].join("/"))
          .sort(),
      };
    };
    const withCancelled = await calculate();
    const removed = await database.db
      .delete(orders)
      .where(and(eq(orders.organizationId, organizationId), eq(orders.status, "cancelled")))
      .returning({ id: orders.id });
    expect(removed.length).toBeGreaterThan(0);
    expect(await calculate()).toEqual(withCancelled);
  });
});
