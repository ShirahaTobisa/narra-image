import catalog from "../../../contracts/generation/v1/dedicated-models.json";
import { calculateImageSize } from "./sizes";
import type { GenerationOutputFormat, GenerationSizeToken } from "@/lib/types";

export type DedicatedQuotaUnit = "count" | "credit";

export type DedicatedDailyQuotaLimits = {
  limit: number;
  perUser: number;
  timeZone: string;
  unit: DedicatedQuotaUnit;
  poolKey: string | null;
};

export function getDedicatedModelLimits(model: string) {
  return catalog.models.find((entry) => entry.model === model.trim());
}

export function isDedicatedModel(model: string) {
  return Boolean(getDedicatedModelLimits(model));
}

export function getModelDailyQuotaLimits(model: string): DedicatedDailyQuotaLimits {
  const entry = getDedicatedModelLimits(model);
  const poolKey = entry && "quotaPool" in entry && typeof entry.quotaPool === "string" ? entry.quotaPool : null;
  if (poolKey && poolKey in catalog.sharedCreditPools) {
    const pool = catalog.sharedCreditPools[poolKey as keyof typeof catalog.sharedCreditPools];
    return {
      limit: pool.limit,
      perUser: pool.perUser,
      timeZone: pool.timeZone,
      unit: "credit",
      poolKey,
    };
  }
  const customQuota = entry && "dailyQuota" in entry && entry.dailyQuota ? entry.dailyQuota : null;
  return {
    ...catalog.dailyQuota,
    ...(customQuota ?? {}),
    unit: "count",
    poolKey: null,
  };
}

/** PixAI 家族（Tsubaki.3 Flash / Pro / Ultra + WAI Illustrious SDXL）判定与参数清洗：
 *  - 全部直出 PNG，不适用 OpenAI 专属 quality/outputFormat/outputCompression/moderation；
 *  - tsubaki-3-flash (8步蒸馏) 上游 negativePrompt=off，自动剔除负向词；
 *  - tsubaki-3-pro / tsubaki-3-ultra / wai-illustrious 原生支持文生图 negativePrompt（带参考图时与负向词互斥）。 */
export function isPixaiModel(model: string | null | undefined) {
  return Boolean(model && getDedicatedModelLimits(model)?.sizes);
}

export function isPixaiFlashModel(model: string | null | undefined) {
  return model?.trim() === "tsubaki-3-flash";
}

export function isPixaiSdxlModel(model: string | null | undefined) {
  const entry = model ? getDedicatedModelLimits(model) : undefined;
  return entry && "loraBaseType" in entry ? entry.loraBaseType === "SDXL_MODEL" : false;
}

export function getPixaiLoraBaseType(model: string | null | undefined): "MMDIT26B_MODEL" | "SDXL_MODEL" {
  return isPixaiSdxlModel(model) ? "SDXL_MODEL" : "MMDIT26B_MODEL";
}

export function stripPixaiUnsupportedOptions<T extends Record<string, unknown>>(
  model: string | null | undefined,
  options: T,
): T {
  if (!isPixaiModel(model)) return options;
  const next: Record<string, unknown> = { ...options };
  if ("outputFormat" in next) next.outputFormat = "png";
  if ("quality" in next) next.quality = "auto";
  if ("moderation" in next) next.moderation = "auto";
  if ("outputCompression" in next) next.outputCompression = null;
  if ("negativePrompt" in next && isPixaiFlashModel(model)) {
    // ReusableGenerationConfig 需要空字符串给前端草稿框，其余 Schema / 任务结构体一律置 null
    next.negativePrompt = typeof next.negativePrompt === "string" && "sourceImageUrls" in next ? "" : null;
  }
  return next as T;
}

const PIXAI_NATIVE_2K_SIZE_MAP: Readonly<Record<string, GenerationSizeToken>> = {
  "1024x1024": "1408x1408",
  "2048x2048": "1408x1408",
  "512x768": "1152x1744",
  "672x992": "1152x1744",
  "672x1008": "1152x1744",
  "768x1344": "1056x1888",
  "832x1216": "1152x1744",
  "1024x1536": "1152x1744",
  "1024x1792": "1152x1744",
  "992x672": "1744x1152",
  "1008x672": "1744x1152",
  "1216x832": "1744x1152",
  "1344x768": "1888x1056",
  "1536x1024": "1744x1152",
  "1792x1024": "1744x1152",
  "1024x1360": "1232x1632",
  "1360x1024": "1632x1232",
  "1024x1824": "1056x1888",
  "1152x2048": "1056x1888",
  "1824x1024": "1888x1056",
  "2048x1152": "1888x1056",
};

const PIXAI_SDXL_SIZE_MAP: Readonly<Record<string, GenerationSizeToken>> = {
  "1408x1408": "1024x1024",
  "2048x2048": "1024x1024",
  "512x768": "832x1216",
  "672x992": "832x1216",
  "672x1008": "832x1216",
  "1024x1360": "832x1216",
  "1024x1536": "832x1216",
  "1024x1792": "832x1216",
  "1152x1744": "832x1216",
  "1232x1632": "832x1216",
  "992x672": "1216x832",
  "1008x672": "1216x832",
  "1360x1024": "1216x832",
  "1536x1024": "1216x832",
  "1632x1232": "1216x832",
  "1744x1152": "1216x832",
  "1792x1024": "1216x832",
  "1024x1824": "768x1344",
  "1056x1888": "768x1344",
  "1152x2048": "768x1344",
  "1824x1024": "1344x768",
  "1888x1056": "1344x768",
  "2048x1152": "1344x768",
};

export function normalizePixaiImageSize(size: GenerationSizeToken, model?: string | null): GenerationSizeToken {
  if (isPixaiSdxlModel(model)) {
    return PIXAI_SDXL_SIZE_MAP[size] ?? size;
  }
  return PIXAI_NATIVE_2K_SIZE_MAP[size] ?? size;
}

export function isVideoModel(model: string) {
  return getDedicatedModelLimits(model)?.kind === "video" || /(?:^|\/)sora(?:-|$)|video|seedance|kling|veo/i.test(model);
}

export function filterChannelsByKind<T extends { defaultModel: string; models: string[] }>(channels: T[], kind: "image" | "video"): T[] {
  return channels.flatMap((channel) => {
    const models = [...new Set([channel.defaultModel, ...channel.models].map((model) => model.trim()))]
      .filter((model) => model && model !== "*" && isVideoModel(model) === (kind === "video"));
    return models.length ? [{ ...channel, models, defaultModel: models.includes(channel.defaultModel.trim()) ? channel.defaultModel.trim() : models[0] }] : [];
  });
}

export function constrainImageModelParameters<T extends { model: string; size: GenerationSizeToken; count: number; outputFormat: GenerationOutputFormat }>(parameters: T): T {
  const limits = getDedicatedModelLimits(parameters.model);
  if (limits?.kind !== "image") return parameters;
  let size = limits.resolution === "1K" ? calculateImageSize("1K", parameters.size) ?? "1024x1024" : parameters.size;
  if (limits.sizes && size !== "auto") {
    size = normalizePixaiImageSize(size, parameters.model);
    if (!limits.sizes.includes(size)) {
      size = (isPixaiSdxlModel(parameters.model) ? "832x1216" : "1152x1744") as GenerationSizeToken;
    }
  }
  const constrained = stripPixaiUnsupportedOptions(parameters.model, {
    ...parameters,
    size,
    count: Math.min(parameters.count, limits.maxOutputs),
    outputFormat: limits.formats?.includes(parameters.outputFormat) ? parameters.outputFormat : "png",
  });
  return constrained;
}
