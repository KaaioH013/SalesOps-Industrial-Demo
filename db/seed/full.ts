import { eq } from "drizzle-orm";

import { getDb } from "../client";
import {
  activities,
  contacts,
  customers,
  opportunities,
  orders,
  orderItems,
  organizations,
  organizationSettings,
  productFamilies,
  products,
  profiles,
  quoteItems,
  quotes,
  salesTerritories,
  targets,
  type ActivityStatus,
  type ActivityType,
  type CustomerSize,
  type CustomerStatus,
  type OpportunityPriority,
  type OpportunityStage,
  type OrderStatus,
  type QuoteStatus,
} from "../schema";
import { DEMO_ORGANIZATION_ID, DEMO_USER_IDS, SEED } from "./constants";
import { createDemoUsers } from "./demo-users";
import { defaultOrganizationSettings } from "./org-settings";
import { resolveSeedDate } from "./reference-date";

export const FULL_SEED_VOLUMES = {
  territories: 5,
  productFamilies: 12,
  products: 150,
  customers: 350,
  contacts: 600,
  orders: 2_500,
  orderItems: 5_000,
  quotes: 350,
  quoteItems: 700,
  opportunities: 250,
  activities: 700,
} as const;

export const SHOWCASE_IDS = {
  strategicCustomerAtRisk: "customer-full-strategic-risk",
  opportunityWithoutFollowUp: "opportunity-full-no-follow-up",
  lowMarginQuote: "quote-full-low-margin",
  highProbabilityWin: "opportunity-full-high-probability",
} as const;

type FullSeedOptions = {
  maxCustomers?: number;
  referenceDate?: Date;
};

const DAY_MS = 86_400_000;
/** Clientes inativos e o cliente estratégico em risco não compram há pelo menos isto. */
const LAPSED_MIN_DAYS = 190;

function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

function scaledVolume(target: number, customerCount: number, minimum = 1) {
  return Math.max(minimum, Math.ceil((target * customerCount) / FULL_SEED_VOLUMES.customers));
}

function pick<T>(values: readonly T[], random: () => number): T {
  return values[Math.floor(random() * values.length)]!;
}

