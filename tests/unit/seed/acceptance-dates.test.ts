import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDashboardMetrics } from "@/db/queries/dashboard";
import * as schema from "@/db/schema";
import { DEMO_ORGANIZATION_ID, DEMO_USER_IDS } from "@/db/seed/constants";
import { seedFullDatabase } from "@/db/seed/full";
import { recalculateOrganizationScores } from "@/features/scoring/recalculate-service";

import { createTestDatabase } from "../../helpers/test-db";

const DATES = [
  ["dia 1 de janeiro", "2026-01-01"],
  ["meio de janeiro", "2027-01-15"],
  ["fim de fevereiro", "2027-02-28"],
  ["29 de fevereiro", "2028-02-29"],
  ["dia 1 de junho", "2026-06-01"],
  ["meio do ano", "2026-07-15"],
  ["dia 31 de outubro", "2026-10-31"],
  ["data desta revisão", "2026-12-22"],
] as const;

const between = (value: number | null, min: number, max: number) => {
  expect(value).not.toBeNull();
  expect(value!).toBeGreaterThanOrEqual(min);
  expect(value!).toBeLessThanOrEqual(max);
};

let database: Awaited<ReturnType<typeof createTestDatabase>>;

beforeAll(async () => {
  database = await createTestDatabase("acceptance-dates");
});
afterAll(() => database.cleanup());

// Mesmo recorte da tela: 12 meses até a data de execução, lido pela consulta real.
describe.each(DATES)("base completa em %s (%s)", (_label, isoDate) => {
  const to = new Date(`${isoDate}T12:00:00Z`);
  const scope = { organizationId: DEMO_ORGANIZATION_ID, to };
  const admin = { ...scope, role: "admin" as const, userId: DEMO_USER_IDS.admin };

  async function loadRows() {
    const { db } = database;
    const [customers, orders, territories, quotes, opportunities, activities, targets] =
      await Promise.all([
        db.select().from(schema.customers),
        db.select().from(schema.orders),
        db.select().from(schema.salesTerritories),
        db.select().from(schema.quotes),
        db.select().from(schema.opportunities),
        db.select().from(schema.activities),
        db.select().from(schema.targets),
      ]);
    return { customers, orders, territories, quotes, opportunities, activities, targets };
  }
  let rows: Awaited<ReturnType<typeof loadRows>>;

  // Recarrega sobre a base anterior, já com scores: é o que acontece ao
  // atualizar uma demonstração existente.
  beforeAll(async () => {
    await seedFullDatabase({ referenceDate: to });
    await recalculateOrganizationScores(DEMO_ORGANIZATION_ID, to);
    rows = await loadRows();
  }, 60_000);

  it("receita e margem entre 80% e 120% da meta", async () => {
    const metrics = await getDashboardMetrics(admin);
    between(metrics.revenue.attainmentBps, 8_000, 12_000);
    between(metrics.margin!.attainmentBps, 8_000, 12_000);
  });

  it("todo mês do recorte tem meta para cada território", async () => {
    const { monthlySeries } = await getDashboardMetrics(admin);
    for (const { period } of monthlySeries) {
      const covered = new Set(
        rows.targets.filter((t) => t.period === period).map((t) => t.territoryId),
      );
      expect(covered.size, period).toBe(rows.territories.length);
    }
  });

  it("no máximo 25% dos clientes em risco", async () => {
    const metrics = await getDashboardMetrics(admin);
    expect(metrics.atRiskCustomers).toBeGreaterThan(0);
    expect(metrics.atRiskCustomers / rows.customers.length).toBeLessThanOrEqual(0.25);
  });

  it("nenhum mês encerrado com receita zero", async () => {
    const { monthlySeries } = await getDashboardMetrics(admin);
    expect(monthlySeries).toHaveLength(12);
    for (const month of monthlySeries.slice(0, -1)) {
      expect(month.revenueCents, month.period).toBeGreaterThan(0);
    }
  });

  it("última compra igual ao último pedido não cancelado", () => {
    for (const customer of rows.customers) {
      const last = rows.orders
        .filter((o) => o.customerId === customer.id && o.status !== "cancelled")
        .reduce<Date | null>((max, o) => (!max || o.orderedAt > max ? o.orderedAt : max), null);
      expect(customer.lastPurchaseAt, customer.id).toEqual(last);
    }
  });

  it("nenhum prospecto com pedido, cotação ganha ou oportunidade ganha", () => {
    const prospects = new Set(
      rows.customers.filter((c) => c.status === "prospect").map((c) => c.id),
    );
    expect(prospects.size).toBeGreaterThan(0);
    expect(rows.orders.filter((o) => prospects.has(o.customerId))).toEqual([]);
    expect(rows.quotes.filter((q) => prospects.has(q.customerId) && q.status === "won")).toEqual([]);
    expect(
      rows.opportunities.filter((o) => prospects.has(o.customerId) && o.stage === "ganho"),
    ).toEqual([]);
  });

  it("território coerente com o estado do cliente", () => {
    for (const customer of rows.customers) {
      const territory = rows.territories.find((t) => t.id === customer.territoryId);
      expect(territory?.states, customer.id).toContain(customer.state);
    }
  });

  it("datas em ordem possível", () => {
    const registeredAt = new Map(rows.customers.map((c) => [c.id, c.registeredAt]));
    const count = (list: unknown[]) => list.length;
    expect({
      pedidoNoFuturo: count(rows.orders.filter((o) => o.orderedAt > to)),
      pedidoAntigoAindaEmAndamento: count(
        rows.orders.filter(
          (o) =>
            o.status !== "delivered" &&
            o.status !== "cancelled" &&
            to.getTime() - o.orderedAt.getTime() > 61 * 86_400_000,
        ),
      ),
      pedidoAntesDoCadastro: count(
        rows.orders.filter((o) => o.orderedAt < registeredAt.get(o.customerId)!),
      ),
      cotacaoCriadaDepoisDaValidade: count(rows.quotes.filter((q) => q.createdAt > q.validUntil)),
      cotacaoNoFuturo: count(rows.quotes.filter((q) => q.createdAt > to)),
      oportunidadeNoFuturo: count(rows.opportunities.filter((o) => o.createdAt > to)),
      fechadaAntesDeCriada: count(
        rows.opportunities.filter((o) => o.closedAt && o.closedAt < o.createdAt),
      ),
      atividadeConcluidaNoFuturo: count(
        rows.activities.filter((a) => a.completedAt && a.completedAt > to),
      ),
    }).toEqual({
      pedidoNoFuturo: 0,
      pedidoAntigoAindaEmAndamento: 0,
      pedidoAntesDoCadastro: 0,
      cotacaoCriadaDepoisDaValidade: 0,
      cotacaoNoFuturo: 0,
      oportunidadeNoFuturo: 0,
      fechadaAntesDeCriada: 0,
      atividadeConcluidaNoFuturo: 0,
    });
  });

  it("documentos ficam com o vendedor responsável pelo cliente", () => {
    const sellerOf = new Map(rows.customers.map((c) => [c.id, c.sellerId]));
    for (const list of [rows.orders, rows.quotes, rows.opportunities, rows.activities]) {
      expect(list.filter((r) => r.ownerId !== sellerOf.get(r.customerId!))).toHaveLength(0);
    }
  });
});
