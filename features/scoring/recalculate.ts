"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth/auth";
import { requireRole } from "@/lib/permissions/roles";
import { rateLimit } from "@/lib/security/rate-limit";
import { recalculateOrganizationScores } from "./recalculate-service";

export async function recalculateScores() {
  const session = await auth();
  if (!session?.user) throw new Error("Não autorizado");
  requireRole(session.user.role, ["admin", "manager"]);

  const limited = rateLimit(
    `recalc:${session.user.organizationId}`,
    2,
    60_000,
  );
  if (!limited.ok) {
    throw new Error("Aguarde antes de recalcular novamente");
  }

  const result = await recalculateOrganizationScores(session.user.organizationId);
  revalidatePath("/insights");
  revalidatePath("/dashboard");
  return result;
}
