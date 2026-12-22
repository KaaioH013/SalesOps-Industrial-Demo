import { recalculateOrganizationScores } from "@/features/scoring/recalculate-service";
import { DEMO_ORGANIZATION_ID } from "./constants";
import { resolveSeedDate } from "./reference-date";

async function main(){
  if (!process.env.TURSO_DATABASE_URL?.startsWith("file:")) {
    throw new Error("Demo scores may only be generated in a local synthetic database.");
  }
  const result = await recalculateOrganizationScores(DEMO_ORGANIZATION_ID, resolveSeedDate());
  console.log("Synthetic scores generated:",result);
}
void main().catch(error=>{console.error(error);process.exitCode=1});
