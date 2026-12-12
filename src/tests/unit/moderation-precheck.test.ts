import { beforeEach, describe, expect, it, vi } from "vitest";

import { canvasPng } from "./helpers/canvas-api-fixtures";

const { mockEnv } = vi.hoisted(() => ({ mockEnv: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getEnv: mockEnv }));

import { precheckGeneration } from "@/lib/moderation/precheck";

const configured = {
  PRECHECK_API_KEY: "key", PRECHECK_BASE_URL: "https://relay.invalid/", PRECHECK_MODEL: "decision", PRECHECK_TIMEOUT_MS: 15_000,
};
const answer = (refused: number | null, ok = true) => ({
  json: async () => ({ answers: refused === null ? {} : {
    reason: { choice: "成年人擦边" },
    verdict: { probabilities: { allowed: 1 - refused, refused } },
  } }),
  ok,
  status: ok ? 200 : 500,
});
const sentBody = () => JSON.parse(String((vi.mocked(global.fetch).mock.calls[0] as [string, RequestInit])[1].body));

describe("预审 precheckGeneration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockEnv.mockReturnValue(configured);
    global.fetch = vi.fn();
  });

  it("没配齐就不问，直接放行", async () => {
    mockEnv.mockReturnValue({ ...configured, PRECHECK_MODEL: "" });
    await expect(precheckGeneration("a cat", [], 0.5)).resolves.toEqual({ refuse: false });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("文生图只送文字，拒绝概率到门槛才拦，拦下时带回原因和概率", async () => {
    vi.mocked(global.fetch).mockResolvedValue(answer(0.5) as Response);
    await expect(precheckGeneration("a school girl", [], 0.5)).resolves.toEqual({ model: "decision", reason: "成年人擦边", refuse: true, score: 0.5 });
    expect(vi.mocked(global.fetch).mock.calls[0][0]).toBe("https://relay.invalid/v1beta/decisions");
    const body = sentBody();
    expect(body).toMatchObject({ input: "a school girl", model: "decision" });
    expect(Object.keys(body.questions)).toEqual(["verdict", "reason"]);

    vi.mocked(global.fetch).mockResolvedValue(answer(0.49) as Response);
    await expect(precheckGeneration("a school girl", [], 0.5)).resolves.toEqual({ refuse: false });

    vi.mocked(global.fetch).mockClear().mockResolvedValue(answer(0.7) as Response);
    await expect(precheckGeneration("a cat", [], 0.5, true)).resolves.toMatchObject({ refuse: true, score: 0.7 });
    const { questions } = sentBody();
    expect(Object.keys(questions)).toEqual(["verdict"]);
    expect(questions.verdict.instructions).toContain("未成年");
  });

  it("图生图把参考图缩小成 JPEG 一起送，最多 4 张", async () => {
    vi.mocked(global.fetch).mockResolvedValue(answer(0.1) as Response);
    const image = { data: canvasPng(), mimeType: "image/png" };
    await expect(precheckGeneration("make it a painting", [image, image, image, image, image], 0.5)).resolves.toEqual({ refuse: false });
    const parts = sentBody().input as Array<{ type: string; mime_type?: string; data?: string }>;
    expect(parts.map((part) => part.type)).toEqual(["text", "image", "image", "image", "image"]);
    expect(parts[1]).toMatchObject({ data: expect.stringMatching(/^\/9j\//), mime_type: "image/jpeg" });
  });

  it.each([
    ["接口报错", () => Promise.resolve(answer(0.9, false) as Response)],
    ["没回判定", () => Promise.resolve(answer(null) as Response)],
    ["超时或断开", () => Promise.reject(new Error("timeout"))],
  ])("%s时放行", async (_label, reply) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(global.fetch).mockImplementation(reply);
    await expect(precheckGeneration("a cat", [], 0.5)).resolves.toEqual({ refuse: false });
  });
});
