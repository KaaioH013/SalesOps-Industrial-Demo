import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { aggregateDashboardRows } from "@/db/queries/dashboard";
import { resolveSeedDate } from "@/db/seed/reference-date";
import { reportExportFilename } from "@/lib/reports/export";
import { resolveReportPeriod } from "@/lib/reports/period";

// 31/12/2026 às 22:00 em São Paulo; em UTC já é janeiro.
const newYearsEveNight = new Date("2027-01-01T01:00:00Z");

describe("última noite do ano no Brasil", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: newYearsEveNight });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("o período ainda é o do mês e do ano correntes", () => {
    expect(resolveReportPeriod("ytd").from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(resolveReportPeriod("3m").from.toISOString()).toBe("2026-10-01T00:00:00.000Z");
  });

  it("a série mensal não abre o mês seguinte", () => {
    const { from, to } = resolveReportPeriod("3m");
    const { monthlySeries } = aggregateDashboardRows({
      role: "admin", from, to, orders: [], opportunities: [], customers: [], targets: [], alerts: [],
    });
    expect(monthlySeries.map((month) => month.period)).toEqual(["2026-10", "2026-11", "2026-12"]);
  });

  it("o arquivo exportado e a base sintética usam o dia de hoje", () => {
    expect(reportExportFilename("orders")).toBe("relatorio-orders-2026-12-31.csv");
    expect(resolveSeedDate().toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });
});
