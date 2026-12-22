import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CustomerDetail, type Customer360View } from "@/features/customers/customer-detail";
import { OpportunityForm } from "@/features/customers/opportunity-form";

vi.mock("@/lib/auth/auth", () => ({ auth: async () => null }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("probabilidade nas telas do cliente", () => {
  it("o formulário sugere e limita a probabilidade pelo estágio", () => {
    act(() => root.render(<OpportunityForm customerId="c" />));
    const probability = () => container.querySelector<HTMLInputElement>("[name=probability]")!;
    const choose = (stage: string) =>
      act(() => {
        const select = container.querySelector<HTMLSelectElement>("[name=stage]")!;
        select.value = stage;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    const shown = () => {
      const { value, min, max } = probability();
      return [Number(min), Number(value), Number(max)];
    };

    const open = [shown()];
    for (const stage of ["qualificacao", "diagnostico", "proposta", "negociacao"]) {
      choose(stage);
      open.push(shown());
    }
    let previousMax = 0;
    for (const [min, value, max] of open as Array<[number, number, number]>) {
      expect(min).toBeGreaterThan(previousMax);
      expect(value).toBeGreaterThanOrEqual(min);
      expect(value).toBeLessThanOrEqual(max);
      previousMax = max;
    }
    expect(previousMax).toBeLessThan(100);
    expect(container.querySelector("[name=nextStep]")).not.toBeNull();

    choose("ganho");
    expect(shown()).toEqual([100, 100, 100]);
    expect(container.querySelector("[name=nextStep]")).toBeNull();
    choose("perdido");
    expect(shown()).toEqual([0, 0, 0]);
  });

  it("a ficha do cliente mostra 0% na oportunidade perdida, como o pipeline", () => {
    const customer = {
      id: "c", tradeName: "Cliente", legalName: "Cliente", status: "active", size: "large",
      creditLimitCents: 0, contacts: [], notes: [], alerts: [], activities: [], orders: [], quotes: [],
      opportunities: [{ title: "Projeto", stage: "perdido", estimatedValueCents: 1, probability: 0 }],
    } as unknown as Customer360View;
    act(() => root.render(<CustomerDetail customer={customer} showMargin={false} />));
    const row = [...container.querySelectorAll("tr")].find((tr) => tr.textContent?.includes("Projeto"));
    expect(row?.textContent).toContain("0%");
  });
});
