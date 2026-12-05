import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("@/components/admin/ui/admin-drawer", () => ({
  AdminDrawer: ({ children, footer }: { children: ReactNode; footer: ReactNode }) => <div>{children}{footer}</div>,
}));

import { GenerationDiagnosticDrawer } from "@/components/admin/generations/generation-diagnostic-drawer";

afterEach(() => vi.unstubAllGlobals());

it("shows the legacy execution count and absent trace in the drawer and copied report", async () => {
  const job = {
    id: "legacy-job", status: "FAILED", handoffState: null, contractVersion: 0,
    attemptCount: 1, attempts: [], workerManaged: true, user: { id: "user", email: "user@example.com", credits: 0 },
    clientSource: "WEB", generationType: "TEXT_TO_VIDEO", model: "h3", providerMode: "BUILT_IN",
    creditsSpent: 0, createdAt: "2026-12-06T00:00:00.000Z", errorCode: "PROVIDER_REQUEST_INVALID",
    errorMessage: "渠道拒绝了生成参数", count: 1, size: "1280x720",
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { job } }) }));
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  render(<GenerationDiagnosticDrawer jobId="legacy-job" onClose={() => {}} />);
  expect(await screen.findByText("执行 1 次")).toBeTruthy();
  expect(screen.getByText("交接：未记录")).toBeTruthy();
  expect(screen.getByText("旧版任务已执行 1 次，但未保存逐次轨迹。")).toBeTruthy();
  fireEvent.click(screen.getByText("一键复制排障摘要"));
  await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  expect(writeText.mock.calls[0][0]).toContain("执行 1 次 | 轨迹 0 条");
  expect(writeText.mock.calls[0][0]).toContain("Handoff: 未记录");
  expect(writeText.mock.calls[0][0]).toContain("旧版任务已执行，但未保存逐次轨迹。");
});
