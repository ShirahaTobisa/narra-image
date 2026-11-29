// @vitest-environment node

import { Client } from "pg";

function requiredDisposableDatabaseUrl() {
  if (process.env.WORKER_CONTRACTS_REQUIRE_DB !== "1") {
    throw new Error("缺少 WORKER_CONTRACTS_REQUIRE_DB=1，拒绝运行数据库契约测试");
  }
  const raw = process.env.TEST_DATABASE_URL;
  if (!raw) {
    throw new Error("缺少 TEST_DATABASE_URL，拒绝回退到开发数据库");
  }
  const parsed = new URL(raw);
  if (
    parsed.protocol !== "postgresql:" ||
    parsed.hostname !== "127.0.0.1" ||
    /prod(?:uction)?/i.test(parsed.pathname)
  ) {
    throw new Error("TEST_DATABASE_URL 不是 runner 创建的本地一次性数据库");
  }
  return raw;
}

const client = new Client({ connectionString: requiredDisposableDatabaseUrl() });

async function resetFixtures() {
  await client.query('DELETE FROM "User"');
}

async function insertUser(id: string) {
  await client.query(
    'INSERT INTO "User" (id, email, credits, "updatedAt") VALUES ($1, $2, 100, CURRENT_TIMESTAMP)',
    [id, `${id}@example.test`],
  );
}

async function insertJob(input: {
  contractVersion?: number;
  creditsSpent?: number;
  handoffState?: "NOT_STARTED" | "SUBMITTING" | "SUBMITTED" | "UNKNOWN" | "RESOLVED" | null;
  id: string;
  userId: string;
}) {
  await client.query(
    `
INSERT INTO "GenerationJob" (
  id, "userId", "workerManaged", "contractVersion", "handoffState",
  "providerMode", model, prompt, size, count, "creditsSpent", "updatedAt"
) VALUES ($1, $2, true, $3, $4, 'BUILT_IN', 'gpt-image-2', 'fixture prompt', '1024x1024', 1, $5, CURRENT_TIMESTAMP)
`,
    [
      input.id,
      input.userId,
      input.contractVersion ?? 0,
      input.handoffState ?? null,
      input.creditsSpent ?? 0,
    ],
  );
}