export function generateFullSeedData(options: FullSeedOptions = {}) {
  const random = createRandom(SEED);
  const baseDate = resolveSeedDate(options.referenceDate);
  const dateFromBase = (days: number) => new Date(baseDate.getTime() + days * DAY_MS);
  const monthPeriod = (offset: number) =>
    new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + offset, 1))
      .toISOString().slice(0, 7);
  const customerCount = Math.min(
    FULL_SEED_VOLUMES.customers,
    Math.max(1, options.maxCustomers ?? FULL_SEED_VOLUMES.customers),
  );
  const contactCount = scaledVolume(FULL_SEED_VOLUMES.contacts, customerCount);
  const orderCount = scaledVolume(FULL_SEED_VOLUMES.orders, customerCount);
  const orderItemCount = orderCount * 2;
  const quoteCount = scaledVolume(FULL_SEED_VOLUMES.quotes, customerCount);
  const opportunityCount = scaledVolume(FULL_SEED_VOLUMES.opportunities, customerCount, 2);
  const activityCount = scaledVolume(FULL_SEED_VOLUMES.activities, customerCount);

  const territoryDefinitions = [
    ["Sudeste Industrial", "Sudeste", ["SP", "RJ", "MG", "ES"]],
    ["Sul Industrial", "Sul", ["PR", "SC", "RS"]],
    ["Centro-Oeste", "Centro-Oeste", ["GO", "MT", "MS", "DF"]],
    ["Nordeste", "Nordeste", ["BA", "PE", "CE", "MA", "RN"]],
    ["Norte", "Norte", ["AM", "PA", "RO", "TO"]],
  ] as const;
  const territories: (typeof salesTerritories.$inferInsert)[] = territoryDefinitions.map(
    ([name, region, states], index) => ({
      id: `territory-full-${String(index + 1).padStart(2, "0")}`,
      organizationId: DEMO_ORGANIZATION_ID,
      name,
      region,
      states: [...states],
      sellerId: index === 0 ? DEMO_USER_IDS.seller : DEMO_USER_IDS.manager,
    }),
  );

  const familyNames = [
    "Automação Industrial",
    "Motores Elétricos",
    "Segurança de Máquinas",
    "Acionamentos",
    "Instrumentação",
    "Painéis Elétricos",
    "Redes Industriais",
    "Sensores",
    "Pneumática",
    "Eficiência Energética",
    "Robótica",
    "Serviços Técnicos",
  ];
  const productFamilyRows: (typeof productFamilies.$inferInsert)[] = familyNames.map(
    (name, index) => ({
      id: `family-full-${String(index + 1).padStart(2, "0")}`,
      organizationId: DEMO_ORGANIZATION_ID,
      name,
      description: `Linha industrial de ${name.toLocaleLowerCase("pt-BR")}.`,
      targetMarginBps: 2_600 + (index % 5) * 300,
    }),
  );

  const productRows: (typeof products.$inferInsert)[] = Array.from(
    { length: FULL_SEED_VOLUMES.products },
    (_, index) => {
      const listPriceCents = 45_000 + Math.floor(random() * 2_000_000);
      const marginBps = 2_500 + Math.floor(random() * 2_001);
      return {
        id: `product-full-${String(index + 1).padStart(3, "0")}`,
        organizationId: DEMO_ORGANIZATION_ID,
        familyId: productFamilyRows[index % productFamilyRows.length]!.id,
        sku: `IND-${String(index + 1).padStart(4, "0")}`,
        description: `Componente industrial série ${String(index + 1).padStart(3, "0")}`,
        application: pick(["Processos contínuos", "Máquinas", "Manutenção", "Retrofit"], random),
        listPriceCents,
        standardCostCents: Math.round(listPriceCents * (1 - marginBps / 10_000)),
        stockQuantity: Math.floor(random() * 101),
        leadTimeDays: 2 + Math.floor(random() * 29),
        status: random() < 0.96 ? "active" : "inactive",
        targetMarginBps: marginBps,
      };
    },
  );

  const segments = [
    "Siderurgia",
    "Mineração",
    "Alimentos e bebidas",
    "Automotivo",
    "Química",
    "Papel e celulose",
  ];
  const cities = [
    ["São Paulo", "SP"],
    ["Campinas", "SP"],
    ["Belo Horizonte", "MG"],
    ["Curitiba", "PR"],
    ["Joinville", "SC"],
    ["Salvador", "BA"],
    ["Recife", "PE"],
    ["Goiânia", "GO"],
    ["Cuiabá", "MT"],
    ["Manaus", "AM"],
    ["Belém", "PA"],
  ] as const;
  const customerRows: (typeof customers.$inferInsert)[] = Array.from(
    { length: customerCount },
    (_, index) => {
      const territory = territories[index % territories.length]!;
      const [city, state] = pick(cities.filter(([, state]) => territory.states?.includes(state)), random);
      const lifecycle = Math.floor(index / territories.length) % 10;
      const id =
        index === 0
          ? SHOWCASE_IDS.strategicCustomerAtRisk
          : `customer-full-${String(index + 1).padStart(3, "0")}`;
      return {
        id,
        organizationId: DEMO_ORGANIZATION_ID,
        legalName:
          index === 0
            ? "Metalúrgica Estratégica Nacional S.A."
            : `Indústria Brasileira ${String(index + 1).padStart(3, "0")} Ltda.`,
        tradeName:
          index === 0
            ? "Metalúrgica Estratégica"
            : `Industrial ${String(index + 1).padStart(3, "0")}`,
        taxId: `42.${String(index).padStart(3, "0")}.${String(index * 7).padStart(3, "0")}/0001-${String(index % 100).padStart(2, "0")}`,
        segment: pick(segments, random),
        city,
        state,
        territoryId: territory.id,
        status: (index === 0
          ? "active"
          : lifecycle === 8 ? "prospect" : lifecycle === 9 ? "inactive" : "active") as CustomerStatus,
        size: (index === 0 ? "large" : pick(["small", "medium", "large"], random)) as CustomerSize,
        // O cadastro antecede cotações e oportunidades (até 90 dias) e pedidos.
        registeredAt: dateFromBase(
          index === 0 ? -1_490 : -90 - Math.floor(random() * 1_400),
        ),
        sellerId: index % 4 === 0 ? DEMO_USER_IDS.manager : DEMO_USER_IDS.seller,
        creditLimitCents: index === 0 ? 50_000_000 : 500_000 + Math.floor(random() * 20_000_000),
        lastPurchaseAt: null,
        notes:
          index === 0
            ? "Cliente estratégico com queda de frequência e risco de inatividade."
            : undefined,
      };
    },
  );

  const contactRows: (typeof contacts.$inferInsert)[] = Array.from(
    { length: contactCount },
    (_, index) => ({
      id: `contact-full-${String(index + 1).padStart(3, "0")}`,
      organizationId: DEMO_ORGANIZATION_ID,
      customerId: customerRows[index % customerRows.length]!.id,
      name: `Contato Industrial ${String(index + 1).padStart(3, "0")}`,
      title: pick(
        ["Gerente de Manutenção", "Comprador", "Engenheiro de Processos", "Diretor Industrial"],
        random,
      ),
      email: `contato${index + 1}@industria-demo.local`,
      phone: `+55 11 9${String(10_000_000 + index).slice(-8)}`,
      isDecisionMaker: index % 5 === 0,
      isInfluencer: index % 3 === 0,
    }),
  );

  const orderStatuses: readonly OrderStatus[] = [
    "pending",
    "confirmed",
    "in_production",
    "shipped",
    "delivered",
    "cancelled",
  ];
  // Model a 24-month sales history, with a recent non-cancelled order for
  // recurring accounts and older orders for inactive/strategic-risk accounts.
  // Prospects never enter the order pool.
  const purchasing = customerRows.filter(c => c.status !== "prospect");
  const recurring = purchasing.filter(c => c.status === "active" && c.id !== SHOWCASE_IDS.strategicCustomerAtRisk);
  const lapsed = new Set(purchasing.filter(c => !recurring.includes(c)));
  const lastPurchases = new Map<string, Date>();
  const orderRows: (typeof orders.$inferInsert)[] = [];
  const orderItemRows: (typeof orderItems.$inferInsert)[] = [];
  for (let index = 0; index < orderCount; index += 1) {
    let revenueCents = 0;
    let costCents = 0;
    const orderId = `order-full-${String(index + 1).padStart(4, "0")}`;
    for (let itemOffset = 0; itemOffset < 2; itemOffset += 1) {
      const itemIndex = index * 2 + itemOffset;
      const product = productRows[Math.floor(random() * productRows.length)]!;
      const quantity = 1 + Math.floor(random() * 8);
      const unitPriceCents = Math.round(product.listPriceCents * (0.9 + random() * 0.15));
      const totalCents = unitPriceCents * quantity;
      const itemCostCents = product.standardCostCents * quantity;
      revenueCents += totalCents;
      costCents += itemCostCents;
      orderItemRows.push({
        id: `order-item-full-${String(itemIndex + 1).padStart(5, "0")}`,
        organizationId: DEMO_ORGANIZATION_ID,
        orderId,
        productId: product.id,
        quantity,
        unitPriceCents,
        unitCostCents: product.standardCostCents,
        totalCents,
      });
    }
    let age = Math.floor((index * 730) / orderCount);
    let customer = recurring[index];
    if (!customer) {
      // Só compra quem já estava cadastrado na data do pedido.
      const placedAt = dateFromBase(-age);
      const pool = (age < LAPSED_MIN_DAYS ? recurring : purchasing).filter(
        (candidate) => candidate.registeredAt <= placedAt,
      );
      customer = pool.length > 0 ? pick(pool, random) : customerRows[0]!;
    }
    if (lapsed.has(customer)) age = Math.max(age, LAPSED_MIN_DAYS);
    const orderedAt = dateFromBase(-age);
    let status = pick(orderStatuses, random);
    // Orders are generated from newest to oldest: the most recent one of each
    // customer is valid, so lastPurchaseAt holds with or without cancelled rows.
    if (!lastPurchases.has(customer.id)) status = "delivered";
    if (age > 60 && status !== "cancelled") status = "delivered";
    if (status !== "cancelled") {
      const previous = lastPurchases.get(customer.id);
      if (!previous || orderedAt > previous) lastPurchases.set(customer.id, orderedAt);
    }
    orderRows.push({
      id: orderId,
      organizationId: DEMO_ORGANIZATION_ID,
      number: `PED-${String(index + 1).padStart(5, "0")}`,
      customerId: customer.id,
      ownerId: customer.sellerId,
      status,
      orderedAt,
      revenueCents,
      costCents,
      grossMarginBps: Math.round(((revenueCents - costCents) / revenueCents) * 10_000),
    });
  }

  for (const customer of customerRows) customer.lastPurchaseAt = lastPurchases.get(customer.id) ?? null;

  const quoteStatuses: readonly QuoteStatus[] = [
    "draft",
    "sent",
    "approved",
    "rejected",
    "expired",
    "won",
    "lost",
  ];
  const quoteRows: (typeof quotes.$inferInsert)[] = Array.from(
    { length: quoteCount },
    (_, index) => {
      const totalCents = 200_000 + Math.floor(random() * 20_000_000);
      const grossMarginBps = index === 0 ? 850 : 2_000 + Math.floor(random() * 2_501);
      const customer = customerRows[index % customerRows.length]!;
      const createdAt = dateFromBase(index === 0 ? -10 : -Math.floor(random() * 90));
      const validUntil = new Date(
        createdAt.getTime() + (30 + Math.floor(random() * 31)) * DAY_MS,
      );
      let status: QuoteStatus = index === 0 ? "sent" : pick(quoteStatuses, random);
      if (status === "won" && customer.status === "prospect") status = "approved";
      if (validUntil < baseDate) {
        if (status === "draft" || status === "sent") status = "expired";
      } else if (status === "expired") {
        status = "sent";
      }
      return {
        id:
          index === 0
            ? SHOWCASE_IDS.lowMarginQuote
            : `quote-full-${String(index + 1).padStart(3, "0")}`,
        organizationId: DEMO_ORGANIZATION_ID,
        number: `COT-${String(index + 1).padStart(4, "0")}`,
        customerId: customer.id,
        ownerId: customer.sellerId,
        createdAt,
        validUntil,
        status,
        discountBps: index === 0 ? 2_500 : Math.floor(random() * 1_501),
        totalCents,
        costCents: Math.round(totalCents * (1 - grossMarginBps / 10_000)),
        grossMarginBps,
      };
    },
  );
  const quoteItemRows: (typeof quoteItems.$inferInsert)[] = quoteRows.flatMap(
    (quote, quoteIndex) => {
      const totalCents = quote.totalCents ?? 0;
      const costCents = quote.costCents ?? 0;
      const firstTotal = Math.floor(totalCents / 2);
      const firstCost = Math.floor(costCents / 2);
      return [0, 1].map((itemOffset) => {
        const itemIndex = quoteIndex * 2 + itemOffset;
        const product =
          productRows[(quoteIndex * 2 + itemOffset) % productRows.length]!;
        return {
          id: `quote-item-full-${String(itemIndex + 1).padStart(5, "0")}`,
          organizationId: DEMO_ORGANIZATION_ID,
          quoteId: quote.id,
          productId: product.id,
          quantity: 1,
          unitPriceCents:
            itemOffset === 0 ? firstTotal : totalCents - firstTotal,
          unitCostCents:
            itemOffset === 0 ? firstCost : costCents - firstCost,
          discountBps: quote.discountBps ?? 0,
          totalCents:
            itemOffset === 0 ? firstTotal : totalCents - firstTotal,
        };
      });
    },
  );

  const stages: readonly OpportunityStage[] = [
    "novo",
    "qualificacao",
    "diagnostico",
    "proposta",
    "negociacao",
    "ganho",
    "perdido",
  ];
  const priorities: readonly OpportunityPriority[] = ["low", "medium", "high"];
  const opportunityRows: (typeof opportunities.$inferInsert)[] = Array.from(
    { length: opportunityCount },
    (_, index) => {
      const customer = customerRows[index % customerRows.length]!;
      let stage = index === 1 ? "negociacao" : pick(stages, random);
      if (stage === "ganho" && customer.status === "prospect") stage = "negociacao";
      const isClosed = stage === "ganho" || stage === "perdido";
      const createdDaysAgo = index === 0 ? 80 : Math.floor(random() * 90);
      const stageChangedAt = dateFromBase(-Math.floor(random() * (createdDaysAgo + 1)));
      const probability =
        index === 1
          ? 95
          : stage === "ganho"
            ? 100
            : stage === "perdido"
              ? 0
              : 10 + Math.floor(random() * 81);
      return {
        id:
          index === 0
            ? SHOWCASE_IDS.opportunityWithoutFollowUp
            : index === 1
              ? SHOWCASE_IDS.highProbabilityWin
              : `opportunity-full-${String(index + 1).padStart(3, "0")}`,
        organizationId: DEMO_ORGANIZATION_ID,
        customerId: customer.id,
        title:
          index === 0
            ? "Expansão sem follow-up agendado"
            : index === 1
              ? "Modernização com alta probabilidade"
              : `Projeto industrial ${String(index + 1).padStart(3, "0")}`,
        stage,
        source: pick(["Carteira", "Indicação", "Inbound", "Feira industrial"], random),
        estimatedValueCents: 500_000 + Math.floor(random() * 30_000_000),
        probability,
        expectedCloseAt: dateFromBase(20 - createdDaysAgo + Math.floor(random() * 150)),
        ownerId: customer.sellerId,
        productId: productRows[index % productRows.length]!.id,
        productFamilyId: productFamilyRows[index % productFamilyRows.length]!.id,
        priority: index < 2 ? "high" : pick(priorities, random),
        nextStep: index === 0 ? null : "Realizar próxima ação comercial planejada.",
        lastActivityAt: dateFromBase(
          index === 0 ? -45 : -Math.floor(random() * Math.min(20, createdDaysAgo + 1)),
        ),
        createdAt: dateFromBase(-createdDaysAgo),
        stageChangedAt,
        closedAt: isClosed ? stageChangedAt : undefined,
      };
    },
  );

  const activityTypes: readonly ActivityType[] = [
    "ligacao",
    "email",
    "visita",
    "reuniao",
    "follow_up",
  ];
  const activityStatuses: readonly ActivityStatus[] = ["planned", "completed", "cancelled"];
  const activityRows: (typeof activities.$inferInsert)[] = Array.from(
    { length: activityCount },
    (_, index) => {
      const opportunity = opportunityRows[1 + (index % Math.max(1, opportunityRows.length - 1))]!;
      const scheduledAt = dateFromBase(-90 + Math.floor(random() * 150));
      const drawnStatus = pick(activityStatuses, random);
      const status =
        drawnStatus === "completed" && scheduledAt > baseDate ? "planned" : drawnStatus;
      return {
        id: `activity-full-${String(index + 1).padStart(4, "0")}`,
        organizationId: DEMO_ORGANIZATION_ID,
        type: pick(activityTypes, random),
        status,
        subject: `Interação comercial ${String(index + 1).padStart(4, "0")}`,
        description: "Atividade sintética determinística para demonstração.",
        scheduledAt,
        completedAt: status === "completed" ? scheduledAt : undefined,
        ownerId: opportunity.ownerId!,
        customerId: opportunity.customerId,
        opportunityId: opportunity.id,
      };
    },
  );

  // Plan targets independently of realized orders: capacity × expected
  // orders per month × expected basket value × non-cancellation probability.
  // Basket assumptions are the generator's two items, mean 4.5 units, and
  // mean price multiplier 0.975. No target is derived from actual sales.
  const expectedItemRevenue = productRows.reduce((sum, p) => sum + p.listPriceCents * 0.975, 0) / productRows.length;
  const expectedItemCost = productRows.reduce((sum, p) => sum + p.standardCostCents, 0) / productRows.length;
  const expectedOrdersPerMonth = orderCount / 24 * (orderStatuses.length - 1) / orderStatuses.length;
  const targetRows: (typeof targets.$inferInsert)[] = [];
  for (let index = 0; index < 15; index += 1) {
    const period = monthPeriod(index - 11);
    for (const territory of territories) {
      for (const sellerId of [DEMO_USER_IDS.seller, DEMO_USER_IDS.manager]) {
        const accounts = purchasing.filter(c => c.territoryId === territory.id && c.sellerId === sellerId).length;
        if (!accounts) continue;
        const plannedOrders = expectedOrdersPerMonth * accounts / purchasing.length;
        targetRows.push({
          id: `target-full-${period}-${territory.id}-${sellerId}`,
          organizationId: DEMO_ORGANIZATION_ID,
          period,
          sellerId,
          territoryId: territory.id,
          revenueTargetCents: Math.round(plannedOrders * 2 * 4.5 * expectedItemRevenue),
          marginTargetCents: Math.round(plannedOrders * 2 * 4.5 * (expectedItemRevenue - expectedItemCost)),
          newCustomersTarget: 1,
          conversionTargetBps: 2500,
        });
      }
    }
  }

  if (orderItemRows.length !== orderItemCount) {
    throw new Error("Unexpected full seed order item count");
  }

  return {
    territories,
    productFamilies: productFamilyRows,
    products: productRows,
    customers: customerRows,
    contacts: contactRows,
    orders: orderRows,
    orderItems: orderItemRows,
    quotes: quoteRows,
    quoteItems: quoteItemRows,
    opportunities: opportunityRows,
    activities: activityRows,
    targets: targetRows,
  };
}

