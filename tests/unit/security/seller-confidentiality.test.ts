import { and, eq, ne } from "drizzle-orm";
import { NextRequest } from "next/server";
import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import CustomerDetailPage from "@/app/(dashboard)/customers/[id]/page";
import CustomersPage from "@/app/(dashboard)/customers/page";
import DashboardPage from "@/app/(dashboard)/dashboard/page";
import InsightsPage from "@/app/(dashboard)/insights/page";
import OpportunityDetailPage from "@/app/(dashboard)/opportunities/[id]/page";
import OrderDetailPage from "@/app/(dashboard)/orders/[id]/page";
import OrdersPage from "@/app/(dashboard)/orders/page";
import PipelinePage from "@/app/(dashboard)/pipeline/page";
import ProductDetailPage from "@/app/(dashboard)/products/[id]/page";
import ProductsPage from "@/app/(dashboard)/products/page";
import QuoteDetailPage from "@/app/(dashboard)/quotes/[id]/page";
import QuotesPage from "@/app/(dashboard)/quotes/page";
import ReportsPage from "@/app/(dashboard)/reports/page";
import SettingsPage from "@/app/(dashboard)/settings/page";
import { GET as exportReport } from "@/app/api/reports/export/route";
import { getCustomer360, listCustomers } from "@/db/queries/customers";
import { getDashboardMetrics } from "@/db/queries/dashboard";
import { getInsights } from "@/db/queries/insights";
import { getOpportunityDetail, listOpportunities } from "@/db/queries/opportunities";
import { getOrder, listOrders } from "@/db/queries/orders";
import { getProduct, listProducts } from "@/db/queries/products";
import { getQuote, listQuotes } from "@/db/queries/quotes";
import { listReportRows, REPORT_TYPES } from "@/db/queries/reports";
import { listSettingsTargets } from "@/db/queries/settings";
import { alerts, customers, opportunities, orders, products, quotes } from "@/db/schema";
import type { ProfileRole } from "@/db/schema/enums";
import { DEMO_ORGANIZATION_ID as organizationId, DEMO_USER_IDS } from "@/db/seed/constants";
import { seedFullDatabase } from "@/db/seed/full";
import { createCustomerActivity, createCustomerOpportunity } from "@/features/customers/actions";
import { moveOpportunityStage, updateOpportunityNextStep } from "@/features/pipeline/actions";
import { recalculateScores } from "@/features/scoring/recalculate";
import { recalculateOrganizationScores } from "@/features/scoring/recalculate-service";
import { deleteTargetAction, upsertTargetAction } from "@/features/settings/actions";

import { createTestDatabase } from "../../helpers/test-db";

