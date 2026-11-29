import type { VideoAspectRatio, VideoResolution } from "./types";
import type { GenerationItem } from "@/components/create/types";
import { getDedicatedModelLimits } from "@/lib/generation/model-limits";

// 约 30 小时的前台轮询，覆盖 H3 最长 24 小时排队和 3 小时执行。
export const VIDEO_POLL_DELAYS_MS = [5000, 10000, 15000, 30000] as const;
export const VIDEO_POLL_MAX_ATTEMPTS = 3600;

export const VIDEO_HISTORY_TIME_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Tokyo", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

export const VIDEO_STATUS_LABELS: Record<GenerationItem["status"], string> = {
  pending: "排队或生成中",
  succeeded: "已完成",
  failed: "生成失败",
};

export const VIDEO_DURATION_OPTIONS: Array<{ label: string; value: number }> = [
  { label: "4 秒", value: 4 },
  { label: "8 秒", value: 8 },
  { label: "12 秒", value: 12 },
];

export const VIDEO_ASPECT_OPTIONS: Array<{ label: string; value: VideoAspectRatio }> = [
  { label: "横屏 16:9", value: "16:9" },
  { label: "竖屏 9:16", value: "9:16" },
  { label: "方形 1:1", value: "1:1" },
];

export const VIDEO_RESOLUTION_OPTIONS: Array<{ label: string; value: VideoResolution }> = [
  { label: "720p", value: "720p" },
  { label: "1080p", value: "1080p" },
];

// 比例 + 清晰度 → 渠道接受的像素 size 字符串。
const VIDEO_SIZE_MAP: Record<VideoAspectRatio, Record<VideoResolution, string>> = {
  "16:9": { "720p": "1280x720", "1080p": "1920x1080" },
  "9:16": { "720p": "720x1280", "1080p": "1080x1920" },
  "1:1": { "720p": "720x720", "1080p": "1080x1080" },
};

export function getVideoDurationOptions(model: string) {
  return getDedicatedModelLimits(model)?.durations?.map((value) => ({ label: `${value} 秒`, value })) ?? VIDEO_DURATION_OPTIONS;
}

export function getVideoResolutionOptions(model: string) {
  return getDedicatedModelLimits(model)?.maxEdge
    ? VIDEO_RESOLUTION_OPTIONS.filter((option) => option.value === "720p")
    : VIDEO_RESOLUTION_OPTIONS;
}

export function resolveVideoSize(aspectRatio: VideoAspectRatio, resolution: VideoResolution, model = ""): string {
  const size = VIDEO_SIZE_MAP[aspectRatio]?.[resolution] ?? "1280x720";
  return getDedicatedModelLimits(model)?.maxEdge
    ? size.split("x").map((edge) => Math.round(Number(edge) / 32) * 32).join("x")
    : size;
}
