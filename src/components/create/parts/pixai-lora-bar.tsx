"use client";

/* eslint-disable @next/next/no-img-element */

import {
  Check,
  Clock,
  ExternalLink,
  Heart,
  Link2,
  Loader2,
  Palette,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { getPixaiLoraBaseType } from "@/lib/generation/model-limits";
import {
  CURATED_PIXAI_SDXL_STYLE_PRESETS,
  CURATED_PIXAI_STYLE_PRESETS,
  extractPromptLoras,
  fetchPixaiLorasFromBrowser,
  getCuratedPixaiPresetsForBaseType,
  isPresetActiveInPrompt,
  PIXAI_SDXL_LORA_BASE_TYPE,
  removePromptLora,
  resolveCompatiblePixaiLoraVersion,
  togglePresetInPrompt,
  upsertPromptLora,
  type PixaiLoraCategory,
  type PixaiLoraItem,
  type PixaiLoraSort,
} from "@/lib/pixai-client-loras";

type PixaiLoraBarProps = {
  model?: string;
  prompt: string;
  onChangePrompt: (nextPrompt: string) => void;
  hasReferenceImages: boolean;
  isPending: boolean;
};

const CATEGORY_TABS: ReadonlyArray<{ value: PixaiLoraCategory; label: string }> = [
  { value: "all", label: "全部" },
  { value: "style", label: "画风" },
  { value: "character", label: "角色" },
  { value: "clothing", label: "服饰" },
  { value: "detail", label: "细节" },
  { value: "pose", label: "姿态" },
  { value: "background", label: "背景" },
];

const SORT_OPTIONS: ReadonlyArray<{ value: PixaiLoraSort; label: string }> = [
  { value: "most-liked", label: "最多点赞" },
  { value: "most-used", label: "最多使用" },
  { value: "trending", label: "近期热门" },
  { value: "newest", label: "最新上传" },
];

function formatCompactCount(count: number): string {
  if (count >= 10000) return `${(count / 10000).toFixed(1)}w`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return String(count);
}

export function PixaiLoraBar({
  model,
  prompt,
  onChangePrompt,
  hasReferenceImages,
  isPending,
}: PixaiLoraBarProps) {
  const baseType = getPixaiLoraBaseType(model);
  const isSdxl = baseType === PIXAI_SDXL_LORA_BASE_TYPE;
  const curatedPresets = getCuratedPixaiPresetsForBaseType(baseType);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState<PixaiLoraCategory>("style");
  const [sort, setSort] = useState<PixaiLoraSort>("most-liked");
  const [weight, setWeight] = useState(0.65);
  const [items, setItems] = useState<PixaiLoraItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [directInput, setDirectInput] = useState("");
  const [directBusy, setDirectBusy] = useState(false);
  const [directFeedback, setDirectFeedback] = useState<string | null>(null);

  // 异步版本解析返回时始终基于用户最新输入的 prompt 合并，绝不覆盖等待期间刚敲进去的字。
  const latestPromptRef = useRef(prompt);
  useEffect(() => {
    latestPromptRef.current = prompt;
  }, [prompt]);

  const [knownTitles, setKnownTitles] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const preset of [...CURATED_PIXAI_STYLE_PRESETS, ...CURATED_PIXAI_SDXL_STYLE_PRESETS]) {
      for (const tag of preset.tags) {
        initial[tag.versionId] = preset.label;
      }
    }
    return initial;
  });

  const activeLoras = useMemo(() => extractPromptLoras(prompt), [prompt]);
  const activeVersionSet = useMemo(() => new Set(activeLoras.map((item) => item.target)), [activeLoras]);
  const presetVersionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const preset of curatedPresets) {
      for (const tag of preset.tags) ids.add(tag.versionId);
    }
    return ids;
  }, [curatedPresets]);
  const customActiveLoras = useMemo(
    () => activeLoras.filter((item) => !presetVersionIds.has(item.target)),
    [activeLoras, presetVersionIds],
  );

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!browserOpen) return;
    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setFetchError(null);
      fetchPixaiLorasFromBrowser({
        keyword,
        category,
        sort,
        limit: 24,
        baseType,
        signal: controller.signal,
      })
        .then((list) => {
          if (controller.signal.aborted) return;
          setItems(list);
          setKnownTitles((prev) => {
            const next = { ...prev };
            for (const item of list) {
              if (!item.needsVersionResolution) next[item.versionId] = item.title;
            }
            return next;
          });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setFetchError(err instanceof Error ? err.message : "浏览器连接 PixAI 市场失败，请检查网络或直接粘贴 ID");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, keyword.trim() ? 280 : 40);

    return () => {
      window.clearTimeout(timer);
    };
  }, [browserOpen, keyword, category, sort, baseType]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleSelectMarketItem(item: PixaiLoraItem) {
    setActionError(null);
    if (!item.needsVersionResolution && activeVersionSet.has(item.versionId)) {
      const next = removePromptLora(latestPromptRef.current, item.versionId);
      latestPromptRef.current = next;
      onChangePrompt(next);
      return;
    }
    const targetWeight = weight;
    setResolvingId(item.modelId);
    try {
      const resolved = await resolveCompatiblePixaiLoraVersion(item, undefined, baseType);
      setKnownTitles((prev) => ({ ...prev, [resolved.versionId]: resolved.title }));
      const currentPrompt = latestPromptRef.current;
      const currentTargets = new Set(extractPromptLoras(currentPrompt).map((entry) => entry.target));
      const next = currentTargets.has(resolved.versionId)
        ? removePromptLora(currentPrompt, resolved.versionId)
        : upsertPromptLora(currentPrompt, resolved.versionId, targetWeight);
      latestPromptRef.current = next;
      onChangePrompt(next);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "解析兼容版本失败");
    } finally {
      setResolvingId(null);
    }
  }

  async function handleAddDirectLink() {
    const raw = directInput.trim();
    if (!raw) return;
    const targetWeight = weight;
    setDirectBusy(true);
    setDirectFeedback(null);
    setActionError(null);
    try {
      const resolved = await resolveCompatiblePixaiLoraVersion(raw, undefined, baseType);
      setKnownTitles((prev) => ({ ...prev, [resolved.versionId]: resolved.title }));
      const next = upsertPromptLora(latestPromptRef.current, resolved.versionId, targetWeight);
      latestPromptRef.current = next;
      onChangePrompt(next);
      setDirectInput("");
      setDirectFeedback(`已挂载：${resolved.title}`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "链接或 ID 校验失败");
    } finally {
      setDirectBusy(false);
    }
  }

  return (
    <div className="relative z-10 mx-3 mt-2.5 space-y-2 sm:mx-5 sm:mt-3">
      {/* 图生图 + LoRA 互斥实时防呆提醒（统一使用站内 Alert 组件） */}
      {hasReferenceImages && activeLoras.length > 0 && (
        <Alert variant="warning" className="px-3 py-2 text-xs">
          <strong>图生图与 LoRA 互斥提醒：</strong>当前已添加参考图，PixAI 上游 Tsubaki.3 在参考图模式下会自动锁定原图人设与画风，提示词中的{" "}
          <code className="rounded bg-amber-500/15 px-1 py-0.5 font-mono text-[11px]">&lt;lora:...&gt;</code>{" "}
          将被自动忽略（想生效 LoRA 请切回「文生图」并移除参考图）。
        </Alert>
      )}

      {/* 严选一键画风胶囊栏 + PixAI LoRA 市场开关 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 pr-1 text-[11px] font-semibold text-[var(--ink-soft)]">
          <Palette className="size-3.5 text-[var(--accent)]" />
          一键画风
        </span>

        {curatedPresets.map((preset) => {
          const active = isPresetActiveInPrompt(prompt, preset);
          return (
            <button
              key={preset.id}
              type="button"
              disabled={hasReferenceImages}
              title={hasReferenceImages ? "参考图模式下画风 LoRA 不生效" : preset.hint}
              onClick={() => {
                const next = togglePresetInPrompt(latestPromptRef.current, preset);
                latestPromptRef.current = next;
                onChangePrompt(next);
              }}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white shadow-sm"
                  : "border-[var(--line)] bg-[var(--paper-warm)]/75 text-[var(--ink-soft)] hover:border-[var(--accent)]/60 hover:text-[var(--ink)]"
              } disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer`}
            >
              {active && <Check className="size-3" />}
              <span>{preset.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          disabled={hasReferenceImages}
          title={hasReferenceImages ? "参考图模式下 LoRA 不生效，切回文生图即可浏览 PixAI LoRA 市场" : "由您的浏览器直接访问 PixAI 实时检索角色/画风 LoRA"}
          onClick={() => setBrowserOpen((open) => !open)}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all ${
            browserOpen
              ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--on-ink)] shadow-sm"
              : "border-dashed border-[var(--accent)]/60 bg-[var(--accent)]/8 text-[var(--accent)] hover:bg-[var(--accent)]/15"
          } disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer`}
        >
          <Search className="size-3" />
          <span>搜 PixAI LoRA 库</span>
        </button>

        {/* 已挂载的自定义角色/额外 LoRA 标签展示，点 × 一键摘除 */}
        {customActiveLoras.map((lora) => (
          <span
            key={lora.raw}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]"
            title={lora.raw}
          >
            <Sparkles className="size-2.5" />
            <span className="max-w-[9rem] truncate">
              {knownTitles[lora.target] ?? `LoRA ${lora.target.slice(-6)}`} ({lora.weight})
            </span>
            <button
              type="button"
              onClick={() => {
                const next = removePromptLora(latestPromptRef.current, lora.target);
                latestPromptRef.current = next;
                onChangePrompt(next);
              }}
              className="rounded-full p-0.5 hover:bg-[var(--accent)]/20 cursor-pointer"
              aria-label={`移除 ${lora.target}`}
            >
              <X className="size-2.5" />
            </button>
          </span>
        ))}
      </div>

      {/* 排队耗时温馨提示（仅在出图中或挂载了自定义 LoRA 时轻量展示，平时不刷屏） */}
      {(isPending || activeLoras.length > 0) && !hasReferenceImages && (
        <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-soft)]">
          <Clock className="size-3 shrink-0 text-[var(--accent)]" />
          <span>
            常规出图约 10~20 秒；若挂载了冷门 LoRA 或遇晚高峰队列，节点加载权重可能需要 30~60 秒，请耐心等待无需重复提交。
          </span>
        </p>
      )}

      {/* 浏览器端 CORS 直连 PixAI LoRA 探索抽屉 */}
      {browserOpen && !hasReferenceImages && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--paper)]/96 p-3.5 shadow-[0_14px_36px_rgba(33,23,15,0.12)] backdrop-blur-xl sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)]/70 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--ink)]">
                {isSdxl ? "PixAI WAI Illustrious（SDXL）兼容 LoRA 市场" : "PixAI Tsubaki.3 兼容 LoRA 市场"}
              </span>
              <span className="rounded-full bg-[var(--accent)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                浏览器直连 · 自动过滤不兼容旧版
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBrowserOpen(false)}
              className="rounded-full p-1 text-[var(--ink-soft)] hover:bg-[var(--surface-strong)] hover:text-[var(--ink)] cursor-pointer"
              aria-label="关闭 LoRA 市场"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* 搜索 + 排序 + 默认挂载权重 */}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="搜角色英文/日文名或画风（如 miku、frieren、blue archive、watercolor）..."
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)]/70 py-1.5 pl-8 pr-7 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
              {keyword && (
                <button
                  type="button"
                  onClick={() => setKeyword("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  aria-label="清空搜索词"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            {!keyword.trim() && (
              <select
                aria-label="LoRA 排序"
                value={sort}
                onChange={(e) => setSort(e.target.value as PixaiLoraSort)}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/70 px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            )}

            <label className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)]/70 px-2.5 py-1 text-[11px] text-[var(--ink-soft)]">
              <span className="shrink-0">权重 {weight.toFixed(2)}</span>
              <input
                aria-label="LoRA 挂载权重"
                type="range"
                min={0.2}
                max={1.1}
                step={0.05}
                value={weight}
                onChange={(e) => setWeight(Number(e.target.value))}
                className="w-20 accent-[var(--accent)]"
              />
            </label>
          </div>

          {/* 分类标签（未输入搜索词时生效） */}
          {!keyword.trim() && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {CATEGORY_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setCategory(tab.value)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    category === tab.value
                      ? "bg-[var(--ink)] text-[var(--on-ink)]"
                      : "bg-[var(--surface-strong)]/60 text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* 粘贴任意 PixAI 模型链接或 ID 一键转码 */}
          <div className="mt-2.5 flex flex-col gap-1.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--ink-soft)]" />
              <input
                type="text"
                value={directInput}
                onChange={(e) => setDirectInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleAddDirectLink();
                  }
                }}
                placeholder="或直接粘贴 https://pixai.art/model/... 链接 / 数字 ID 自动校验并插入"
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)]/50 py-1.5 pl-8 pr-3 text-xs text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              type="button"
              disabled={!directInput.trim() || directBusy}
              onClick={() => void handleAddDirectLink()}
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {directBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              <span>校验并添加</span>
            </button>
          </div>

          {directFeedback && (
            <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">{directFeedback}</p>
          )}

          {/* 单张卡片版本解析失败或粘贴链接错误：独立 Alert 条展示，绝不盖住已有卡片列表 */}
          {actionError && (
            <Alert variant="error" onDismiss={() => setActionError(null)} className="mt-2.5 px-3 py-2 text-xs">
              {actionError}
            </Alert>
          )}

          {/* 卡片列表区 */}
          <div className="mt-3 max-h-64 overflow-y-auto pr-1">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-[var(--ink-soft)]">
                <Loader2 className="size-4 animate-spin text-[var(--accent)]" />
                <span>正在从 PixAI 拉取兼容 LoRA...</span>
              </div>
            ) : fetchError ? (
              <Alert variant="error" className="px-3 py-2.5 text-xs">
                <p>{fetchError}</p>
                <p className="mt-1 opacity-80">
                  提示：若您所在网络无法直连 api.pixai.art，仍可直接使用上方的「一键画风」或手填 ID（服务端网关会自动解析）。
                </p>
              </Alert>
            ) : items.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--ink-soft)]">
                {isSdxl
                  ? "未找到支持 WAI Illustrious（SDXL）的匹配 LoRA，建议尝试英文或日文原名搜索。"
                  : "未找到支持 Tsubaki.3（MMDIT26B）的匹配 LoRA，建议尝试英文或日文原名搜索。"}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {items.map((item) => {
                  const selected = !item.needsVersionResolution && activeVersionSet.has(item.versionId);
                  const resolving = resolvingId === item.modelId;
                  return (
                    <div
                      key={item.modelId}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent)]/8 ring-1 ring-[var(--accent)]"
                          : "border-[var(--line)] bg-[var(--paper-warm)]/60 hover:border-[var(--accent)]/60"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={resolving}
                        onClick={() => void handleSelectMarketItem(item)}
                        className="flex flex-1 flex-col text-left cursor-pointer"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--surface-strong)]">
                          {item.thumbnailUrl ? (
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="grid size-full place-items-center text-[11px] text-[var(--ink-soft)]">
                              无预览
                            </div>
                          )}
                          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2 pb-1.5 pt-4 text-[10px] text-white">
                            <span className="inline-flex items-center gap-0.5">
                              <Heart className="size-2.5 fill-current text-rose-400" />
                              {formatCompactCount(item.likedCount)}
                            </span>
                            <span>{formatCompactCount(item.refCount)} 次使用</span>
                          </div>
                          {selected && (
                            <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                              <Check className="size-2.5" />
                              已选
                            </span>
                          )}
                          {resolving && (
                            <div className="absolute inset-0 grid place-items-center bg-black/45 text-white">
                              <Loader2 className="size-4 animate-spin" />
                            </div>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col justify-between p-2">
                          <p className="line-clamp-1 text-xs font-semibold text-[var(--ink)]" title={item.title}>
                            {item.title}
                          </p>
                          <p className="mt-0.5 line-clamp-1 text-[10px] text-[var(--ink-soft)]">
                            {item.triggerWords ? `触发词自动注入: ${item.triggerWords}` : `版本: ${item.versionName}`}
                          </p>
                        </div>
                      </button>
                      <a
                        href={`https://pixai.art/model/${item.modelId}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="在 PixAI 查看详情"
                        className="absolute right-1.5 top-1.5 rounded-full bg-black/55 p-1 text-white/90 opacity-85 transition sm:pointer-events-none sm:opacity-0 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100 hover:bg-black/80"
                      >
                        <ExternalLink className="size-2.5" />
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
