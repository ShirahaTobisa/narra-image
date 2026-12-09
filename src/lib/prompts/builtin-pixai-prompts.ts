import type { PromptLibraryPrompt, PromptLibrarySourceOption } from "@/lib/prompts/types";

export const PIXAI_BUILTIN_SOURCE_SLUG = "pixai-tsubaki3-curated";

export const PIXAI_BUILTIN_SOURCE_OPTION: PromptLibrarySourceOption = {
  id: "builtin_pixai_tsubaki3",
  slug: PIXAI_BUILTIN_SOURCE_SLUG,
  name: "PixAI 二次元精选 (Tsubaki.3)",
  itemCount: 6,
};

const FIXED_TIMESTAMP = "2026-12-01T00:00:00.000Z";

const SOURCE_META = {
  id: PIXAI_BUILTIN_SOURCE_OPTION.id,
  name: PIXAI_BUILTIN_SOURCE_OPTION.name,
  slug: PIXAI_BUILTIN_SOURCE_SLUG,
  sourceUrl: "https://pixai.art",
};

export const PIXAI_BUILTIN_PROMPTS: readonly PromptLibraryPrompt[] = [
  {
    id: "builtin_pixai_1",
    title: "星夜露台 · 瓷肌光泽精绘立绘",
    prompt:
      "1girl, silver long hair, amethyst eyes, white off-shoulder evening dress, leaning on balcony railing, starry night sky, city lights bokeh, gentle breeze, luminous porcelain skin, detailed hair highlights, masterpiece anime CG <lora:2074026499546343094:0.55> <lora:2044126797069877748:0.4>",
    coverUrl: "https://images-ng.pixai.art/images/thumb/1b50e7d2-b880-4231-83ec-7ba50f8bcfaf",
    preview: null,
    previewUrls: ["https://images-ng.pixai.art/images/thumb/1b50e7d2-b880-4231-83ec-7ba50f8bcfaf"],
    tags: ["二次元", "PixAI", "立绘", "瓷肌光泽"],
    source: SOURCE_META,
    sourceUrl: "https://pixai.art/model/2073913543849468509",
    recommendedModel: "tsubaki-3-flash",
    recommendedSize: "1152x1744",
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
  },
  {
    id: "builtin_pixai_2",
    title: "放课后窗边微风 · 清透柔光同人风",
    prompt:
      "1girl, light brown bob hair, amber eyes, japanese sailor school uniform, sitting by classroom window, golden hour sunlight, sheer white curtains blowing in wind, floating dust motes, soft pastel palette, tender smile <lora:2057127634749595089:0.65> <lora:2044126778199703636:0.35>",
    coverUrl: "https://images-ng.pixai.art/images/thumb/f1a2e7bb-8cae-45d6-8ddc-c24d584aea20",
    preview: null,
    previewUrls: ["https://images-ng.pixai.art/images/thumb/f1a2e7bb-8cae-45d6-8ddc-c24d584aea20"],
    tags: ["二次元", "PixAI", "日常", "清透柔光"],
    source: SOURCE_META,
    sourceUrl: "https://pixai.art/model/2056923717508886052",
    recommendedModel: "tsubaki-3-flash",
    recommendedSize: "1152x1744",
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
  },
  {
    id: "builtin_pixai_3",
    title: "霓虹雨夜斩击 · Niji7 高对比光影",
    prompt:
      "1girl, black twin-tails, crimson glowing eyes, cyberpunk tactical jacket, holding katana with blue electric sparks, rain-soaked neon alley at night, dramatic rim lighting, dynamic low angle, intense expression, flying water droplets <lora:2057480791351181110:0.65>",
    coverUrl: "https://images-ng.pixai.art/images/thumb/1d1fcd8e-28b5-4df8-9f3a-47fb8b27d21a",
    preview: null,
    previewUrls: ["https://images-ng.pixai.art/images/thumb/1d1fcd8e-28b5-4df8-9f3a-47fb8b27d21a"],
    tags: ["二次元", "PixAI", "战斗", "Niji7光影"],
    source: SOURCE_META,
    sourceUrl: "https://pixai.art/model/1995024295025788979",
    recommendedModel: "tsubaki-3-flash",
    recommendedSize: "1152x1744",
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
  },
  {
    id: "builtin_pixai_4",
    title: "夏日海岬铁道 · 剧场版动画赛璐珞横幅 CG",
    prompt:
      "1girl, straw hat held against sea breeze, white sundress, standing at coastal railway crossing, sparkling turquoise ocean in background, towering cumulus clouds, deep blue summer sky, anime movie key visual, crisp cel shading <lora:2057377553972317933:0.6> <lora:2044126778199703636:0.35>",
    coverUrl: "https://images-ng.pixai.art/images/thumb/e7f8cad1-bea9-424a-80ee-6126cc692815",
    preview: null,
    previewUrls: ["https://images-ng.pixai.art/images/thumb/e7f8cad1-bea9-424a-80ee-6126cc692815"],
    tags: ["二次元", "PixAI", "横版CG", "赛璐珞"],
    source: SOURCE_META,
    sourceUrl: "https://pixai.art/model/1933660103846746642",
    recommendedModel: "tsubaki-3-flash",
    recommendedSize: "1744x1152",
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
  },
  {
    id: "builtin_pixai_5",
    title: "午后红茶速写 · 灵动手绘线稿质感",
    prompt:
      "1girl, messy braided blonde hair, emerald eyes, oversized knit cardigan, holding porcelain teacup in vintage botanical cafe, expressive hand-drawn pencil linework, delicate watercolor washes, artistic indie doujinshi cover <lora:2057153030139801182:0.55>",
    coverUrl: "https://images-ng.pixai.art/images/thumb/69a5396d-ae10-4db7-90cf-2cdb5ca588d9",
    preview: null,
    previewUrls: ["https://images-ng.pixai.art/images/thumb/69a5396d-ae10-4db7-90cf-2cdb5ca588d9"],
    tags: ["二次元", "PixAI", "手绘线稿", "文艺"],
    source: SOURCE_META,
    sourceUrl: "https://pixai.art/model/1882952774027762619",
    recommendedModel: "tsubaki-3-flash",
    recommendedSize: "1152x1744",
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
  },
  {
    id: "builtin_pixai_6",
    title: "樱庭学院告白 · 王道商业 Galgame 视觉",
    prompt:
      "1girl, long dark blue hair with white ribbon, violet eyes, blazer school uniform, holding love letter behind back, blooming cherry blossom courtyard, falling sakura petals, vibrant commercial visual novel CG, clean anime coloring <lora:2044126788760961351:0.6> <lora:2044126778199703636:0.3>",
    coverUrl: "https://images-ng.pixai.art/images/thumb/4fa8de0c-a870-4ce8-8ffd-d33de465fbc3",
    preview: null,
    previewUrls: ["https://images-ng.pixai.art/images/thumb/4fa8de0c-a870-4ce8-8ffd-d33de465fbc3"],
    tags: ["二次元", "PixAI", "Galgame", "立绘"],
    source: SOURCE_META,
    sourceUrl: "https://pixai.art/model/1975641958696601837",
    recommendedModel: "tsubaki-3-flash",
    recommendedSize: "1152x1744",
    createdAt: FIXED_TIMESTAMP,
    updatedAt: FIXED_TIMESTAMP,
  },
];

export function filterBuiltinPixaiPrompts(query: {
  keyword?: string;
  tags?: string[];
}): PromptLibraryPrompt[] {
  const kw = (query.keyword ?? "").trim().toLowerCase();
  const requiredTags = (query.tags ?? []).map((tag) => tag.trim().toLowerCase()).filter(Boolean);

  return PIXAI_BUILTIN_PROMPTS.filter((item) => {
    const itemLowerTags = item.tags.map((t) => t.toLowerCase());
    if (requiredTags.length > 0 && !requiredTags.every((tag) => itemLowerTags.includes(tag))) {
      return false;
    }
    if (!kw) return true;
    return (
      item.title.toLowerCase().includes(kw) ||
      item.prompt.toLowerCase().includes(kw) ||
      itemLowerTags.some((tag) => tag.includes(kw))
    );
  });
}
