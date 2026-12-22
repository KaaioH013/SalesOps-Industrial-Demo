import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OpportunityDetail, OpportunityListRow } from "@/db/queries/opportunities";
import { OpportunityDetailView } from "@/features/opportunities/opportunity-detail";
import { PipelineBoard } from "@/features/pipeline/pipeline-board";

// A gravação nunca termina: o que aparece é o estado imediato da tela.
vi.mock("@/features/pipeline/actions", () => ({
  moveOpportunityStage: () => new Promise(() => undefined),
  updateOpportunityNextStep: () => new Promise(() => undefined),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}));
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

const opportunity = {
  id: "o", title: "Projeto", stage: "novo", priority: "medium", customer: { id: "c", name: "Cliente" },
  owner: null, estimatedValueCents: 100_000, probability: 12, weightedValueCents: 12_000,
  expectedCloseAt: null, nextStep: "Ligar", lossReason: null, daysInStage: 3, daysSinceActivity: 1, staleness: "ok",
} satisfies OpportunityListRow;
const button = (label: string) =>
  [...container.querySelectorAll("button")].find((item) => item.textContent === label);
const choose = async (stage: string) =>
  act(async () => {
    const select = container.querySelector("select")!;
    select.value = stage;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });

describe("mudança de estágio na tela", () => {
  it("o cartão mostra a probabilidade do novo estágio antes de o servidor responder", async () => {
    act(() => root.render(<PipelineBoard query="" rows={[opportunity]} />));
    expect(container.querySelector("article")?.textContent).toContain("12% ·");
    await choose("ganho");
    await act(async () => button("Confirmar")!.click());

    const card = container.querySelector("article")!;
    expect(card.textContent).toContain("100% ·");
    await act(async () => card.querySelector("button")!.click());
    const panel = container.querySelector("aside")!.textContent;
    expect(panel).toMatch(/Valor ponderado\s*R\$\s1\.000,00/);
    expect(panel).toContain("Nenhum próximo passo informado.");
  });

  it("negócio encerrado não oferece edição do próximo passo", () => {
    const show = (stage: string) =>
      act(() => root.render(
        <OpportunityDetailView
          canEdit
          opportunity={{
            ...opportunity, stage, timeline: [], stageChangedAt: new Date(), createdAt: new Date(),
          } as unknown as OpportunityDetail}
        />,
      ));
    show("negociacao");
    expect(button("Editar")).toBeDefined();
    for (const stage of ["ganho", "perdido"]) {
      show(stage);
      expect(button("Editar"), stage).toBeUndefined();
    }
  });
});
