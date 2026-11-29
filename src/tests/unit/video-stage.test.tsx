import { cleanup, render, screen } from "@testing-library/react";

import { VideoStage } from "@/components/video/parts/video-stage";

const noop = () => {};

function pendingGeneration() {
  return {
    count: 1,
    createdAt: "2026-06-01T00:00:00.000Z",
    creditsSpent: 5,
    generationType: "text_to_video" as const,
    id: "job_v1",
    images: [],
    model: "agnes-video-v2.0",
    prompt: "一只猫在跳舞",
    providerMode: "built_in" as const,
    size: "1280x720",
    startedAt: "2026-06-01T00:00:00.000Z",
    status: "pending" as const,
  };
}

describe("视频舞台", () => {
  afterEach(() => {
    cleanup();
  });

  it("生成中（pending）时显示等待状态和账号历史入口", () => {
    render(
      <VideoStage generation={pendingGeneration()} onDownload={noop} onRetry={noop} />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("排队或生成中");
    expect(screen.getByRole("status")).toHaveTextContent("任务已保存到账号");
    expect(screen.getByRole("status")).toHaveTextContent("我的视频");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
