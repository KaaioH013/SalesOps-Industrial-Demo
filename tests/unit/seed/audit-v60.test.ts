import { describe, expect, it } from "vitest";
import { generateFullSeedData } from "@/db/seed/full";
const referenceDate = new Date("2026-12-22T12:00:00Z");
const period = (d: Date) => d.toISOString().slice(0, 7);
describe("V6 synthetic seed acceptance", () => {
 const data = generateFullSeedData({ referenceDate });
 const eligible = data.orders.filter(o => o.status !== "cancelled");
 const from = new Date(Date.UTC(referenceDate.getUTCFullYear(),referenceDate.getUTCMonth()-11,1));
 const annual = eligible.filter(o => o.orderedAt >= from && o.orderedAt <= referenceDate);
 const annualTargets = data.targets.filter(t => t.period >= period(from) && t.period <= period(referenceDate));
 it("uses requested date and has revenue every closed month", () => {
   for(let i=1;i<=11;i++){
     const m=period(new Date(Date.UTC(referenceDate.getUTCFullYear(),referenceDate.getUTCMonth()-i,1)));
     expect(annual.some(o => period(o.orderedAt)===m)).toBe(true);
   }
   expect(data.orders.every(o => o.orderedAt<=referenceDate)).toBe(true);
   const later=generateFullSeedData({referenceDate:new Date("2027-02-15T12:00:00Z")});
   expect(later.orders.some(o => period(o.orderedAt)==="2027-02")).toBe(true);
 });
 it("plans monthly targets for every territory and achieves reasonable annual ratios", () => {
   for(const m of new Set(annualTargets.map(t=>t.period))) {
     expect(new Set(annualTargets.filter(t=>t.period===m).map(t=>t.territoryId)).size).toBe(data.territories.length);
   }
   const revenue=annual.reduce((n,o)=>n+(o.revenueCents??0),0);
   const margin=annual.reduce((n,o)=>n+(o.revenueCents??0)-(o.costCents??0),0);
   for(const ratio of [revenue/annualTargets.reduce((n,t)=>n+(t.revenueTargetCents??0),0),margin/annualTargets.reduce((n,t)=>n+(t.marginTargetCents??0),0)]) {
     expect(ratio).toBeGreaterThanOrEqual(.8);expect(ratio).toBeLessThanOrEqual(1.2);
   }
 });
 it("has no prospect orders, consistent territory and last purchase, and <=25% risk", () => {
   for(const c of data.customers){
     const orders=data.orders.filter(o=>o.customerId===c.id);
     if(c.status==="prospect")expect(orders).toHaveLength(0);
     expect(data.territories.find(t=>t.id===c.territoryId)?.states).toContain(c.state);
     const last=eligible.filter(o=>o.customerId===c.id).map(o=>o.orderedAt).sort((a,b)=>b.getTime()-a.getTime())[0]??null;
     expect(c.lastPurchaseAt??null).toEqual(last);
   }
   const risk=data.customers.filter(c=>!c.lastPurchaseAt||referenceDate.getTime()-c.lastPurchaseAt.getTime()>90*86400000);
   expect(risk.length/data.customers.length).toBeLessThanOrEqual(.25);
 });
});
