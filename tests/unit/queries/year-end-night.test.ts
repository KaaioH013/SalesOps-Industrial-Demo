import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import DashboardPage from "@/app/(dashboard)/dashboard/page";
import { getDashboardMetrics, type DashboardMetrics } from "@/db/queries/dashboard";
import { listReportRows } from "@/db/queries/reports";
import { customers, customerScores, forecastSnapshots } from "@/db/schema";
import { DEMO_ORGANIZATION_ID as organizationId, DEMO_USER_IDS } from "@/db/seed/constants";
import { seedFullDatabase } from "@/db/seed/full";
import { DashboardWidgets } from "@/features/dashboard/dashboard-widgets";
import { recalculateOrganizationScores } from "@/features/scoring/recalculate-service";

import { createTestDatabase } from "../../helpers/test-db";

const admin = { organizationId, role: "admin" as const, userId: DEMO_USER_IDS.admin };
vi.mock("@/lib/auth/auth", () => ({
  auth: async () => ({ user: { id: admin.userId, role: admin.role, organizationId } }),
}));

// 31/12/2026 às 22:00 no Brasil; em UTC já é janeiro. Só o relógio é simulado:
// os temporizadores continuam reais para o banco funcionar.
const newYearsEveNight = new Date("2027-01-01T01:00:00Z");
const months2026 = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);

let database: Awaited<ReturnType<typeof createTestDatabase>>;

beforeAll(async () => {
  vi.useFakeTimers({ now: newYearsEveNight, toFake: ["Date"] });
  database = await createTestDatabase("year-end-night");
  await seedFullDatabase({ maxCustomers: 10 });
}, 60_000);
afterAll(() => {
  vi.useRealTimers();
  database.cleanup();
});

/** Métricas que a página entrega ao componente do dashboard. */
async function pageMonths(period?: string) {
  const page = (await DashboardPage({ searchParams: Promise.resolve({ period }) }))!;
  const children = page.props.children as Array<React.ReactElement<{ metrics: DashboardMetrics }>>;
  const widgets = children.find((child) => child.type === DashboardWidgets)!;
  return widgets.props.metrics.monthlySeries.map((month) => month.period);
}

describe("última noite do ano no Brasil, com o banco", () => {
  it("a página do dashboard abre os períodos no mês e no ano correntes", async () => {
    expect(await pageMonths("ytd")).toEqual(months2026);
    expect(await pageMonths("3m")).toEqual(months2026.slice(-3));
    expect(await pageMonths()).toEqual(months2026);
  });

  it("a consulta do dashboard sem período traz os 12 meses do ano", async () => {
    const { monthlySeries } = await getDashboardMetrics(admin);
    expect(monthlySeries.map((month) => month.period)).toEqual(months2026);
  });

  it("o relatório sem período inclui os pedidos de janeiro", async () => {
    const monthsOf = (rows: Array<{ orderedAt: Date }>) =>
      [...new Set(rows.map((row) => row.orderedAt.toISOString().slice(0, 7)))].sort();
    const report = await listReportRows({ ...admin, type: "orders", limit: 100 });
    if (report.type !== "orders") throw new Error("Relatório inesperado");
    expect(report.rows).toHaveLength(report.total);
    expect(monthsOf(report.rows)).toEqual(months2026);
  });

  it("a previsão é de janeiro e os scores contam os dias até 31/12", async () => {
    const result = await recalculateOrganizationScores(organizationId);
    expect(result.forecastPeriod).toBe("2027-01");
    const [forecast] = await database.db.select().from(forecastSnapshots);
    expect(forecast!.period).toBe("2027-01");

    const lastPurchases = new Map(
      (await database.db.select().from(customers)).map((c) => [c.id, c.lastPurchaseAt]),
    );
    const purchased = (await database.db.select().from(customerScores)).filter((score) =>
      lastPurchases.get(score.customerId));
    expect(purchased.length).toBeGreaterThan(0);
    for (const { customerId, explanations } of purchased) {
      const last = lastPurchases.get(customerId)!;
      expect(explanations.daysSinceLastPurchase, customerId).toBe(
        (Date.UTC(2026, 11, 31) - last.getTime()) / 86_400_000,
      );
    }
  });
});
