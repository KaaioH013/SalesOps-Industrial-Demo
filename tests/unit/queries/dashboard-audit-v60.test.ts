import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { seedFullDatabase } from "@/db/seed/full";
import { DEMO_ORGANIZATION_ID as organizationId, DEMO_USER_IDS } from "@/db/seed/constants";
import { alerts, customerScores, orders } from "@/db/schema";
import { getDashboardMetrics } from "@/db/queries/dashboard";
import { getCustomer360 } from "@/db/queries/customers";
import { eq } from "drizzle-orm";
const from=new Date("2026-01-01T00:00:00Z"), to=new Date("2026-12-22T12:00:00Z");
const scope={organizationId,from,to};
const customerId="customer-full-strategic-risk";
describe("V6 dashboard query and customer confidentiality", () => {
 const directory=mkdtempSync(join(tmpdir(),"dashboard-v60-"));
 afterAll(()=>rmSync(directory,{recursive:true,force:true}));
 beforeAll(async()=>{
  process.env.TURSO_DATABASE_URL="file:"+join(directory,"test.db");
  const db=getDb();
  await migrate(db,{migrationsFolder:"./db/migrations"});
  await seedFullDatabase({referenceDate:to,maxCustomers:10});
  await db.insert(alerts).values([
   {id:"margin-test",organizationId,type:"quote_margin",severity:"critical",title:"Margem confidencial",description:"Margem de 8.5%",recommendation:"Revisar custos",customerId:"customer-full-002"},
   {id:"safe-test",organizationId,type:"opportunity_staleness",severity:"warning",title:"Follow-up pendente",description:"Sem atividade recente",customerId:"customer-full-002"},
   {id:"unknown-test",organizationId,type:"unknown",severity:"warning",title:"Campo confidencial",description:"Margem interna",customerId:"customer-full-002"},
   {id:"customer-safe",organizationId,type:"opportunity_staleness",severity:"warning",title:"Follow-up estratégico",description:"Sem atividade recente",customerId}
  ]);
  await db.insert(customerScores).values({id:"score-test",organizationId,customerId,repurchaseScore:30,inactivityRiskScore:85,potentialScore:80,priorityScore:70,explanations:{},calculatedAt:to});
 });
 it("excludes cancelled orders from the actual revenue and series",async()=>{
  const r=await getDashboardMetrics({...scope,role:"admin",userId:DEMO_USER_IDS.admin});
  const all=await getDb().select().from(orders).where(eq(orders.organizationId,organizationId));
  const eligible=all.filter(o=>o.status!=="cancelled"&&o.orderedAt>=from&&o.orderedAt<=to);
  expect(r.revenue.actualCents).toBe(eligible.reduce((n,o)=>n+o.revenueCents,0));
  expect(r.monthlySeries.reduce((n,m)=>n+m.orders,0)).toBe(eligible.length);
 });
 it("seller response has no financial alerts, while manager sees them", async()=>{
  const seller=await getDashboardMetrics({...scope,role:"seller",userId:DEMO_USER_IDS.seller});
  const admin=await getDashboardMetrics({...scope,role:"admin",userId:DEMO_USER_IDS.admin});
  expect(seller.alerts.some(a=>a.id==="safe-test")).toBe(true);
  expect(JSON.stringify(seller)).not.toMatch(/Margem confidencial|Margem interna|8\.5%|Revisar custos/);
  expect(seller.margin).toBeNull();
  expect(seller.monthlySeries.every(m=>m.marginCents===null)).toBe(true);
  expect(admin.alerts.some(a=>a.id==="margin-test")).toBe(true);
 });
 it("customer detail retrieves scoped scores and alerts",async()=>{
  const c=await getCustomer360({organizationId,role:"admin",userId:DEMO_USER_IDS.admin,customerId});
  expect(c).toMatchObject({priorityScore:70,inactivityRiskScore:85,alerts:[expect.objectContaining({id:"customer-safe"})]});
 });
});
