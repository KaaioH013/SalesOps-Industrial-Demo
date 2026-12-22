import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getCustomer360, listCustomers } from "@/db/queries/customers";
import { getDashboardMetrics } from "@/db/queries/dashboard";
import { listReportRows } from "@/db/queries/reports";
import { orders } from "@/db/schema";
import { DEMO_ORGANIZATION_ID as organizationId, DEMO_USER_IDS } from "@/db/seed/constants";
import { seedFullDatabase } from "@/db/seed/full";
import { computeFinancialSummary } from "@/features/customers/customer-detail";

import { createTestDatabase } from "../../helpers/test-db";

// O detalhe do cliente importa as Server Actions, que dependem do Auth.js.
vi.mock("@/lib/auth/auth", () => ({ auth: async () => null }));

const to = new Date("2026-12-22T12:00:00Z");
const from = new Date("2024-01-01T00:00:00Z"); // cobre os 24 meses gerados
const admin = { organizationId, role: "admin" as const, userId: DEMO_USER_IDS.admin };

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let validRevenue: number;
let validOrders: number;
let customerId: string;
let customerRevenue: number;

beforeAll(async () => {
  database = await createTestDatabase("revenue-consistency");
  await seedFullDatabase({ referenceDate: to });
  const all = await database.db.select().from(orders).where(eq(orders.organizationId, organizationId));
  const valid = all.filter((order) => order.status !== "cancelled");
  const sum = (rows: typeof all) => rows.reduce((total, order) => total + order.revenueCents, 0);
  expect(valid.length).toBeLessThan(all.length);
  validRevenue = sum(valid);
  validOrders = valid.length;
  customerId = all.find((order) => order.status === "cancelled")!.customerId;
  customerRevenue = sum(valid.filter((order) => order.customerId === customerId));
}, 60_000);
afterAll(() => database.cleanup());

// A mesma receita precisa aparecer em toda tela que a mostra.
describe("pedido cancelado não conta como receita", () => {
  it("dashboard e série mensal", async () => {
    const metrics = await getDashboardMetrics({ ...admin, from, to });
    expect(metrics.revenue.actualCents).toBe(validRevenue);
    expect(metrics.monthlySeries.reduce((total, month) => total + month.orders, 0)).toBe(validOrders);
  });

  it("lista de clientes", async () => {
    let total = 0;
    for (let page = 1; page <= 4; page += 1) {
      const result = await listCustomers({ ...admin, page, pageSize: 100 });
      total += result.data.reduce((sum, row) => sum + row.revenueCents, 0);
    }
    expect(total).toBe(validRevenue);
  });

  it("resumo do cliente", async () => {
    const customer = await getCustomer360({ ...admin, customerId });
    const summary = computeFinancialSummary(customer!, true);
    expect(summary.totalRevenueCents).toBe(customerRevenue);
    expect(summary.grossMarginBps).toBeGreaterThan(0);
  });

  it.each(["customers", "territories"] as const)("relatório %s", async (type) => {
    const report = await listReportRows({ ...admin, type, from, to, limit: 5_000 });
    const rows = report.rows as Array<{ revenueCents: number; orders: number }>;
    expect(rows.reduce((total, row) => total + row.revenueCents, 0)).toBe(validRevenue);
    expect(rows.reduce((total, row) => total + row.orders, 0)).toBe(validOrders);
  });
});

describe("meta comparada com o mesmo recorte da receita", () => {
  it("filtro por território usa só a meta do território", async () => {
    const all = await getDashboardMetrics({ ...admin, to });
    const one = await getDashboardMetrics({ ...admin, to, territoryId: "territory-full-01" });
    expect(one.revenue.targetCents).toBeGreaterThan(0);
    expect(one.revenue.targetCents).toBeLessThan(all.revenue.targetCents / 2);
  });

  it("filtro por segmento não compara com a meta de todos os segmentos", async () => {
    const metrics = await getDashboardMetrics({ ...admin, to, segment: "Siderurgia" });
    expect(metrics.revenue.actualCents).toBeGreaterThan(0);
    expect(metrics.revenue.attainmentBps).toBeNull();
    expect(metrics.margin?.attainmentBps).toBeNull();
  });
});
