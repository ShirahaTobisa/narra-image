import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PixaiLoraBar } from "@/components/create/parts/pixai-lora-bar";
import {
  CURATED_PIXAI_STYLE_PRESETS,
  extractPromptLoras,
  fetchPixaiLorasFromBrowser,
  resolveCompatiblePixaiLoraVersion,
  togglePresetInPrompt,
} from "@/lib/pixai-client-loras";
import { filterBuiltinPixaiPrompts, PIXAI_BUILTIN_PROMPTS } from "@/lib/prompts/builtin-pixai-prompts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Harness({ initialPrompt = "1girl, starry sky", hasReferenceImages = false, isPending = false }) {
  const [prompt, setPrompt] = useState(initialPrompt);
  return (
    <div>
      <PixaiLoraBar
        prompt={prompt}
        onChangePrompt={setPrompt}
        hasReferenceImages={hasReferenceImages}
        isPending={isPending}
      />
      <output data-testid="prompt-output">{prompt}</output>
    </div>
  );
}

describe("PixAI client CORS LoRA helpers & UI bar", () => {
  it("toggles curated style presets cleanly while preserving custom character LoRAs", () => {
    let prompt = "1girl, miku <lora:2057146019557258746:0.75>";
    prompt = togglePresetInPrompt(prompt, CURATED_PIXAI_STYLE_PRESETS[0]);
    expect(extractPromptLoras(prompt).map((x) => x.target)).toEqual([
      "2057146019557258746",
      "2074026499546343094",
      "2044126797069877748",
    ]);

    // 切换到另一套预设时自动替换旧画风预设，不动用户的角色 LoRA
    prompt = togglePresetInPrompt(prompt, CURATED_PIXAI_STYLE_PRESETS[2]);
    expect(extractPromptLoras(prompt).map((x) => x.target)).toEqual([
      "2057146019557258746",
      "2057480791351181110",
    ]);

    // 再次点击同一预设取消画风
    prompt = togglePresetInPrompt(prompt, CURATED_PIXAI_STYLE_PRESETS[2]);
    expect(extractPromptLoras(prompt).map((x) => x.target)).toEqual(["2057146019557258746"]);
  });

  it("fetches MMDIT26B LoRAs via browser CORS and resolves mixed-base models to their MMDIT26B version", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/v2/generation-model/browse")) {
        expect(url).toContain("usageType=LORA");
        expect(url).toContain("loraBaseModelTypes=MMDIT26B_MODEL");
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "1995024295025788979",
                title: "Direct Tsubaki3 Style",
                category: "style",
                likedCount: 3200,
                refCount: 98000,
                loraBaseModelTypes: ["MMDIT26B_MODEL"],
                latestAvailableVersionId: "2057480791351181110",
                media: { thumbnailUrl: "https://images-ng.pixai.art/images/thumb/a" },
                latestAvailableVersion: {
                  id: "2057480791351181110",
                  name: "v1",
                  loraBaseModelType: "MMDIT26B_MODEL",
                  extra: { triggerWords: "niji7_glow" },
                },
              },
              {
                id: "2085268463691198410",
                title: "Mixed Base LoRA",
                category: "style",
                likedCount: 500,
                refCount: 1200,
                loraBaseModelTypes: ["MMDIT26B_MODEL", "MMDIT26A_MODEL"],
                latestAvailableVersionId: "2085402084313481527",
                latestAvailableVersion: {
                  id: "2085402084313481527",
                  name: "v2-26A",
                  loraBaseModelType: "MMDIT26A_MODEL",
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/v2/generation-model/2085268463691198410/versions")) {
        return new Response(
          JSON.stringify([
            { id: "2085402084313481527", modelTitle: "Mixed Base LoRA", loraBaseModelType: "MMDIT26A_MODEL" },
            { id: "2085268464467144671", modelTitle: "Mixed Base LoRA", loraBaseModelType: "MMDIT26B_MODEL" },
          ]),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const list = await fetchPixaiLorasFromBrowser({ category: "style", sort: "most-liked" });
    expect(list).toHaveLength(2);
    expect(list[0].needsVersionResolution).toBe(false);
    expect(list[1].needsVersionResolution).toBe(true);

    const resolved = await resolveCompatiblePixaiLoraVersion(list[1]);
    expect(resolved.versionId).toBe("2085268464467144671");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("renders mutual-exclusion warning when reference images and <lora:...> coexist, and inserts LoRA from browser drawer", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: "1866815077881292352",
              title: "Miku Tsubaki3",
              category: "character",
              likedCount: 1500,
              refCount: 45000,
              loraBaseModelTypes: ["MMDIT26B_MODEL"],
              latestAvailableVersionId: "2057146019557258746",
              latestAvailableVersion: {
                id: "2057146019557258746",
                name: "v3",
                loraBaseModelType: "MMDIT26B_MODEL",
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const { unmount } = render(
      <Harness initialPrompt="1girl <lora:2057480791351181110:0.65>" hasReferenceImages={true} />,
    );
    expect(screen.getByText(/图生图与 LoRA 互斥提醒/)).toBeTruthy();
    unmount();

    render(<Harness initialPrompt="1girl, solo" hasReferenceImages={false} />);
    fireEvent.click(screen.getByRole("button", { name: /搜 PixAI LoRA 库/ }));

    await waitFor(() => {
      expect(screen.getByText("Miku Tsubaki3")).toBeTruthy();
    });
    fireEvent.click(screen.getByText("Miku Tsubaki3"));

    await waitFor(() => {
      expect(screen.getByTestId("prompt-output").textContent).toContain("<lora:2057146019557258746:0.65>");
    });
  });

  it("preserves newlines in prompt when toggling presets and never overwrites concurrent typing while resolving a LoRA", async () => {
    const multiLine = "1girl, solo,\n\nstanding under cherry blossoms";
    const withPreset = togglePresetInPrompt(multiLine, CURATED_PIXAI_STYLE_PRESETS[2]);
    expect(withPreset).toContain("1girl, solo,\n\nstanding under cherry blossoms");
    const restored = togglePresetInPrompt(withPreset, CURATED_PIXAI_STYLE_PRESETS[2]);
    expect(restored).toBe(multiLine);

    let resolveVersionFetch!: (res: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/v2/generation-model/browse")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: [
                {
                  id: "2085268463691198410",
                  title: "Slow Mixed LoRA",
                  category: "style",
                  likedCount: 100,
                  refCount: 200,
                  loraBaseModelTypes: ["MMDIT26B_MODEL", "MMDIT26A_MODEL"],
                  latestAvailableVersionId: "2085402084313481527",
                  latestAvailableVersion: { id: "2085402084313481527", loraBaseModelType: "MMDIT26A_MODEL" },
                },
                {
                  id: "9999999999999999999",
                  title: "Blurred NSFW LoRA",
                  category: "character",
                  flag: { shouldBlur: true },
                  loraBaseModelTypes: ["MMDIT26B_MODEL"],
                  latestAvailableVersionId: "9999999999999999998",
                },
              ],
            }),
            { status: 200 },
          ),
        );
      }
      return new Promise<Response>((resolve) => {
        resolveVersionFetch = resolve;
      });
    });

    function ConcurrentHarness() {
      const [prompt, setPrompt] = useState("1girl");
      return (
        <div>
          <textarea aria-label="主提示词" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          <PixaiLoraBar prompt={prompt} onChangePrompt={setPrompt} hasReferenceImages={false} isPending={false} />
          <output data-testid="concurrent-output">{prompt}</output>
        </div>
      );
    }

    render(<ConcurrentHarness />);
    fireEvent.click(screen.getByRole("button", { name: /搜 PixAI LoRA 库/ }));
    await waitFor(() => expect(screen.getByText("Slow Mixed LoRA")).toBeTruthy());
    // 被标记 shouldBlur=true 的卡片必须已被过滤
    expect(screen.queryByText("Blurred NSFW LoRA")).toBeNull();

    // 点击需要异步解析 /versions 的卡片
    fireEvent.click(screen.getByText("Slow Mixed LoRA"));
    // 在请求尚未返回期间，用户继续在输入框打字
    fireEvent.change(screen.getByLabelText("主提示词"), { target: { value: "1girl, newly typed words" } });

    // 此时 PixAI 返回结果
    resolveVersionFetch(
      new Response(
        JSON.stringify([{ id: "2085268464467144671", modelTitle: "Slow Mixed LoRA", loraBaseModelType: "MMDIT26B_MODEL" }]),
        { status: 200 },
      ),
    );

    await waitFor(() => {
      const finalPrompt = screen.getByTestId("concurrent-output").textContent ?? "";
      expect(finalPrompt).toContain("1girl, newly typed words");
      expect(finalPrompt).toContain("<lora:2085268464467144671:0.65>");
    });
  });

  it("switches presets and market baseType to SDXL_MODEL when model=wai-illustrious", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      expect(url).toContain("loraBaseModelTypes=SDXL_MODEL");
      return new Response(
        JSON.stringify({
          data: [
            {
              id: "1865168790860785509",
              title: "Yume335 Illustrious Style",
              category: "style",
              likedCount: 7200,
              refCount: 90000,
              loraBaseModelTypes: ["SDXL_MODEL"],
              latestAvailableVersionId: "1865175337508422524",
              latestAvailableVersion: {
                id: "1865175337508422524",
                name: "v1.0",
                loraBaseModelType: "SDXL_MODEL",
              },
            },
          ],
        }),
        { status: 200 },
      );
    });

    function WaiHarness() {
      const [prompt, setPrompt] = useState("1girl, solo");
      return (
        <div>
          <PixaiLoraBar
            model="wai-illustrious"
            prompt={prompt}
            onChangePrompt={setPrompt}
            hasReferenceImages={false}
            isPending={false}
          />
          <output data-testid="wai-output">{prompt}</output>
        </div>
      );
    }

    render(<WaiHarness />);
    expect(screen.getByText("梦幻精绘同人")).toBeTruthy();
    fireEvent.click(screen.getByText("梦幻精绘同人"));
    expect(screen.getByTestId("wai-output").textContent).toContain("<lora:1865175337508422524:0.65>");

    fireEvent.click(screen.getByRole("button", { name: /搜 PixAI LoRA 库/ }));
    await waitFor(() => expect(screen.getByText("Yume335 Illustrious Style")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalled();
  });

  it("provides curated builtin PixAI prompts with recommendedModel=tsubaki-3-flash and native 2K sizes", () => {
    expect(PIXAI_BUILTIN_PROMPTS.length).toBeGreaterThanOrEqual(6);
    for (const item of PIXAI_BUILTIN_PROMPTS) {
      expect(item.recommendedModel).toBe("tsubaki-3-flash");
      expect(["1152x1744", "1744x1152"]).toContain(item.recommendedSize);
    }
    expect(filterBuiltinPixaiPrompts({ keyword: "Galgame" })).toHaveLength(1);
  });
});
