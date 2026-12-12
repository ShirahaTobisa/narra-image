// 纯浏览器端直连 PixAI 公开 CORS API（api.pixai.art）拉取与解析 Tsubaki.3（MMDIT26B_MODEL）及 WAI Illustrious（SDXL_MODEL）兼容 LoRA。
// 所有请求均由用户浏览器直接发往 api.pixai.art，不消耗公益站服务器任何带宽或请求配额。

export const PIXAI_PUBLIC_API_BASE = "https://api.pixai.art";
export const PIXAI_TSUBAKI3_LORA_BASE_TYPE = "MMDIT26B_MODEL";
export const PIXAI_SDXL_LORA_BASE_TYPE = "SDXL_MODEL";
export type PixaiLoraBaseType = typeof PIXAI_TSUBAKI3_LORA_BASE_TYPE | typeof PIXAI_SDXL_LORA_BASE_TYPE;

const PIXAI_FETCH_TIMEOUT_MS = 10_000;

function withTimeoutSignal(external?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("请求 PixAI 超时，请稍后重试")), PIXAI_FETCH_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort(external?.reason);
  if (external) {
    if (external.aborted) {
      clearTimeout(timer);
      controller.abort(external.reason);
    } else {
      external.addEventListener("abort", onExternalAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener("abort", onExternalAbort);
    },
  };
}

export type PixaiLoraSort = "most-liked" | "most-used" | "trending" | "newest";
export type PixaiLoraCategory = "all" | "style" | "character" | "clothing" | "detail" | "pose" | "background";

export type PixaiLoraItem = {
  modelId: string;
  versionId: string;
  versionName: string;
  title: string;
  category: string;
  thumbnailUrl: string | null;
  likedCount: number;
  refCount: number;
  triggerWords: string | null;
  needsVersionResolution: boolean;
};

export type CuratedPixaiStylePreset = {
  id: string;
  label: string;
  hint: string;
  baseType?: PixaiLoraBaseType;
  tags: Array<{ versionId: string; weight: number }>;
};

export const CURATED_PIXAI_STYLE_PRESETS: readonly CuratedPixaiStylePreset[] = [
  {
    id: "glossy-porcelain",
    label: "瓷肌光泽精绘",
    hint: "通透瓷白皮肤 + 细腻发丝高光，最均衡的万金油首选",
    baseType: PIXAI_TSUBAKI3_LORA_BASE_TYPE,
    tags: [
      { versionId: "2074026499546343094", weight: 0.55 },
      { versionId: "2044126797069877748", weight: 0.40 },
    ],
  },
  {
    id: "clean-soft",
    label: "清透柔光同人",
    hint: "干净细线 + 水润清亮瞳孔，适合日常与近景特写",
    baseType: PIXAI_TSUBAKI3_LORA_BASE_TYPE,
    tags: [
      { versionId: "2057127634749595089", weight: 0.65 },
      { versionId: "2044126778199703636", weight: 0.35 },
    ],
  },
  {
    id: "clear-niji7",
    label: "Niji7 锐利光影",
    hint: "明暗交界果断、戏剧张力极强，适合强氛围插画",
    baseType: PIXAI_TSUBAKI3_LORA_BASE_TYPE,
    tags: [{ versionId: "2057480791351181110", weight: 0.65 }],
  },
  {
    id: "anime-cel",
    label: "剧场版赛璐珞",
    hint: "标准日本高预算动画电影 / 视觉小说 CG 上色",
    baseType: PIXAI_TSUBAKI3_LORA_BASE_TYPE,
    tags: [
      { versionId: "2057377553972317933", weight: 0.60 },
      { versionId: "2044126778199703636", weight: 0.35 },
    ],
  },
  {
    id: "sketch-line",
    label: "灵动手绘线稿",
    hint: "去 AI 磨皮感，保留独立同人画师手绘线条笔触",
    baseType: PIXAI_TSUBAKI3_LORA_BASE_TYPE,
    tags: [{ versionId: "2057153030139801182", weight: 0.55 }],
  },
  {
    id: "galgame-master",
    label: "王道商业立绘",
    hint: "干净规整的日系商业 Galgame 角色立绘平涂",
    baseType: PIXAI_TSUBAKI3_LORA_BASE_TYPE,
    tags: [
      { versionId: "2044126788760961351", weight: 0.60 },
      { versionId: "2044126778199703636", weight: 0.30 },
    ],
  },
] as const;

