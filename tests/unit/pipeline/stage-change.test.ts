import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getOpportunityDetail, listOpportunities } from "@/db/queries/opportunities";
import { customers } from "@/db/schema";
import type { OpportunityStage } from "@/db/schema/enums";
import { DEMO_ORGANIZATION_ID as organizationId, DEMO_USER_IDS } from "@/db/seed/constants";
import { seedFullDatabase } from "@/db/seed/full";
import { createCustomerOpportunity } from "@/features/customers/actions";
import { moveOpportunityStage, updateOpportunityNextStep } from "@/features/pipeline/actions";

import { createTestDatabase } from "../../helpers/test-db";

const seller = { organizationId, role: "seller" as const, userId: DEMO_USER_IDS.seller };
vi.mock("@/lib/auth/auth", () => ({
  auth: async () => ({ user: { id: seller.userId, role: seller.role, organizationId } }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const OPEN: OpportunityStage[] = ["novo", "qualificacao", "diagnostico", "proposta", "negociacao"];

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let customerId: string;

beforeAll(async () => {
  database = await createTestDatabase("stage-change");
  await seedFullDatabase({ maxCustomers: 10 });
  const [customer] = await database.db
    .select()
    .from(customers)
    .where(eq(customers.sellerId, seller.userId))
    .limit(1);
  customerId = customer!.id;
}, 60_000);
afterAll(() => database.cleanup());

const create = async () =>
  (await createCustomerOpportunity({
    customerId,
    title: "Projeto do visitante",
    stage: "qualificacao",
    estimatedValueCents: 200_000,
    probability: 25,
    nextStep: "Ligar para o cliente",
  })).id;
const detail = async (id: string) => (await getOpportunityDetail({ ...seller, id }))!;

describe("mudança de estágio", () => {
  it.each([
    ["ganho", undefined, 100, 200_000],
    ["perdido", "Preço", 0, 0],
  ] as const)("%s encerra a probabilidade e o próximo passo", async (stage, lossReason, probability, weightedValueCents) => {
    const id = await create();
    await moveOpportunityStage({ id, stage, lossReason });

    const closed = { stage, probability, weightedValueCents, nextStep: null, staleness: null };
    expect(await detail(id)).toMatchObject({ ...closed, closedAt: expect.any(Date) });
    expect((await listOpportunities(seller)).find((row) => row.id === id)).toMatchObject(closed);
    // Encerrado, não volta a ter próximo passo.
    await expect(updateOpportunityNextStep({ id, nextStep: "Ligar" })).rejects.toThrow("encerrada");
    expect((await detail(id)).nextStep).toBeNull();
  });

  it.each(["ganho", "perdido"] as const)("reabrir depois de %s devolve a probabilidade do estágio", async (closedStage) => {
    const id = await create();
    let previous = 0;
    for (const stage of OPEN) {
      await moveOpportunityStage({ id, stage: closedStage, lossReason: "Preço" });
      await moveOpportunityStage({ id, stage });
      const reopened = await detail(id);
      expect(reopened).toMatchObject({ stage, closedAt: null, lossReason: null });
      expect(reopened.probability, stage).toBeGreaterThan(previous);
      previous = reopened.probability;
    }
    expect(previous).toBeLessThan(100);
    await updateOpportunityNextStep({ id, nextStep: "Retomar a negociação" });
    expect((await detail(id)).nextStep).toBe("Retomar a negociação");
  });

  it("entre estágios abertos, a probabilidade acompanha e o próximo passo fica", async () => {
    const id = await create();
    await moveOpportunityStage({ id, stage: "negociacao" });
    const moved = await detail(id);
    expect(moved.probability).toBeGreaterThanOrEqual(66);
    expect(moved.probability).toBeLessThan(100);
    expect(moved.nextStep).toBe("Ligar para o cliente");
  });
});
