import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { getDashboardMetrics } from "@/db/queries/dashboard";
import { seedFullDatabase } from "@/db/seed/full";
import { DEMO_ORGANIZATION_ID, DEMO_USER_IDS } from "@/db/seed/constants";
import { recalculateOrganizationScores } from "@/features/scoring/recalculate-service";

const directory=mkdtempSync(join(tmpdir(),"full-dashboard-v60-"));
const to=new Date("2026-12-22T12:00:00Z"), from=new Date("2026-01-01T00:00:00Z");
describe("full synthetic database dashboard",()=>{
 beforeAll(async()=>{
  process.env.TURSO_DATABASE_URL="file:"+join(directory,"test.db");
  await migrate(getDb(),{migrationsFolder:"./db/migrations"});
  await seedFullDatabase({referenceDate:to});
  await recalculateOrganizationScores(DEMO_ORGANIZATION_ID,to);
 },30000);
 afterAll(()=>rmSync(directory,{recursive:true,force:true}));
 it("passes acceptance in the actual DB query after scoring",async()=>{
  const scope={organizationId:DEMO_ORGANIZATION_ID,from,to};
  const admin=await getDashboardMetrics({...scope,role:"admin",userId:DEMO_USER_IDS.admin});
  expect(admin.revenue.attainmentBps).toBeGreaterThanOrEqual(8000);
  expect(admin.revenue.attainmentBps).toBeLessThanOrEqual(12000);
  expect(admin.margin!.attainmentBps).toBeGreaterThanOrEqual(8000);
  expect(admin.margin!.attainmentBps).toBeLessThanOrEqual(12000);
  expect(admin.atRiskCustomers).toBeLessThanOrEqual(350*.25);
  expect(admin.monthlySeries.slice(0,-1).every(m=>m.revenueCents>0)).toBe(true);
  const seller=await getDashboardMetrics({...scope,role:"seller",userId:DEMO_USER_IDS.seller});
  expect(seller.margin).toBeNull();
  expect(JSON.stringify(seller)).not.toMatch(/Margem em risco|Revisar descontos e custos/);
  expect(admin.alerts.some(a=>a.title.includes("Margem em risco"))).toBe(true);
  console.log("Synthetic acceptance:",{revenueBps:admin.revenue.attainmentBps,marginBps:admin.margin!.attainmentBps,atRisk:admin.atRiskCustomers,closedMonths:admin.monthlySeries.slice(0,-1).length});
 });
});