const session = vi.hoisted(() => ({
  user: undefined as undefined | { id: string; role: string; organizationId: string; name: string },
}));
vi.mock("@/lib/auth/auth", () => ({ auth: async () => ({ user: session.user }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const SENSITIVE_KEY = /cost|margin|belowTarget/i;
const SENSITIVE_TEXT = /\b(margem|custos?)\b/i;

/**
 * Percorre a resposta inteira, inclusive as propriedades entregues aos
 * componentes, e lista todo campo de custo/margem que não esteja vazio.
 */
function sensitiveFields(value: unknown, path = "$", seen = new Set<unknown>()): string[] {
  if (value == null || typeof value !== "object" || value instanceof Date) return [];
  if (seen.has(value)) return [];
  seen.add(value);
  const source = isValidElement(value) ? (value.props as object) : value;
  return Object.entries(source).flatMap(([key, child]) => {
    const childPath = `${path}.${key}`;
    const empty = child == null || child === false || (Array.isArray(child) && child.length === 0);
    if (SENSITIVE_KEY.test(key) && !empty) return [childPath];
    return sensitiveFields(child, childPath, seen);
  });
}

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let own: Record<"customer" | "quote" | "order" | "opportunity", string>;
let foreign: typeof own;
let portfolio: Set<string>;
let productId: string;

function signIn(role: ProfileRole) {
  session.user = { id: DEMO_USER_IDS[role], role, organizationId, name: role };
}
const access = (role: ProfileRole) => ({ organizationId, role, userId: DEMO_USER_IDS[role] });

beforeAll(async () => {
  database = await createTestDatabase("seller-confidentiality");
  const { db } = database;
  await seedFullDatabase();
  await recalculateOrganizationScores(organizationId);

  const sellerId = DEMO_USER_IDS.seller;
  // Cliente do vendedor que tem alerta de margem: é o caso que vazava.
  const [marginAlert] = await db
    .select({ customerId: alerts.customerId })
    .from(alerts)
    .innerJoin(customers, eq(alerts.customerId, customers.id))
    .where(and(eq(alerts.type, "quote_margin"), eq(customers.sellerId, sellerId)))
    .limit(1);
  const pickIds = async (owner: "own" | "foreign") => {
    const match = owner === "own" ? eq : ne;
    const [customer] = await db.select().from(customers).where(match(customers.sellerId, sellerId)).limit(1);
    const [quote] = await db.select().from(quotes).where(match(quotes.ownerId, sellerId)).limit(1);
    const [order] = await db.select().from(orders).where(match(orders.ownerId, sellerId)).limit(1);
    const [opportunity] = await db.select().from(opportunities).where(match(opportunities.ownerId, sellerId)).limit(1);
    return {
      customer: owner === "own" ? marginAlert!.customerId! : customer!.id,
      quote: quote!.id,
      order: order!.id,
      opportunity: opportunity!.id,
    };
  };
  own = await pickIds("own");
  foreign = await pickIds("foreign");
  portfolio = new Set(
    (await db.select({ id: customers.id }).from(customers).where(eq(customers.sellerId, sellerId))).map((c) => c.id),
  );
  productId = (await db.select({ id: products.id }).from(products).limit(1))[0]!.id;
}, 60_000);
afterAll(() => database.cleanup());
beforeEach(() => signIn("seller"));

const queries: Array<[string, (role: ProfileRole) => Promise<unknown>]> = [
  ["dashboard", (role) => getDashboardMetrics(access(role))],
  ["lista de clientes", (role) => listCustomers({ ...access(role), pageSize: 100 })],
  ["detalhe do cliente", (role) => getCustomer360({ ...access(role), customerId: own.customer })],
  ["cotações", (role) => listQuotes({ ...access(role), pageSize: 100 })],
  ["detalhe da cotação", (role) => getQuote({ ...access(role), quoteId: own.quote })],
  ["pedidos", (role) => listOrders({ ...access(role), pageSize: 100 })],
  ["detalhe do pedido", (role) => getOrder({ ...access(role), orderId: own.order })],
  ["produtos", (role) => listProducts({ ...access(role), pageSize: 100 })],
  ["detalhe do produto", (role) => getProduct({ ...access(role), productId })],
  ["insights", (role) => getInsights(access(role))],
  ["metas", (role) => listSettingsTargets(access(role))],
  ["relatório de pedidos", (role) => listReportRows({ ...access(role), type: "orders" })],
  ["relatório de territórios", (role) => listReportRows({ ...access(role), type: "territories" })],
];
// Consultas sem nenhum campo financeiro restrito, nem para o administrador.
const neutralQueries: typeof queries = [
  ["pipeline", (role) => listOpportunities(access(role))],
  ["detalhe da oportunidade", (role) => getOpportunityDetail({ ...access(role), id: own.opportunity })],
  ["relatório de pipeline", (role) => listReportRows({ ...access(role), type: "pipeline" })],
  ["relatório de clientes", (role) => listReportRows({ ...access(role), type: "customers" })],
];

describe("consultas: vendedor não recebe custo nem margem", () => {
  it.each([...queries, ...neutralQueries])("%s", async (_name, query) => {
    const response = await query("seller");
    expect(response).toBeTruthy();
    expect(sensitiveFields(response)).toEqual([]);
    expect(JSON.stringify(response)).not.toMatch(SENSITIVE_TEXT);
  });

  // Garante que a varredura enxerga os campos quando eles existem.
  it.each(queries)("controle com administrador: %s", async (_name, query) => {
    const response = await query("admin");
    expect(
      sensitiveFields(response).length > 0 || SENSITIVE_TEXT.test(JSON.stringify(response)),
    ).toBe(true);
  });
});

describe("alertas comerciais", () => {
  it("vendedor vê follow-up pendente; margem só aparece para a gestão", async () => {
    const seller = await getDashboardMetrics(access("seller"));
    const admin = await getDashboardMetrics(access("admin"));
    expect(seller.alerts.some((alert) => /sem atividade/i.test(alert.title))).toBe(true);
    expect(admin.alerts.some((alert) => /margem em risco/i.test(alert.title))).toBe(true);
  });

  it("tipo de alerta desconhecido não chega ao vendedor", async () => {
    await database.db.insert(alerts).values({
      id: "alerta-tipo-novo",
      organizationId,
      type: "tipo_novo",
      severity: "warning",
      title: "Conteúdo restrito",
      description: "Conteúdo restrito",
      customerId: own.customer,
    });
    for (const [name, query] of queries) {
      expect(JSON.stringify(await query("seller")), name).not.toContain("Conteúdo restrito");
    }
  });
});

const search = (params: Record<string, string> = {}) => ({ searchParams: Promise.resolve(params) });
const route = (id: string) => ({ params: Promise.resolve({ id }) });

describe("páginas: propriedades entregues aos componentes", () => {
  const pages: Array<[string, () => Promise<unknown>]> = [
    ["dashboard", () => DashboardPage(search())],
    ["clientes", () => CustomersPage(search())],
    ["cliente", () => CustomerDetailPage(route(own.customer))],
    ["pipeline", () => PipelinePage(search())],
    ["oportunidade", () => OpportunityDetailPage(route(own.opportunity))],
    ["cotações", () => QuotesPage(search())],
    ["cotação", () => QuoteDetailPage(route(own.quote))],
    ["pedidos", () => OrdersPage(search())],
    ["pedido", () => OrderDetailPage(route(own.order))],
    ["produtos", () => ProductsPage(search())],
    ["produto", () => ProductDetailPage(route(productId))],
    ["insights", () => InsightsPage()],
    ["configurações", () => SettingsPage()],
    ...REPORT_TYPES.map((type): [string, () => Promise<unknown>] => [
      `relatório ${type}`,
      () => ReportsPage(search({ type })),
    ]),
  ];
  it.each(pages)("%s", async (_name, render) => {
    const element = await render();
    expect(isValidElement(element)).toBe(true);
    expect(sensitiveFields(element)).toEqual([]);
  });
});

describe("tela de insights", () => {
  const screen = async () => renderToStaticMarkup((await InsightsPage())!);

  it("vendedor não vê o bloco de margem, nem vazio", async () => {
    const html = await screen();
    expect(html).toContain("Oportunidades em risco");
    expect(html).not.toMatch(/margem/i);
  });

  it("gestão continua vendo o bloco", async () => {
    signIn("manager");
    expect(await screen()).toContain("Risco de margem");
  });
});

describe("exportação CSV", () => {
  const csv = async (query: string) => {
    const response = await exportReport(new NextRequest(`http://localhost/api/reports/export?${query}`));
    expect(response.status).toBe(200);
    return response.text();
  };

  it.each(REPORT_TYPES)("vendedor exporta %s sem custo nem margem", async (type) => {
    expect(await csv(`type=${type}`)).not.toMatch(SENSITIVE_TEXT);
  });

  it("ignora o vendedor informado na URL", async () => {
    const requested = await csv(`type=orders&sellerId=${DEMO_USER_IDS.manager}`);
    expect(requested).toBe(await csv("type=orders"));
    expect(requested).toContain("Sofia Vendedora");
    expect(requested).not.toContain("Marcos Gerente");
  });

  it("administrador continua recebendo custo e margem", async () => {
    signIn("admin");
    expect(await csv("type=orders")).toMatch(/Custo,Margem/);
  });
});

describe("vendedor não alcança a carteira de outro", () => {
  it("detalhes de registros alheios não existem para ele", async () => {
    const seller = access("seller");
    expect(await getCustomer360({ ...seller, customerId: foreign.customer })).toBeNull();
    expect(await getQuote({ ...seller, quoteId: foreign.quote })).toBeNull();
    expect(await getOrder({ ...seller, orderId: foreign.order })).toBeNull();
    expect(await getOpportunityDetail({ ...seller, id: foreign.opportunity })).toBeNull();
    await expect(CustomerDetailPage(route(foreign.customer))).rejects.toThrow(/NOT_FOUND|404/);
  });

  it("listas só trazem clientes da própria carteira", async () => {
    const seller = access("seller");
    const page = { ...seller, pageSize: 100 };
    const ids = [
      ...(await listCustomers(page)).data.map((row) => row.id),
      ...(await listQuotes(page)).data.map((row) => row.customer.id),
      ...(await listOrders(page)).data.map((row) => row.customer.id),
      ...(await listOpportunities(seller)).map((row) => row.customer.id),
      ...(await getDashboardMetrics({ ...seller, sellerId: DEMO_USER_IDS.manager })).customerPareto.map((row) => row.id),
    ];
    expect(ids.length).toBeGreaterThan(300);
    expect(ids.filter((id) => !portfolio.has(id))).toEqual([]);
  });

  it("ações de escrita em registros alheios são recusadas", async () => {
    await expect(
      createCustomerActivity({
        customerId: foreign.customer,
        type: "ligacao",
        status: "planned",
        subject: "Tentativa indevida",
        scheduledAt: new Date(),
      }),
    ).rejects.toThrow("Não encontrado");
    await expect(
      createCustomerOpportunity({
        customerId: foreign.customer,
        title: "Tentativa indevida",
        stage: "novo",
        estimatedValueCents: 100,
        probability: 10,
        priority: "medium",
      }),
    ).rejects.toThrow("Não encontrado");
    await expect(moveOpportunityStage({ id: foreign.opportunity, stage: "proposta" })).rejects.toThrow("Não encontrado");
    await expect(
      updateOpportunityNextStep({ id: foreign.opportunity, nextStep: "Tentativa indevida" }),
    ).rejects.toThrow("Não encontrado");
  });

  it("ações de gestão são recusadas ao vendedor", async () => {
    await expect(recalculateScores()).rejects.toThrow();
    await expect(upsertTargetAction({})).rejects.toThrow("Não autorizado");
    await expect(deleteTargetAction({ id: "qualquer" })).rejects.toThrow("Não autorizado");
  });
});
