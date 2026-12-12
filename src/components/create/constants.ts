// 创作台 UI 选项常量。集中放置便于策略调整和 i18n。
import type {
  GenerationModeration,
  GenerationOutputFormat,
  GenerationQuality,
} from "@/lib/types";
import type { SizeOption } from "./types";
import { calculateImageSize } from "@/lib/generation/sizes";
import { getDedicatedModelLimits } from "@/lib/generation/model-limits";

export const SIZE_OPTIONS: SizeOption[] = [
  { detail: "模型决定", label: "自动", value: "auto" },
  { detail: "1:1", label: "1K 方图", value: "1024x1024" },
  { detail: "3:2", label: "1.5K 横图", value: "1536x1024" },
  { detail: "2:3", label: "1.5K 竖图", value: "1024x1536" },
  { detail: "1:1", label: "2K 方图", value: "2048x2048" },
  { detail: "16:9", label: "2K 横屏", value: "2048x1152" },
  { detail: "9:16", label: "2K 竖屏", value: "1152x2048" },
  { detail: "16:9", label: "4K 横屏", value: "3840x2160" },
  { detail: "9:16", label: "4K 竖屏", value: "2160x3840" },
  { detail: "高级设置", label: "自定义", value: "custom" },
];

const ONE_K_SIZE_OPTIONS: SizeOption[] = ["1:1", "3:2", "2:3", "16:9", "9:16", "4:3", "3:4"].map((ratio) => ({
  label: "1K", detail: ratio, value: calculateImageSize("1K", ratio)!,
}));

const PIXAI_SIZE_LABELS: Readonly<Record<string, { label: string; detail: string }>> = {
  "1152x1744": { label: "2K 竖图", detail: "2:3 · 1152x1744" },
  "1744x1152": { label: "2K 横图", detail: "3:2 · 1744x1152" },
  "1408x1408": { label: "2K 方图", detail: "1:1 · 1408x1408" },
  "1232x1632": { label: "2K 微竖", detail: "3:4 · 1232x1632" },
  "1632x1232": { label: "2K 微横", detail: "4:3 · 1632x1232" },
  "1056x1888": { label: "2K 竖屏", detail: "9:16 · 1056x1888" },
  "1888x1056": { label: "2K 宽屏", detail: "16:9 · 1888x1056" },
  "832x1216": { label: "SDXL 竖图", detail: "2:3 · 832x1216" },
  "1216x832": { label: "SDXL 横图", detail: "3:2 · 1216x832" },
  "1024x1024": { label: "SDXL 方图", detail: "1:1 · 1024x1024" },
  "768x1344": { label: "SDXL 竖屏", detail: "9:16 · 768x1344" },
  "1344x768": { label: "SDXL 宽屏", detail: "16:9 · 1344x768" },
};

export function getImageSizeOptions(model: string, size: SizeOption["value"]): SizeOption[] {
  const limits = getDedicatedModelLimits(model);
  if (limits?.sizes) return [
    { detail: "模型决定", label: "自动", value: "auto" },
    ...limits.sizes.map((value) => {
      const meta = PIXAI_SIZE_LABELS[value];
      return { label: meta?.label ?? value, detail: meta?.detail, value: value as SizeOption["value"] };
    }),
  ];
  if (limits?.resolution !== "1K") return SIZE_OPTIONS;
  return ONE_K_SIZE_OPTIONS.some((option) => option.value === size)
    ? ONE_K_SIZE_OPTIONS
    : [...ONE_K_SIZE_OPTIONS, { label: "1K · 当前比例", value: size }];
}

export const QUALITY_OPTIONS: Array<{ label: string; value: GenerationQuality }> = [
  { label: "自动", value: "auto" },
  { label: "低", value: "low" },
  { label: "中", value: "medium" },
  { label: "高", value: "high" },
  { label: "超高", value: "xhigh" },
  { label: "最高", value: "max" },
];

export const OUTPUT_FORMAT_OPTIONS: Array<{ label: string; value: GenerationOutputFormat }> = [
  { label: "PNG", value: "png" },
  { label: "JPEG", value: "jpeg" },
  { label: "WebP", value: "webp" },
];

/** 对话模式多一项动图；画布暂不开放，仍用上面那个。 */
export const CHAT_OUTPUT_FORMAT_OPTIONS: typeof OUTPUT_FORMAT_OPTIONS = [
  ...OUTPUT_FORMAT_OPTIONS,
  { label: "GIF 动图", value: "gif" },
];

export const MODERATION_OPTIONS: Array<{ label: string; value: GenerationModeration }> = [
  { label: "自动", value: "auto" },
  { label: "低限制", value: "low" },
];

// 参考图最大数量，与后端 parseGenerateRequest 的 16 张限制保持一致。
export const MAX_REFERENCE_IMAGES = 16;

// 历史图片拖入 Composer 时使用的内部拖拽类型，避免和参考图排序的 text/plain 冲突。
export const HISTORY_IMAGE_DRAG_MIME = "application/x-narra-history-image";

// 渠道返回实际像素相对于请求像素的容忍偏差；超过则视为渠道降级（free 号池/反代静默缩水）。
export const SIZE_DOWNGRADE_TOLERANCE = 0.05;

// 单个 generation 任务的轮询参数。
export const POLL_DELAYS_MS = [1500, 2000, 3000, 5000, 8000];
export const POLL_MAX_ATTEMPTS = 200;
export const POLL_REQUEST_TIMEOUT_MS = 15_000;

// Read-only studio requests must release their loading state after a bounded wait.
export const STUDIO_READ_TIMEOUT_MS = 30_000;

// localStorage 键。如果未来要做 schema 升级，新键名带上 _v2 即可。
export const SESSIONS_STORAGE_KEY = "narra_sessions";
