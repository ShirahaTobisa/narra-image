import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ findMany: vi.fn(), currentUser: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: { modelDailyUsage: { findMany: mocks.findMany } } }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserRecord: mocks.currentUser }));
import { assertModelDailyQuotaAvailable, getModelDailyQuotas, modelDailyQuotaError, modelQuotaDay } from "@/lib/server/model-daily-quota";
import { GET } from "@/app/api/me/model-quotas/route";

describe("daily dedicated model quota", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.findMany.mockResolvedValue([]); });
  afterEach(() => vi.useRealTimers());

  it("resets at Tokyo midnight, not the process local timezone", () => {
    expect(modelQuotaDay(new Date("2026-11-28T14:59:59.999Z"))).toEqual({ dateKey: "2026-11-28", resetAt: "2026-11-28T15:00:00.000Z" });
    expect(modelQuotaDay(new Date("2026-11-28T15:00:00.000Z"))).toEqual({ dateKey: "2026-11-29", resetAt: "2026-11-29T15:00:00.000Z" });
  });
  it("returns independent count pools and shared PixAI credit pool without exposing other accounts", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-28T07:00:00Z"));
    mocks.findMany.mockResolvedValue([
      { model: "seedream-5-5", userId: "me", credits: 0 },
      { model: "seedream-5-5", userId: "another-private-id", credits: 0 },
      { model: "h3", userId: "another-private-id", credits: 0 },
      { model: "tsubaki-3-pro", userId: "me", credits: 18 },
      { model: "wai-illustrious", userId: "another-private-id", credits: 10 },
    ]);
    const report = await getModelDailyQuotas("me");
    expect(report.models).toEqual([
      { model: "seedream-5-5", unit: "count", poolKey: null, limit: 10, perUser: 1, used: 2, remaining: 8, userUsed: true, userUsedCount: 1, userRemaining: 0 },
      { model: "h3", unit: "count", poolKey: null, limit: 10, perUser: 1, used: 1, remaining: 9, userUsed: false, userUsedCount: 0, userRemaining: 1 },
      { model: "tsubaki-3-flash", unit: "credit", poolKey: "pixai", limit: 4500, perUser: 90, used: 28, remaining: 4472, userUsed: true, userUsedCount: 18, userRemaining: 72 },
      { model: "tsubaki-3-pro", unit: "credit", poolKey: "pixai", limit: 4500, perUser: 90, used: 28, remaining: 4472, userUsed: true, userUsedCount: 18, userRemaining: 72 },
      { model: "tsubaki-3-ultra", unit: "credit", poolKey: "pixai", limit: 4500, perUser: 90, used: 28, remaining: 4472, userUsed: true, userUsedCount: 18, userRemaining: 72 },
      { model: "wai-illustrious", unit: "credit", poolKey: "pixai", limit: 4500, perUser: 90, used: 28, remaining: 4472, userUsed: true, userUsedCount: 18, userRemaining: 72 },
    ]);
    expect(JSON.stringify(report)).not.toContain("private-id");
    expect(mocks.findMany).toHaveBeenCalledWith({ where: { dateKey: "2026-11-28" }, select: { model: true, userId: true, credits: true } });
  });
  it("blocks only the exhausted model and retains GPT behavior", async () => {
    mocks.findMany.mockResolvedValue(Array.from({ length: 10 }, (_, index) => ({ model: "seedream-5-5", userId: String(index), credits: 0 })));
    await expect(assertModelDailyQuotaAvailable("new-user", "seedream-5-5")).rejects.toMatchObject({ code: "MODEL_DAILY_QUOTA_EXHAUSTED", status: 429 });
    await expect(assertModelDailyQuotaAvailable("new-user", "h3")).resolves.toBeUndefined();
    mocks.findMany.mockClear();
    await expect(assertModelDailyQuotaAvailable("new-user", "gpt-image-2")).resolves.toBeUndefined();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("limits a user separately for each count-limited model", async () => {
    mocks.findMany.mockResolvedValue([{ model: "h3", userId: "me", credits: 0 }]);
    await expect(assertModelDailyQuotaAvailable("me", "h3")).rejects.toMatchObject({ code: "MODEL_DAILY_QUOTA_USED", status: 429 });
    await expect(assertModelDailyQuotaAvailable("me", "seedream-5-5")).resolves.toBeUndefined();
  });
  it("enforces shared PixAI daily credit pool (4500 site / 90 per-user) across Flash, WAI, Pro, and Ultra", async () => {
    // 75 credits spent by "me": Ultra (28) no longer fits in 15 remaining, Pro (18) no longer fits, WAI (10) and Flash (8) still fit!
    mocks.findMany.mockResolvedValue([
      { model: "tsubaki-3-ultra", userId: "me", credits: 28 },
      { model: "tsubaki-3-ultra", userId: "me", credits: 28 },
      { model: "tsubaki-3-pro", userId: "me", credits: 19 },
    ]);
    await expect(assertModelDailyQuotaAvailable("me", "tsubaki-3-ultra")).rejects.toMatchObject({ code: "MODEL_DAILY_QUOTA_USED" });
    await expect(assertModelDailyQuotaAvailable("me", "tsubaki-3-pro")).rejects.toMatchObject({ code: "MODEL_DAILY_QUOTA_USED" });
    await expect(assertModelDailyQuotaAvailable("me", "wai-illustrious")).resolves.toBeUndefined();
    await expect(assertModelDailyQuotaAvailable("me", "tsubaki-3-flash")).resolves.toBeUndefined();
    // Explicit reference-image surcharge check (wai-illustrious + 4 refs = 18 > 15 remaining)
    await expect(assertModelDailyQuotaAvailable("me", "wai-illustrious", 18)).rejects.toMatchObject({ code: "MODEL_DAILY_QUOTA_USED" });

    // Site-wide 4490 credits used: Flash (8) fits, WAI (10) fits, Pro (18) is blocked with EXHAUSTED
    mocks.findMany.mockResolvedValue([{ model: "tsubaki-3-ultra", userId: "other", credits: 4490 }]);
    await expect(assertModelDailyQuotaAvailable("me", "tsubaki-3-flash")).resolves.toBeUndefined();
    await expect(assertModelDailyQuotaAvailable("me", "wai-illustrious")).resolves.toBeUndefined();
    await expect(assertModelDailyQuotaAvailable("me", "tsubaki-3-pro")).rejects.toMatchObject({ code: "MODEL_DAILY_QUOTA_EXHAUSTED" });
    await expect(assertModelDailyQuotaAvailable("me", "h3")).resolves.toBeUndefined();
  });
  it("maps race-time Prisma database errors to safe 429 messages", () => {
    const error = Object.assign(new Error("SQL query failed"), { meta: { driverAdapterError: { cause: { originalMessage: "MODEL_DAILY_QUOTA_USED", code: "P0001" } } } });
    expect(modelDailyQuotaError(error)).toMatchObject({ code: "MODEL_DAILY_QUOTA_USED", status: 429 });
    expect(modelDailyQuotaError(error)?.message).not.toContain("SQL");
    expect(modelDailyQuotaError(new Error("unrelated"))).toBeNull();
  });
  it("requires a session and prevents quota response caching", async () => {
    mocks.currentUser.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect(mocks.findMany).not.toHaveBeenCalled();
    mocks.currentUser.mockResolvedValue({ id: "me" });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
