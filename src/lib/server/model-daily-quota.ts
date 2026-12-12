import "server-only";
import { db } from "@/lib/db";
import { GenerationContractError } from "@/lib/generation/contracts";
import { getDedicatedModelLimits, getModelDailyQuotaLimits, isDedicatedModel } from "@/lib/generation/model-limits";
import catalog from "../../../contracts/generation/v1/dedicated-models.json";

export function modelQuotaDay(now = new Date()) {
  const dateKey = new Date(now.getTime() + 9 * 60 * 60_000).toISOString().slice(0, 10);
  const resetAt = new Date(Date.parse(`${dateKey}T00:00:00+09:00`) + 24 * 60 * 60_000).toISOString();
  return { dateKey, resetAt };
}

function defaultModelBaseCredits(model: string): number {
  const credits = getDedicatedModelLimits(model)?.credits;
  return credits ? credits.perOutput : 1;
}

function rowCreditWeight(row: { model: string; credits?: number | null }): number {
  if (typeof row.credits === "number" && Number.isFinite(row.credits) && row.credits > 0) {
    return row.credits;
  }
  return defaultModelBaseCredits(row.model);
}

export async function getModelDailyQuotas(userId: string) {
  const day = modelQuotaDay();
  const records = await db.modelDailyUsage.findMany({
    where: { dateKey: day.dateKey },
    select: { model: true, userId: true, credits: true },
  });

  const poolModels = new Map<string, Set<string>>();
  for (const item of catalog.models) {
    if ("quotaPool" in item && typeof item.quotaPool === "string") {
      if (!poolModels.has(item.quotaPool)) poolModels.set(item.quotaPool, new Set());
      poolModels.get(item.quotaPool)!.add(item.model);
    }
  }

  return {
    ...day,
    models: catalog.models.map(({ model }) => {
      const { limit, perUser, unit, poolKey } = getModelDailyQuotaLimits(model);
      if (unit === "credit" && poolKey) {
        const members = poolModels.get(poolKey) ?? new Set([model]);
        const poolRows = records.filter((row) => members.has(row.model) || row.model === `pool:${poolKey}`);
        const used = poolRows.reduce((sum, row) => sum + rowCreditWeight(row), 0);
        const userUsedCount = poolRows
          .filter((row) => row.userId === userId)
          .reduce((sum, row) => sum + rowCreditWeight(row), 0);
        return {
          model,
          unit,
          poolKey,
          limit,
          perUser,
          used,
          remaining: Math.max(0, limit - used),
          userUsed: userUsedCount > 0,
          userUsedCount,
          userRemaining: Math.max(0, perUser - userUsedCount),
        };
      }
      const used = records.filter((row) => row.model === model).length;
      const userUsedCount = records.filter((row) => row.model === model && row.userId === userId).length;
      return {
        model,
        unit,
        poolKey,
        limit,
        perUser,
        used,
        remaining: Math.max(0, limit - used),
        userUsed: userUsedCount > 0,
        userUsedCount,
        userRemaining: Math.max(0, perUser - userUsedCount),
      };
    }),
  };
}

/** Early feedback only; the database trigger is the concurrent admission authority. */
export async function assertModelDailyQuotaAvailable(userId: string, model: string, requestedCredits?: number) {
  if (!isDedicatedModel(model)) return;
  const quota = (await getModelDailyQuotas(userId)).models.find((row) => row.model === model)!;
  if (quota.unit === "credit") {
    const needed = requestedCredits && requestedCredits > 0 ? requestedCredits : defaultModelBaseCredits(model);
    if (quota.userRemaining < needed) throw new GenerationContractError("MODEL_DAILY_QUOTA_USED", { status: 429 });
    if (quota.remaining < needed) throw new GenerationContractError("MODEL_DAILY_QUOTA_EXHAUSTED", { status: 429 });
    return;
  }
  if (!quota.userRemaining) throw new GenerationContractError("MODEL_DAILY_QUOTA_USED", { status: 429 });
  if (!quota.remaining) throw new GenerationContractError("MODEL_DAILY_QUOTA_EXHAUSTED", { status: 429 });
}

/** Extract only our fixed admission markers; never send Prisma/SQL details to clients. */
export function modelDailyQuotaError(error: unknown): GenerationContractError | null {
  const codes = ["MODEL_DAILY_QUOTA_USED", "MODEL_DAILY_QUOTA_EXHAUSTED"] as const;
  const find = (value: unknown, depth: number): typeof codes[number] | undefined => {
    if (typeof value === "string") return codes.find((code) => value.includes(code));
    if (!value || typeof value !== "object" || depth > 6) return;
    if (value instanceof Error) {
      const code = find(value.message, depth + 1) ?? find(value.cause, depth + 1);
      if (code) return code;
    }
    for (const item of Object.values(value)) { const code = find(item, depth + 1); if (code) return code; }
  };
  const code = find(error, 0);
  return code ? new GenerationContractError(code, { status: 429 }) : null;
}
