import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";

import { VideoHistoryRail } from "@/components/video/parts/video-history-rail";
import { conversationGeneration } from "./helpers/conversation-fixtures";

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("video account history", () => {
  it("keeps the account history and completed works entry visible when empty", () => {
    render(<VideoHistoryRail generations={[]} selectedId={null} onSelect={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "我的视频" })).toBeInTheDocument();
    expect(screen.getByText(/重新登录后可回来查看/)).toHaveTextContent("成片可用 3 天");
    expect(screen.getByRole("link", { name: "查看视频作品" })).toHaveAttribute("href", "/works#my-videos");
    expect(screen.getByText(/还没有视频记录/)).toBeInTheDocument();
  });

  it("shows the same creation time across server and browser time zones", () => {
    const generations = [conversationGeneration("video", "conversation_a", { createdAt: "2026-10-01T16:00:00.000Z" })];
    const history = <VideoHistoryRail generations={generations} selectedId="video" onSelect={vi.fn()} />;
    vi.stubEnv("TZ", "UTC");
    const server = renderToStaticMarkup(history);
    vi.stubEnv("TZ", "America/Los_Angeles");
    expect(renderToStaticMarkup(history)).toBe(server);
    expect(server).toContain("10/02 01:00 UTC+9");
  });

  it("identifies pending, completed and failed tasks by prompt, date and status and selects the original task", async () => {
    const onSelect = vi.fn();
    const generations = [
      conversationGeneration("pending", "conversation_a", { prompt: "海边日出", generationType: "text_to_video", status: "pending" }),
      conversationGeneration("completed", "conversation_a", { prompt: "雨中街道", generationType: "text_to_video", status: "succeeded", videos: [{ id: "video_done", url: "/api/videos/video_done/content", posterUrl: "/api/videos/video_done/content?variant=poster", width: 1280, height: 736, durationSeconds: 6 }] }),
      conversationGeneration("failed", "conversation_a", { prompt: "山间云海", generationType: "text_to_video", status: "failed" }),
    ];
    render(<VideoHistoryRail generations={generations} selectedId="pending" onSelect={onSelect} />);
    const pending = screen.getByRole("button", { name: /海边日出.*排队或生成中/ });
    const completed = screen.getByRole("button", { name: /雨中街道.*已完成/ });
    expect(pending).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /山间云海.*生成失败/ })).toBeInTheDocument();
    const time = pending.querySelector("time");
    expect(time).toHaveAttribute("datetime", generations[0].createdAt);
    expect(time).toHaveTextContent(/10\/01 \d{2}:\d{2}/);
    expect(within(completed).getByRole("presentation")).toHaveAttribute("src", generations[1].videos[0].posterUrl);
    await userEvent.click(completed);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("completed");
  });
});
