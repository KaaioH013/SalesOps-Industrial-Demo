import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { CustomerDetail, type Customer360View } from "@/features/customers/customer-detail";

vi.mock("@/lib/auth/auth", () => ({ auth: async () => null }));

const customer = {
  id: "customer-1",
  tradeName: "Cliente Demo",
  legalName: "Cliente Demo Ltda.",
  segment: "Siderurgia",
  city: "Campinas",
  state: "SP",
  taxId: "00.000.000/0001-00",
  status: "active",
  size: "large",
  creditLimitCents: 0,
  lastPurchaseAt: null,
  seller: null,
  contacts: [],
  notes: [],
  opportunities: [],
  activities: [],
  orders: [],
  quotes: [],
  priorityScore: null,
  repurchaseScore: null,
  inactivityRiskScore: null,
  potentialScore: null,
  alerts: [
    { id: "a", title: "Alerta A", severity: "critical", status: "open" },
    { id: "b", title: "Alerta B", severity: "warning", status: "resolved" },
  ],
} as unknown as Customer360View;

describe("CustomerDetail", () => {
  it("mostra gravidade e situação dos alertas em português", () => {
    const text = renderToStaticMarkup(
      <CustomerDetail customer={customer} showMargin={false} />,
    ).replace(/<[^>]+>/g, " ");

    expect(text).toMatch(/Crítico\s+·\s+Em aberto/);
    expect(text).toMatch(/Atenção\s+·\s+Resolvido/);
    expect(text).not.toMatch(/\b(critical|warning|open|resolved)\b/);
  });
});
