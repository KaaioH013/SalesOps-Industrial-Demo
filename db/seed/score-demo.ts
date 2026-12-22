import { recalculateOrganizationScores } from "@/features/scoring/recalculate-service";
import { DEMO_ORGANIZATION_ID } from "./constants";
import { resolveSeedDate } from "./reference-date";

async function main(){
  if (!process.env.TURSO_DATABASE_URL?.startsWith("file:")) {
    throw new Error("Demo scores may only be generated in a local synthetic database.");
  }
  // Meio-dia UTC (9h no Brasil) do dia-base, quando ele é fixado.
  const now = process.env.DEMO_SEED_DATE
    ? new Date(resolveSeedDate().getTime() + 12 * 3_600_000)
    : new Date();
  const result = await recalculateOrganizationScores(DEMO_ORGANIZATION_ID, now);
  console.log("Synthetic scores generated:",result);
}
void main().catch(error=>{console.error(error);process.exitCode=1});