describe("worker contract v1 disposable PostgreSQL", () => {
  beforeAll(async () => {
    await client.connect();
  });

  beforeEach(async () => {
    await resetFixtures();
  });

  afterAll(async () => {
    await resetFixtures();
    await client.end();
  });

  it("旧 writer 省略新增字段时保持 legacy", async () => {
    await insertUser("db_legacy_user");
    await client.query(
      `
INSERT INTO "GenerationJob" (
  id, "userId", "workerManaged", "providerMode", model, prompt, size, count, "updatedAt"
) VALUES ('db_legacy_job', 'db_legacy_user', true, 'BUILT_IN', 'gpt-image-2', 'legacy prompt', '1024x1024', 1, CURRENT_TIMESTAMP)
`,
    );

    const result = await client.query<{
      contractVersion: number;
      handoffState: string | null;
    }>(
      'SELECT "contractVersion", "handoffState" FROM "GenerationJob" WHERE id = $1',
      ["db_legacy_job"],
    );
    expect(result.rows[0]).toEqual({ contractVersion: 0, handoffState: null });
  });

  it("H3 长队列保留到 24 小时，图片与失去心跳任务仍正常清理", async () => {
    const now = new Date();
    const fixtures = [
      { id: "h3_queue_legacy", model: "h3", version: 0, hours: 2, processing: false, stale: false, failed: false },
      { id: "h3_queue_v1", model: "h3", version: 1, hours: 2, processing: false, stale: false, failed: false },
      { id: "h3_old_legacy", model: "h3", version: 0, hours: 25, processing: false, stale: false, failed: true },
      { id: "h3_old_v1", model: "h3", version: 1, hours: 25, processing: false, stale: false, failed: true },
      { id: "image_old", model: "gpt-image-2", version: 0, hours: 2, processing: false, stale: false, failed: true },
      { id: "h3_live", model: "h3", version: 0, hours: 2, processing: true, stale: false, failed: false },
      { id: "h3_stale", model: "h3", version: 0, hours: 2, processing: true, stale: true, failed: true },
    ];
    for (const fixture of fixtures) {
      await insertUser(fixture.id + "_user");
      await insertJob({ id: fixture.id, userId: fixture.id + "_user", creditsSpent: 5,
        contractVersion: fixture.version, handoffState: fixture.version ? "NOT_STARTED" : null });
      await client.query(`UPDATE "GenerationJob" SET model=$2, "createdAt"=$3,
        status=$4::"GenerationStatus", "lockedAt"=$5 WHERE id=$1`, [
        fixture.id, fixture.model, new Date(now.getTime() - fixture.hours * 3_600_000).toISOString(),
        fixture.processing ? "PROCESSING" : "PENDING",
        fixture.processing ? new Date(now.getTime() - (fixture.stale ? 3_600_000 : 0)).toISOString() : null,
      ]);
    }
    const { failStalePendingGenerationJobs } = await import("@/lib/generation/job-refund");
    const { db } = await import("@/lib/db");
    try {
      expect(await failStalePendingGenerationJobs({ now })).toEqual({ checked: 4, failed: 4, refundedCredits: 20 });
      for (const fixture of fixtures) {
        const result = await client.query('SELECT status::text, "creditsSpent" FROM "GenerationJob" WHERE id=$1', [fixture.id]);
        expect(result.rows[0]).toEqual({
          status: fixture.failed ? "FAILED" : fixture.processing ? "PROCESSING" : "PENDING",
          creditsSpent: fixture.failed ? 0 : 5,
        });
      }
    } finally {
      await db.$disconnect();
    }
  });

  it("v1 job 缺失 handoffState 时由数据库拒绝", async () => {
    await insertUser("db_check_user");
    await expect(insertJob({
      contractVersion: 1,
      handoffState: null,
      id: "db_invalid_v1_job",
      userId: "db_check_user",
    })).rejects.toMatchObject({ code: "23514" });
  });

  it("未决正积分 handoff 不能被旧 finalizer 清零", async () => {
    await insertUser("db_guard_user");
    await insertJob({
      contractVersion: 1,
      creditsSpent: 7,
      handoffState: "SUBMITTED",
      id: "db_guard_job",
      userId: "db_guard_user",
    });

    await expect(client.query(
      'UPDATE "GenerationJob" SET "creditsSpent" = 0 WHERE id = $1',
      ["db_guard_job"],
    )).rejects.toMatchObject({ code: "23514" });

    const guarded = await client.query<{ creditsSpent: number }>(
      'SELECT "creditsSpent" FROM "GenerationJob" WHERE id = $1',
      ["db_guard_job"],
    );
    expect(guarded.rows[0]?.creditsSpent).toBe(7);

    await expect(client.query(
      `UPDATE "GenerationJob"
       SET "creditsSpent" = 0, "handoffState" = 'RESOLVED'
       WHERE id = $1`,
      ["db_guard_job"],
    )).resolves.toMatchObject({ rowCount: 1 });
  });

  it("零积分自填任务可以正常进入未决 handoff", async () => {
    await insertUser("db_zero_user");
    await insertJob({
      contractVersion: 1,
      creditsSpent: 0,
      handoffState: "NOT_STARTED",
      id: "db_zero_job",
      userId: "db_zero_user",
    });

    await expect(client.query(
      `UPDATE "GenerationJob"
       SET "handoffState" = 'SUBMITTING'
       WHERE id = $1`,
      ["db_zero_job"],
    )).resolves.toMatchObject({ rowCount: 1 });
  });

  it("attempt ordinal 在单个 job 内唯一", async () => {
    await insertUser("db_attempt_user");
    await insertJob({
      contractVersion: 1,
      handoffState: "NOT_STARTED",
      id: "db_attempt_job",
      userId: "db_attempt_user",
    });
    const insertAttempt = (id: string) => client.query(
      `
INSERT INTO "GenerationAttempt" (
  id, "jobId", ordinal, "workerId", operation, model, "idempotencyKey", "updatedAt"
) VALUES ($1, 'db_attempt_job', 1, 'worker-a', 'images-generations', 'gpt-image-2', 'narra-image:db_attempt_job:images-generations', CURRENT_TIMESTAMP)
`,
      [id],
    );
    await expect(insertAttempt("db_attempt_1")).resolves.toMatchObject({ rowCount: 1 });
    await expect(insertAttempt("db_attempt_2")).rejects.toMatchObject({ code: "23505" });
  });

  it("additive 媒体存储元数据列存在且旧写入保持 NULL", async () => {
    const columns = await client.query<{ column_name: string }>(`
SELECT column_name FROM information_schema.columns
WHERE table_schema = current_schema()
  AND table_name = 'GenerationImage'
  AND column_name IN ('mediaStorage', 'storageKey')
ORDER BY column_name
`);
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      "mediaStorage",
      "storageKey",
    ]);

    await insertUser("db_media_ts_user");
    await insertJob({ id: "db_media_ts_job", userId: "db_media_ts_user" });
    await client.query(
      `
INSERT INTO "GenerationImage" (
  id, "jobId", url, "showcaseStatus", "showPromptPublic", "createdAt"
) VALUES ('img_ts_legacy', 'db_media_ts_job', 'https://cdn.example/legacy', 'PRIVATE', false, CURRENT_TIMESTAMP)
`,
    );
    const legacy = await client.query<{ mediaStorage: string | null }>(
      'SELECT "mediaStorage" FROM "GenerationImage" WHERE id = $1',
      ["img_ts_legacy"],
    );
    expect(legacy.rows[0]?.mediaStorage).toBeNull();

    await client.query(
      `
INSERT INTO "GenerationImage" (
  id, "jobId", url, "mediaStorage", "storageKey", "showcaseStatus", "showPromptPublic", "createdAt"
) VALUES ('img_ts_s3', 'db_media_ts_job', 'https://cdn.example/s3.png', 'S3', 'user/s3.png', 'PRIVATE', false, CURRENT_TIMESTAMP)
`,
    );
    const s3 = await client.query<{ mediaStorage: string; storageKey: string }>(
      'SELECT "mediaStorage", "storageKey" FROM "GenerationImage" WHERE id = $1',
      ["img_ts_s3"],
    );
    expect(s3.rows[0]).toEqual({ mediaStorage: "S3", storageKey: "user/s3.png" });
  });
});