export const CURATED_PIXAI_SDXL_STYLE_PRESETS: readonly CuratedPixaiStylePreset[] = [
  {
    id: "sdxl-yume-illustrious",
    label: "梦幻精绘同人",
    hint: "Illustrious 人气第一清透画师风，眼神与发丝光泽细腻",
    baseType: PIXAI_SDXL_LORA_BASE_TYPE,
    tags: [{ versionId: "1865175337508422524", weight: 0.65 }],
  },
  {
    id: "sdxl-detailed-anime",
    label: "精致日系插画",
    hint: "强化服饰褶皱与立绘细节层次，适合单人精细立绘",
    baseType: PIXAI_SDXL_LORA_BASE_TYPE,
    tags: [{ versionId: "1876220270697464928", weight: 0.60 }],
  },
  {
    id: "sdxl-genki-cel",
    label: "鲜明赛璐珞",
    hint: "高饱和度清脆线稿与动画分色，充满元气感",
    baseType: PIXAI_SDXL_LORA_BASE_TYPE,
    tags: [{ versionId: "1868233776601130732", weight: 0.60 }],
  },
  {
    id: "sdxl-porcelain-cool",
    label: "冷调瓷白肌",
    hint: "冷调柔光 + 通透瓷白肤质，适合清冷氛围感插画",
    baseType: PIXAI_SDXL_LORA_BASE_TYPE,
    tags: [{ versionId: "1791565226749812112", weight: 0.55 }],
  },
  {
    id: "sdxl-soft-pastel",
    label: "柔彩水粉插画",
    hint: "柔和粉彩过渡与空气感光晕，治愈系绘本氛围",
    baseType: PIXAI_SDXL_LORA_BASE_TYPE,
    tags: [{ versionId: "1919989475159755160", weight: 0.60 }],
  },
] as const;

export function getCuratedPixaiPresetsForBaseType(baseType: PixaiLoraBaseType = PIXAI_TSUBAKI3_LORA_BASE_TYPE) {
  return baseType === PIXAI_SDXL_LORA_BASE_TYPE ? CURATED_PIXAI_SDXL_STYLE_PRESETS : CURATED_PIXAI_STYLE_PRESETS;
}

const ALL_CURATED_PRESETS: readonly CuratedPixaiStylePreset[] = [
  ...CURATED_PIXAI_STYLE_PRESETS,
  ...CURATED_PIXAI_SDXL_STYLE_PRESETS,
];

const LORA_TAG_GLOBAL_RE = /<lora:([^:>]+)(?::([+-]?\d+(?:\.\d+)?))?>/gi;
const PIXAI_URL_IDS_RE = /pixai\.art\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?model\/(\d+)(?:\/(\d+))?/i;

export type ParsedPromptLora = {
  raw: string;
  target: string;
  weight: number;
};

export function extractPromptLoras(prompt: string): ParsedPromptLora[] {
  const results: ParsedPromptLora[] = [];
  for (const match of prompt.matchAll(LORA_TAG_GLOBAL_RE)) {
    const target = (match[1] ?? "").trim();
    if (!target) continue;
    const parsedWeight = match[2] !== undefined ? Number(match[2]) : 0.65;
    results.push({
      raw: match[0],
      target,
      weight: Number.isFinite(parsedWeight) ? parsedWeight : 0.65,
    });
  }
  return results;
}

export function formatLoraTag(versionId: string, weight: number): string {
  const cleanWeight = Number(weight.toFixed(2));
  return `<lora:${versionId.trim()}:${cleanWeight}>`;
}

