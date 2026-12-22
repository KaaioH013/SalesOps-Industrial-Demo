import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { OpportunityDetail } from "@/db/queries/opportunities";
import { CustomerDetail, type Customer360View } from "@/features/customers/customer-detail";
import { OpportunityDetailView } from "@/features/opportunities/opportunity-detail";

vi.mock("@/lib/auth/auth", () => ({ auth: async () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

// 28/12/2026 às 22:00 no Brasil, já dia 29 em UTC.
const night = new Date("2026-12-29T01:00:00Z");
const pureDate = new Date("2026-12-22T00:00:00Z");
const text = (element: React.ReactElement) =>
  renderToStaticMarkup(element).replace(/<[^>]+>/g, " ");

describe("datas nas telas", () => {
  it("cliente: atividade no dia do Brasil; pedido e validade no dia gravado", () => {
    const customer = {
      id: "c", tradeName: "Cliente", legalName: "Cliente", status: "active", size: "large",
      creditLimitCents: 0, lastPurchaseAt: pureDate, contacts: [], notes: [], alerts: [],
      opportunities: [],
      activities: [{ subject: "Ligação", type: "ligacao", status: "planned", scheduledAt: night }],
      orders: [{ number: "PED-1", orderedAt: pureDate, status: "pending", revenueCents: 1 }],
      quotes: [{ number: "COT-1", createdAt: night, validUntil: pureDate, status: "sent", totalCents: 1 }],
    } as unknown as Customer360View;

    const screen = text(<CustomerDetail customer={customer} showMargin={false} />);
    expect(screen.match(/28\/12\/2026/g)).toHaveLength(2);
    expect(screen.match(/22\/12\/2026/g)).toHaveLength(3);
    expect(screen).not.toContain("29/12/2026");
  });

  it("oportunidade: linha do tempo e datas de registro no dia do Brasil", () => {
    const opportunity = {
      id: "o", title: "Projeto", stage: "perdido", staleness: "ok", customer: { id: "c", name: "Cliente" },
      estimatedValueCents: 1, weightedValueCents: 1, expectedCloseAt: pureDate,
      lastActivityAt: night, stageChangedAt: night, createdAt: night, closedAt: night,
      timeline: [{ kind: "activity", id: "a", subject: "Ligação", type: "ligacao", status: "completed", occurredAt: night }],
    } as unknown as OpportunityDetail;

    const screen = text(<OpportunityDetailView canEdit={false} opportunity={opportunity} />);
    expect(screen.match(/28\/12\/2026/g)).toHaveLength(5);
    expect(screen).toContain("22/12/2026");
    expect(screen).not.toContain("29/12/2026");
  });
});