async function insertBatches<T>(values: readonly T[], insert: (batch: T[]) => Promise<unknown>) {
  const batchSize = 300;
  for (let index = 0; index < values.length; index += batchSize) {
    await insert(values.slice(index, index + batchSize));
  }
}

export async function seedFullDatabase(options: FullSeedOptions = {}) {
  const db = getDb();
  const demoUsers = await createDemoUsers();
  const data = generateFullSeedData(options);

  await db.transaction(async (tx) => {
    await tx.delete(activities).where(eq(activities.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(orderItems).where(eq(orderItems.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(orders).where(eq(orders.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(quoteItems).where(eq(quoteItems.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(quotes).where(eq(quotes.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(opportunities).where(eq(opportunities.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(targets).where(eq(targets.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(contacts).where(eq(contacts.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(customers).where(eq(customers.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(products).where(eq(products.organizationId, DEMO_ORGANIZATION_ID));
    await tx
      .delete(productFamilies)
      .where(eq(productFamilies.organizationId, DEMO_ORGANIZATION_ID));
    await tx
      .delete(salesTerritories)
      .where(eq(salesTerritories.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(profiles).where(eq(profiles.organizationId, DEMO_ORGANIZATION_ID));
    await tx
      .delete(organizationSettings)
      .where(eq(organizationSettings.organizationId, DEMO_ORGANIZATION_ID));
    await tx.delete(organizations).where(eq(organizations.id, DEMO_ORGANIZATION_ID));

    await tx.insert(organizations).values({
      id: DEMO_ORGANIZATION_ID,
      name: "Indústria Demo Brasil",
    });
    await tx
      .insert(organizationSettings)
      .values(defaultOrganizationSettings(DEMO_ORGANIZATION_ID));
    await tx.insert(profiles).values(demoUsers);
    await tx.insert(salesTerritories).values(data.territories);
    await tx.insert(productFamilies).values(data.productFamilies);
    await insertBatches(data.products, (batch) => tx.insert(products).values(batch));
    await insertBatches(data.customers, (batch) => tx.insert(customers).values(batch));
    await insertBatches(data.contacts, (batch) => tx.insert(contacts).values(batch));
    await insertBatches(data.quotes, (batch) => tx.insert(quotes).values(batch));
    await insertBatches(data.quoteItems, (batch) => tx.insert(quoteItems).values(batch));
    await insertBatches(data.opportunities, (batch) => tx.insert(opportunities).values(batch));
    await insertBatches(data.activities, (batch) => tx.insert(activities).values(batch));
    await insertBatches(data.orders, (batch) => tx.insert(orders).values(batch));
    await insertBatches(data.orderItems, (batch) => tx.insert(orderItems).values(batch));
    await tx.insert(targets).values(data.targets);
  });

  console.log(
    `Full deterministic seed ${SEED} applied: ${data.territories.length} territories, ${data.productFamilies.length} product families, ${data.products.length} products, ${data.customers.length} customers, ${data.contacts.length} contacts, ${data.orders.length} orders, ${data.orderItems.length} order items, ${data.quotes.length} quotes, ${data.quoteItems.length} quote items, ${data.opportunities.length} opportunities, ${data.activities.length} activities, ${data.targets.length} monthly targets`,
  );
  console.log("Showcase scenarios:");
  console.log(`- Strategic customer at risk: ${SHOWCASE_IDS.strategicCustomerAtRisk}`);
  console.log(`- Opportunity without follow-up: ${SHOWCASE_IDS.opportunityWithoutFollowUp}`);
  console.log(`- Low-margin quote: ${SHOWCASE_IDS.lowMarginQuote}`);
  console.log(`- High-probability win: ${SHOWCASE_IDS.highProbabilityWin}`);
}