export function upsertPromptLora(prompt: string, versionId: string, weight: number): string {
  const cleanId = versionId.trim();
  if (!cleanId) return prompt;
  const tag = formatLoraTag(cleanId, weight);
  let replaced = false;
  const updated = prompt.replace(LORA_TAG_GLOBAL_RE, (full, rawTarget: string) => {
    if (rawTarget.trim() === cleanId) {
      replaced = true;
      return tag;
    }
    return full;
  });
  if (replaced) return updated;
  const trimmed = prompt.trimEnd();
  return trimmed ? `${trimmed} ${tag}` : tag;
}

export function removePromptLora(prompt: string, targetToRemove: string): string {
  const cleanTarget = targetToRemove.trim();
  const tagWithSpaceRe = /[ \t]*<lora:([^:>]+)(?::[+-]?\d+(?:\.\d+)?)?>[ \t]*/gi;
  return prompt
    .replace(tagWithSpaceRe, (full, rawTarget: string, offset: number, source: string) => {
      if (rawTarget.trim() !== cleanTarget) return full;
      const before = offset > 0 ? source[offset - 1] : "";
      const after = offset + full.length < source.length ? source[offset + full.length] : "";
      const hadLeadingSpace = /^[ \t]/.test(full);
      const hadTrailingSpace = /[ \t]$/.test(full);
      if (hadLeadingSpace && hadTrailingSpace && before && before !== "\n" && after && after !== "\n") {
        return " ";
      }
      return "";
    })
    .replace(/^[ \t]+|[ \t]+$/g, "");
}

export function isPresetActiveInPrompt(prompt: string, preset: CuratedPixaiStylePreset): boolean {
  const existing = new Set(extractPromptLoras(prompt).map((item) => item.target));
  return preset.tags.every((tag) => existing.has(tag.versionId));
}

