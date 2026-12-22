import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDashboardMetrics } from "@/db/queries/dashboard";
import { listOrders } from "@/db/queries/orders";
import { listQuotes } from "@/db/queries/quotes";
import * as schema from "@/db/schema";
import { DEMO_ORGANIZATION_ID, DEMO_USER_IDS } from "@/db/seed/constants";
import { seedFullDatabase } from "@/db/seed/full";
import { recalculateOrganizationScores } from "@/features/scoring/recalculate-service";
import { brazilDay, brazilDaysBetween, DAY_MS } from "@/lib/dates";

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
    const [customers, orders, territories, quotes, opportunities, activities, targets, alerts, orderItems, quoteItems, products] =
      await Promise.all([
        db.select().from(schema.customers),
        db.select().from(schema.orders),
        db.select().from(schema.salesTerritories),
        db.select().from(schema.quotes),
        db.select().from(schema.opportunities),
        db.select().from(schema.activities),
        db.select().from(schema.targets),
        db.select().from(schema.alerts),
        db.select().from(schema.orderItems),
        db.select().from(schema.quoteItems),
        db.select().from(schema.products),
      ]);
    return { customers, orders, territories, quotes, opportunities, activities, targets, alerts, orderItems, quoteItems, products };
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

  it("pedidos em cada status, compatíveis com a idade", () => {
    const ageInDays = (order: { orderedAt: Date }) =>
      Math.floor((to.getTime() - order.orderedAt.getTime()) / DAY_MS);
    for (const status of schema.orderStatuses) {
      const amount = rows.orders.filter((order) => order.status === status).length;
      expect(amount, status).toBeGreaterThanOrEqual(5);
    }
    const today = rows.orders.filter((order) => ageInDays(order) === 0);
    expect(today.length).toBeGreaterThan(0);
    expect(today.filter((order) => ["shipped", "delivered"].includes(order.status))).toEqual([]);
    // O maior prazo do catálogo é de 30 dias.
    const old = rows.orders.filter((order) => ageInDays(order) > 40);
    expect(old.filter((order) => !["delivered", "cancelled"].includes(order.status))).toEqual([]);
  });

  it("pedidos e cotações numerados na ordem em que foram criados", async () => {
    const inOrder = (list: Array<{ number: string; at: Date }>) =>
      list
        .sort((left, right) => left.number.localeCompare(right.number))
        .filter((row, index) => index > 0 && row.at < list[index - 1]!.at);
    expect(inOrder(rows.orders.map((o) => ({ number: o.number, at: o.orderedAt })))).toEqual([]);
    expect(inOrder(rows.quotes.map((q) => ({ number: q.number, at: q.createdAt })))).toEqual([]);

    // Nas listas, do mais novo para o mais antigo, inclusive no mesmo dia.
    for (const list of [listOrders, listQuotes]) {
      const numbers = (await list({ ...admin, pageSize: 100 })).data.map((row) => row.number);
      expect(numbers).toEqual([...numbers].sort().reverse());
    }
  });

  it("oportunidade, atividades e alertas contam a mesma história", () => {
    const problems = {
      ultimaAtividadeDiferenteDaLinhaDoTempo: 0,
      atividadeConcluidaAntesDaCriacao: 0,
      atividadeConcluidaDepoisDoFechamento: 0,
      atividadePlanejadaNoPassadoOuEmNegocioFechado: 0,
      alertaDesmentidoPelaLinhaDoTempo: 0,
      fechadaSemDataOuComProximoPasso: 0,
      perdaSemMotivo: 0,
    };
    const alertDays = new Map(
      rows.alerts
        .filter((alert) => alert.type === "opportunity_staleness")
        .map((alert) => [alert.opportunityId, Number(/há (\d+) dias/.exec(alert.description)?.[1])]),
    );
    expect(alertDays.size).toBeGreaterThan(0);

    for (const opportunity of rows.opportunities) {
      const timeline = rows.activities.filter((a) => a.opportunityId === opportunity.id);
      const completed = timeline.filter((a) => a.status === "completed");
      const planned = timeline.filter((a) => a.status === "planned");
      const last = completed.reduce<Date | null>(
        (max, a) => (!max || a.completedAt! > max ? a.completedAt : max), null);
      const closed = ["ganho", "perdido"].includes(opportunity.stage);

      if (last?.getTime() !== opportunity.lastActivityAt?.getTime()) {
        problems.ultimaAtividadeDiferenteDaLinhaDoTempo += 1;
      }
      if (completed.some((a) => a.completedAt! < opportunity.createdAt)) {
        problems.atividadeConcluidaAntesDaCriacao += 1;
      }
      if (closed && completed.some((a) => a.completedAt! > opportunity.closedAt!)) {
        problems.atividadeConcluidaDepoisDoFechamento += 1;
      }
      if (planned.some((a) => closed || a.scheduledAt <= to)) {
        problems.atividadePlanejadaNoPassadoOuEmNegocioFechado += 1;
      }
      const days = alertDays.get(opportunity.id);
      if (days !== undefined && (closed || !last || brazilDaysBetween(last, to) !== days)) {
        problems.alertaDesmentidoPelaLinhaDoTempo += 1;
      }
      if (closed !== Boolean(opportunity.closedAt) || (closed && opportunity.nextStep)) {
        problems.fechadaSemDataOuComProximoPasso += 1;
      }
      if (opportunity.stage === "perdido" && !opportunity.lossReason) problems.perdaSemMotivo += 1;
    }
    expect(problems).toEqual(Object.fromEntries(Object.keys(problems).map((key) => [key, 0])));
  });

  it("probabilidade cresce com o estágio e varia dentro dele", () => {
    const probabilities = (stage: string) =>
      rows.opportunities.filter((o) => o.stage === stage).map((o) => o.probability);
    let previousMax = 0;
    for (const stage of ["novo", "qualificacao", "diagnostico", "proposta", "negociacao"]) {
      const values = probabilities(stage);
      expect(new Set(values).size, stage).toBeGreaterThanOrEqual(5);
      expect(Math.min(...values), stage).toBeGreaterThan(previousMax);
      previousMax = Math.max(...values);
    }
    expect(previousMax).toBeLessThan(100);
    expect(new Set(probabilities("ganho"))).toEqual(new Set([100]));
    expect(new Set(probabilities("perdido"))).toEqual(new Set([0]));
  });

  it("negócio ganho tem pedido do mesmo cliente e do mesmo valor", () => {
    const valid = rows.orders.filter((order) => order.status !== "cancelled");
    const items = (list: Array<{ productId: string; quantity: number; totalCents: number }>) =>
      list.map((i) => `${i.productId}/${i.quantity}/${i.totalCents}`).sort();
    const wonQuotes = rows.quotes.filter((quote) => quote.status === "won");
    const wonOpportunities = rows.opportunities.filter((o) => o.stage === "ganho");
    expect(wonQuotes.length).toBeGreaterThan(0);
    expect(wonOpportunities.length).toBeGreaterThan(0);

    for (const quote of wonQuotes) {
      const order = valid.find((o) => o.quoteId === quote.id);
      expect(order, quote.id).toMatchObject({ customerId: quote.customerId, revenueCents: quote.totalCents });
      expect(brazilDaysBetween(quote.createdAt, order!.orderedAt), quote.id).toBeGreaterThanOrEqual(0);
      expect(items(rows.quoteItems.filter((i) => i.quoteId === quote.id))).toEqual(
        items(rows.orderItems.filter((i) => i.orderId === order!.id)),
      );
    }
    expect(valid.filter((order) => order.quoteId)).toHaveLength(wonQuotes.length);
    for (const opportunity of wonOpportunities) {
      const order = valid.find(
        (o) =>
          o.customerId === opportunity.customerId &&
          o.revenueCents === opportunity.estimatedValueCents &&
          o.orderedAt >= brazilDay(opportunity.closedAt!),
      );
      expect(order, opportunity.id).toBeDefined();
    }
  });

  it("cotação soma os itens e usa o preço do catálogo com desconto", () => {
    const products = new Map(rows.products.map((product) => [product.id, product]));
    for (const quote of rows.quotes) {
      const items = rows.quoteItems.filter((item) => item.quoteId === quote.id);
      expect(items.reduce((sum, item) => sum + item.totalCents, 0), quote.id).toBe(quote.totalCents);
      for (const item of items) {
        const ratio = item.unitPriceCents / products.get(item.productId)!.listPriceCents;
        between(ratio, 0.7, 1.06);
      }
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