export function togglePresetInPrompt(prompt: string, preset: CuratedPixaiStylePreset): string {
  const active = isPresetActiveInPrompt(prompt, preset);
  let next = prompt;
  // 切换预设画风时，先清理其它内置画风预设的标签，保留用户自己挂的角色 LoRA
  for (const candidate of ALL_CURATED_PRESETS) {
    for (const tag of candidate.tags) {
      next = removePromptLora(next, tag.versionId);
    }
  }
  if (active) return next;
  for (const tag of preset.tags) {
    next = upsertPromptLora(next, tag.versionId, tag.weight);
  }
  return next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

function readNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function readThumbnail(record: Record<string, unknown>): string | null {
  const media = record.media;
  if (!isRecord(media)) return null;
  const thumb = readString(media, "thumbnailUrl") || readString(media, "publicUrl");
  return thumb.startsWith("https://") ? thumb : null;
}

function readTriggerWords(version: Record<string, unknown>): string | null {
  const extra = version.extra;
  if (!isRecord(extra)) return null;
  const words = readString(extra, "triggerWords");
  return words || null;
}

function parseLoraCard(raw: unknown, targetBaseType: PixaiLoraBaseType): PixaiLoraItem | null {
  if (!isRecord(raw)) return null;
  const flag = isRecord(raw.flag) ? raw.flag : null;
  if (flag?.shouldBlur === true) return null;
  const safetyScore = typeof raw.mediaSafetyScore === "number" ? raw.mediaSafetyScore : 9;
  if (safetyScore < 5) return null;
  const modelId = readString(raw, "id");
  const title = readString(raw, "title");
  if (!modelId || !title) return null;

  const baseTypes = Array.isArray(raw.loraBaseModelTypes)
    ? raw.loraBaseModelTypes.filter((item): item is string => typeof item === "string")
    : [];
  if (baseTypes.length > 0 && !baseTypes.includes(targetBaseType)) {
    return null;
  }

  const latest = isRecord(raw.latestAvailableVersion) ? raw.latestAvailableVersion : null;
  const latestId = (latest && readString(latest, "id")) || readString(raw, "latestAvailableVersionId");
  const latestBaseType = latest ? readString(latest, "loraBaseModelType") : "";
  const needsVersionResolution = !latestId || (Boolean(latestBaseType) && latestBaseType !== targetBaseType);

  return {
    modelId,
    versionId: latestId || modelId,
    versionName: (latest && readString(latest, "name")) || "最新版",
    title,
    category: readString(raw, "category") || "lora",
    thumbnailUrl: readThumbnail(raw) ?? (latest ? readThumbnail(latest) : null),
    likedCount: readNumber(raw, "likedCount"),
    refCount: readNumber(raw, "refCount"),
    triggerWords: latest ? readTriggerWords(latest) : null,
    needsVersionResolution,
  };
}

export async function fetchPixaiLorasFromBrowser(options: {
  keyword?: string;
  category?: PixaiLoraCategory;
  sort?: PixaiLoraSort;
  limit?: number;
  offset?: number;
  baseType?: PixaiLoraBaseType;
  signal?: AbortSignal;
}): Promise<PixaiLoraItem[]> {
  const targetBaseType = options.baseType ?? PIXAI_TSUBAKI3_LORA_BASE_TYPE;
  const keyword = (options.keyword ?? "").trim();
  const limit = Math.min(36, Math.max(1, options.limit ?? 24));
  const offset = Math.max(0, options.offset ?? 0);
  const params = new URLSearchParams({
    usageType: "LORA",
    loraBaseModelTypes: targetBaseType,
    limit: String(limit),
    offset: String(offset),
  });

  let endpoint = "/v2/generation-model/browse";
  if (keyword) {
    endpoint = "/v2/generation-model/search";
    params.set("keyword", keyword);
  } else {
    params.set("sort", options.sort ?? "most-liked");
    if (options.category && options.category !== "all") {
      params.set("category", options.category);
    }
  }

  const timed = withTimeoutSignal(options.signal);
  let response: Response;
  try {
    response = await fetch(`${PIXAI_PUBLIC_API_BASE}${endpoint}?${params.toString()}`, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      signal: timed.signal,
    });
  } catch (error) {
    if (!options.signal?.aborted && timed.signal.aborted) {
      throw new Error("请求 PixAI 市场超时，请检查网络或稍后重试");
    }
    throw error;
  } finally {
    timed.cleanup();
  }
  if (!response.ok) {
    throw new Error(`PixAI 市场请求失败（HTTP ${response.status}）`);
  }
  const payload = (await response.json()) as unknown;
  const list = isRecord(payload) && Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];

  return list.map((raw) => parseLoraCard(raw, targetBaseType)).filter((item): item is PixaiLoraItem => item !== null);
}

function baseTypeLabel(baseType: PixaiLoraBaseType): string {
  return baseType === PIXAI_SDXL_LORA_BASE_TYPE ? "WAI Illustrious（SDXL）" : "Tsubaki.3（MMDIT26B）";
}

export async function resolveCompatiblePixaiLoraVersion(
  inputOrItem: string | PixaiLoraItem,
  signal?: AbortSignal,
  targetBaseType: PixaiLoraBaseType = PIXAI_TSUBAKI3_LORA_BASE_TYPE,
): Promise<{ versionId: string; title: string; triggerWords: string | null }> {
  if (typeof inputOrItem !== "string") {
    if (!inputOrItem.needsVersionResolution) {
      return {
        versionId: inputOrItem.versionId,
        title: inputOrItem.title,
        triggerWords: inputOrItem.triggerWords,
      };
    }
    return fetchCompatibleVersionForModelId(inputOrItem.modelId, inputOrItem.title, targetBaseType, signal);
  }

  const trimmed = inputOrItem.trim();
  if (!trimmed) throw new Error("请输入 PixAI LoRA 链接或 ID");

  const urlMatch = trimmed.match(PIXAI_URL_IDS_RE);
  if (urlMatch) {
    const [, modelId, explicitVersionId] = urlMatch;
    if (explicitVersionId) {
      return verifyExactVersionId(explicitVersionId, targetBaseType, signal);
    }
    return fetchCompatibleVersionForModelId(modelId, `LoRA ${modelId}`, targetBaseType, signal);
  }

  if (/^\d{15,24}$/.test(trimmed)) {
    try {
      return await verifyExactVersionId(trimmed, targetBaseType, signal);
    } catch (firstError) {
      if (firstError instanceof Error && firstError.message.includes("不兼容")) {
        throw firstError;
      }
      return fetchCompatibleVersionForModelId(trimmed, `LoRA ${trimmed}`, targetBaseType, signal);
    }
  }

  throw new Error("请输入有效的 PixAI 模型链接（https://pixai.art/model/...）或数字 ID");
}

async function verifyExactVersionId(
  versionId: string,
  targetBaseType: PixaiLoraBaseType,
  signal?: AbortSignal,
): Promise<{ versionId: string; title: string; triggerWords: string | null }> {
  const timed = withTimeoutSignal(signal);
  let response: Response;
  try {
    response = await fetch(`${PIXAI_PUBLIC_API_BASE}/v2/generation-model-version/${encodeURIComponent(versionId)}`, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      signal: timed.signal,
    });
  } catch (error) {
    if (!signal?.aborted && timed.signal.aborted) {
      throw new Error("校验 PixAI 版本超时，请稍后重试");
    }
    throw error;
  } finally {
    timed.cleanup();
  }
  if (!response.ok) {
    throw new Error("未找到该版本 ID");
  }
  const version = (await response.json()) as unknown;
  if (!isRecord(version) || !readString(version, "id")) {
    throw new Error("版本数据无效");
  }
  const baseType = readString(version, "loraBaseModelType");
  if (baseType && baseType !== targetBaseType) {
    const modelId = readString(version, "modelId");
    if (modelId) {
      return fetchCompatibleVersionForModelId(modelId, readString(version, "modelTitle") || `LoRA ${versionId}`, targetBaseType, signal);
    }
    throw new Error(`该 LoRA 基于 ${baseType} 训练，与 ${baseTypeLabel(targetBaseType)} 不兼容`);
  }
  return {
    versionId: readString(version, "id"),
    title: readString(version, "modelTitle") || readString(version, "name") || `LoRA ${versionId}`,
    triggerWords: readTriggerWords(version),
  };
}

async function fetchCompatibleVersionForModelId(
  modelId: string,
  fallbackTitle: string,
  targetBaseType: PixaiLoraBaseType,
  signal?: AbortSignal,
): Promise<{ versionId: string; title: string; triggerWords: string | null }> {
  const timed = withTimeoutSignal(signal);
  let response: Response;
  try {
    response = await fetch(`${PIXAI_PUBLIC_API_BASE}/v2/generation-model/${encodeURIComponent(modelId)}/versions`, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      signal: timed.signal,
    });
  } catch (error) {
    if (!signal?.aborted && timed.signal.aborted) {
      throw new Error("读取 PixAI 模型版本超时，请稍后重试");
    }
    throw error;
  } finally {
    timed.cleanup();
  }
  if (!response.ok) {
    throw new Error(`无法读取模型 ${modelId} 的版本列表（HTTP ${response.status}）`);
  }
  const payload = (await response.json()) as unknown;
  const versions = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.data)
      ? payload.data
      : [];

  for (const item of versions) {
    if (!isRecord(item)) continue;
    const id = readString(item, "id");
    const baseType = readString(item, "loraBaseModelType");
    if (id && baseType === targetBaseType) {
      return {
        versionId: id,
        title: readString(item, "modelTitle") || fallbackTitle,
        triggerWords: readTriggerWords(item),
      };
    }
  }
  throw new Error(`该 LoRA 没有兼容 ${baseTypeLabel(targetBaseType)} 的版本，请换一个对应底座的 LoRA`);
}
