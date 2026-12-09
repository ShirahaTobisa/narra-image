import { randomUUID } from "node:crypto";
import { GENERATION_UPLOAD_TOO_LARGE } from "@/lib/generation/limits";
import { parseGenerateRequest } from "@/lib/generation/parse-generate-request";

describe("生成请求解析", () => {
  it("strips unsupported PixAI Flash options (negativePrompt, quality, outputFormat, compression, moderation) across schemas", async () => {
    const body = new FormData();
    body.append("model", "tsubaki-3-flash");
    body.append("prompt", "a blue landscape");
    body.append("negativePrompt", "blurry, watermark");
    body.append("quality", "xhigh");
    body.append("outputFormat", "webp");
    body.append("outputCompression", "75");
    body.append("moderation", "low");
    body.append("size", "1152x1744");
    body.append("referenceImages", new File(["fixture"], "ref.png", { type: "image/png" }));
    expect(await parseGenerateRequest(body)).toMatchObject({
      model: "tsubaki-3-flash",
      negativePrompt: null,
      quality: "auto",
      outputFormat: "png",
      outputCompression: null,
      moderation: "auto",
      size: "1152x1744",
      count: 1,
    });
    body.set("model", "gpt-image-2");
    expect(await parseGenerateRequest(body)).toMatchObject({ model: "gpt-image-2", negativePrompt: null, quality: "xhigh", outputFormat: "webp", outputCompression: 75 });
  });
  it.each(["image_to_image", "image_to_video"])("JSON %s 缺少受支持的参考图输入时拒绝", async (generationType) => {
    const request = new Request("https://example.com/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ generationType, model: "test-model", prompt: "a blue landscape", imageUrls: ["https://untrusted.example/image.png"] }),
    });
    await expect(parseGenerateRequest(request)).rejects.toThrow("请先上传参考图");
  });

  it("Canvas 图生图保留规范引用，不按普通 JSON 的空文件列表拒绝", async () => {
    vi.stubEnv("AUTH_SECRET", "canvas-parser-fixture-only-auth-secret");
    vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1:1/canvas_parser_never_connect");
    try {
      const references = [{ sourceNodeId: randomUUID(), ordinal: 1, kind: "imported", assetId: "fixture-asset" }];
      const result = await parseGenerateRequest(new Request("https://example.com/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Narra-Canvas-Run": "1" },
        body: JSON.stringify({ canvasRun: {
          canvasId: randomUUID(), nodeId: randomUUID(), runId: randomUUID(),
          input: { prompt: { sourceNodeId: randomUUID(), text: "a blue landscape" }, references },
          parameters: { model: "gpt-image-2", generationType: "image_to_image", count: 1 },
        } }),
      }));
      expect(result.generationType).toBe("image_to_image");
      expect(result.images).toEqual([]);
      expect(result.canvasRun?.input.references).toEqual(references);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("preserves mixed reference order across file aliases and URLs", async () => {
    const body = new FormData();
    body.append("model", "gpt-image-2");
    body.append("prompt", "第一张保留人物，第二张参考画风");
    body.append("referenceImageUrls", "https://example.com/first.png");
    body.append("image", new File(["second"], "second.png", { type: "image/png" }));
    body.append("referenceImageUrls", "https://example.com/third.png");
    body.append("referenceImages", new File(["fourth"], "fourth.png", { type: "image/png" }));
    body.append("images", new File(["fifth"], "fifth.png", { type: "image/png" }));
    body.append("referenceImageUrls", " ");
    body.append("ignored", new File(["ignored"], "ignored.png", { type: "image/png" }));

    const result = await parseGenerateRequest(body);

    expect(result.imageInputOrder).toEqual(["url", "file", "url", "file", "file"]);
    expect(result.images.map((image) => image.name)).toEqual(["second.png", "fourth.png", "fifth.png"]);
    expect(result.imageUrls).toEqual(["https://example.com/first.png", "https://example.com/third.png"]);
  });

  it("reports short prompts in Chinese for image edits", async () => {
    const body = new FormData();
    body.append("model", "gpt-image-2");
    body.append("prompt", " ");
    body.append("referenceImageUrls", "https://example.com/reference.png");
    await expect(parseGenerateRequest(body)).rejects.toThrow("提示词至少 2 个字符");
  });

  it("解析 JSON 文生图请求", async () => {
    const request = new Request("https://example.com/api/generate", {
      body: JSON.stringify({
        count: 1,
        generationType: "text_to_image",
        model: "gpt-image-1",
        prompt: "电影感夜景肖像",
        providerMode: "built_in",
        replaceGenerationId: "job_failed",
        size: "1024x1024",
      }),
      headers: {
        "Content-Type": "application/json",
      },
      method: "POST",
    });

    const result = await parseGenerateRequest(request);

    expect(result.generationType).toBe("text_to_image");
    expect(result.image).toBeNull();
    expect(result.prompt).toBe("电影感夜景肖像");
    expect(result.replaceGenerationId).toBe("job_failed");
    expect(result.size).toBe("1024x1024");
  });

  it("解析 JSON 文生图请求时把比例 token 规整成像素尺寸", async () => {
    const request = new Request("https://example.com/api/generate", {
      body: JSON.stringify({
        count: 1,
        generationType: "text_to_image",
        model: "gpt-image-1",
        prompt: "电影感夜景肖像",
        providerMode: "built_in",
        size: "16:9",
      }),
      headers: {
        "Content-Type": "application/json",
      },
      method: "POST",
    });

    const result = await parseGenerateRequest(request);

    expect(result.size).toBe("1824x1024");
  });

  it("解析 JSON 文生图请求时兼容旧像素值", async () => {
    const request = new Request("https://example.com/api/generate", {
      body: JSON.stringify({
        count: 1,
        generationType: "text_to_image",
        model: "gpt-image-1",
        prompt: "电影感夜景肖像",
        providerMode: "built_in",
        size: "1536x1024",
      }),
      headers: {
        "Content-Type": "application/json",
      },
      method: "POST",
    });

    const result = await parseGenerateRequest(request);

    expect(result.size).toBe("1536x1024");
  });

  it("解析 form-data 图生图请求并提取参考图", async () => {
    const formData = new FormData();
    formData.append("generationType", "image_to_image");
    formData.append("model", "gpt-image-1");
    formData.append("prompt", "把这张图调成胶片质感");
    formData.append("providerMode", "built_in");
    formData.append("replaceGenerationId", "job_failed");
    formData.append("size", "9:16");
    formData.append("image", new File(["fake-image"], "source.png", { type: "image/png" }));

    const result = await parseGenerateRequest(formData);

    expect(result.generationType).toBe("image_to_image");
    expect(result.image?.name).toBe("source.png");
    expect(result.images).toHaveLength(1);
    expect(result.replaceGenerationId).toBe("job_failed");
    expect(result.count).toBe(1);
    expect(result.size).toBe("1024x1824");
  });

  it("解析 JSON 文生图请求时保留高分辨率与输出参数", async () => {
    const request = new Request("https://example.com/api/generate", {
      body: JSON.stringify({
        count: 1,
        generationType: "text_to_image",
        model: "gpt-image-2",
        moderation: "low",
        outputCompression: 82,
        outputFormat: "webp",
        prompt: "电影感夜景肖像",
        providerMode: "built_in",
        quality: "high",
        size: "3840x2160",
      }),
      headers: {
        "Content-Type": "application/json",
      },
      method: "POST",
    });

    const result = await parseGenerateRequest(request);

    expect(result.model).toBe("gpt-image-2");
    expect(result.size).toBe("3840x2160");
    expect(result.quality).toBe("high");
    expect(result.outputFormat).toBe("webp");
    expect(result.outputCompression).toBe(82);
    expect(result.moderation).toBe("low");
  });

  it("解析 form-data 图生图请求时支持多张参考图", async () => {
    const formData = new FormData();
    formData.append("generationType", "image_to_image");
    formData.append("model", "gpt-image-1");
    formData.append("prompt", "融合两张参考图的角色和背景");
    formData.append("providerMode", "built_in");
    formData.append("referenceImages", new File(["fake-image-a"], "source-a.png", { type: "image/png" }));
    formData.append("referenceImages", new File(["fake-image-b"], "source-b.png", { type: "image/png" }));

    const result = await parseGenerateRequest(formData);

    expect(result.images.map((image) => image.name)).toEqual(["source-a.png", "source-b.png"]);
    expect(result.image?.name).toBe("source-a.png");
  });

  it("解析 form-data 自填 API 图生图请求", async () => {
    const formData = new FormData();
    formData.append("customApiKey", "sk-custom-key");
    formData.append("customBaseUrl", "https://api.custom.test/v1");
    formData.append("customLabel", "测试渠道");
    formData.append("customModel", "custom-image-model");
    formData.append("customModels", JSON.stringify(["custom-image-model", "custom-image-large"]));
    formData.append("generationType", "image_to_image");
    formData.append("model", "custom-image-model");
    formData.append("prompt", "把这张图调成胶片质感");
    formData.append("providerMode", "custom");
    formData.append("rememberProvider", "true");
    formData.append("image", new File(["fake-image"], "source.png", { type: "image/png" }));

    const result = await parseGenerateRequest(formData);

    expect(result.providerMode).toBe("custom");
    expect(result.customProvider).toMatchObject({
      apiKey: "sk-custom-key",
      baseUrl: "https://api.custom.test/v1",
      label: "测试渠道",
      model: "custom-image-model",
      models: ["custom-image-model", "custom-image-large"],
      remember: true,
    });
  });

  it("解析 form-data 自填 API 图生图请求时允许留空 Key 复用已保存配置", async () => {
    const formData = new FormData();
    formData.append("customBaseUrl", "https://api.custom.test/v1");
    formData.append("customModel", "custom-image-model");
    formData.append("generationType", "image_to_image");
    formData.append("model", "custom-image-model");
    formData.append("prompt", "把这张图调成胶片质感");
    formData.append("providerMode", "custom");
    formData.append("image", new File(["fake-image"], "source.png", { type: "image/png" }));

    const result = await parseGenerateRequest(formData);

    expect(result.providerMode).toBe("custom");
    expect(result.customProvider).toBeNull();
    expect(result.model).toBe("custom-image-model");
  });

  it("图生图 form-data 未传 size 时默认使用 auto", async () => {
    const formData = new FormData();
    formData.append("generationType", "image_to_image");
    formData.append("model", "gpt-image-1");
    formData.append("prompt", "把这张图调成胶片质感");
    formData.append("providerMode", "built_in");
    formData.append("image", new File(["fake-image"], "source.png", { type: "image/png" }));

    const result = await parseGenerateRequest(formData);

    expect(result.size).toBe("auto");
  });

  it("图生图缺少参考图时直接报错", async () => {
    const formData = new FormData();
    formData.append("generationType", "image_to_image");
    formData.append("model", "gpt-image-1");
    formData.append("prompt", "把这张图调成胶片质感");
    formData.append("providerMode", "built_in");

    await expect(parseGenerateRequest(formData)).rejects.toThrow("请先上传参考图");
  });

  it("图生图参考图超过 16 张时报错", async () => {
    const formData = new FormData();
    formData.append("generationType", "image_to_image");
    formData.append("model", "gpt-image-1");
    formData.append("prompt", "融合大量参考图");
    formData.append("providerMode", "built_in");
    Array.from({ length: 17 }, (_, index) => {
      formData.append("referenceImages", new File(["fake-image"], `source-${index}.png`, { type: "image/png" }));
    });

    await expect(parseGenerateRequest(formData)).rejects.toThrow("参考图最多支持 16 张");
  });

  it("上传内容超过上限被截断、拆不开时，用中文提示图太大", async () => {
    const request = new Request("https://example.com/api/generate", {
      method: "POST",
      headers: { "Content-Type": "multipart/form-data; boundary=cut" },
      body: "--cut\r\nContent-Disposition: form-data; name=\"referenceImages\"; filename=\"a.png\"\r\n\r\npartial",
    });
    await expect(parseGenerateRequest(request)).rejects.toThrow(GENERATION_UPLOAD_TOO_LARGE);
  });

  it("解析 JSON 文生视频请求并保留时长与比例", async () => {
    const request = new Request("https://example.com/api/generate", {
      body: JSON.stringify({
        aspectRatio: "16:9",
        durationSeconds: 8,
        generationType: "text_to_video",
        model: "sora-2",
        prompt: "海浪拍打礁石的慢镜头",
        providerMode: "built_in",
        size: "1280x720",
      }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });

    const result = await parseGenerateRequest(request);

    expect(result.generationType).toBe("text_to_video");
    expect(result.durationSeconds).toBe(8);
    expect(result.aspectRatio).toBe("16:9");
    expect(result.size).toBe("1280x720");
  });

  it("解析 form-data 图生视频请求并提取首帧参考图", async () => {
    const formData = new FormData();
    formData.append("aspectRatio", "9:16");
    formData.append("durationSeconds", "4");
    formData.append("generationType", "image_to_video");
    formData.append("model", "sora-2");
    formData.append("prompt", "让这张照片里的人物挥手");
    formData.append("providerMode", "built_in");
    formData.append("size", "720x1280");
    formData.append("image", new File(["fake-image"], "frame.png", { type: "image/png" }));

    const result = await parseGenerateRequest(formData);

    expect(result.generationType).toBe("image_to_video");
    expect(result.durationSeconds).toBe(4);
    expect(result.aspectRatio).toBe("9:16");
    expect(result.image?.name).toBe("frame.png");
    expect(result.images).toHaveLength(1);
  });

  it("解析 JSON 请求中的 turnstileToken", async () => {
    const request = new Request("https://example.com/api/generate", {
      body: JSON.stringify({
        count: 1,
        generationType: "text_to_image",
        model: "gpt-image-1",
        prompt: "带人机验证的请求",
        providerMode: "built_in",
        size: "1024x1024",
        turnstileToken: "tok_json",
      }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });

    const result = await parseGenerateRequest(request);

    expect(result.turnstileToken).toBe("tok_json");
  });

  it("解析 form-data 请求中的 turnstileToken，缺省时为 undefined", async () => {
    const build = (withToken: boolean) => {
      const formData = new FormData();
      formData.append("generationType", "image_to_image");
      formData.append("model", "gpt-image-1");
      formData.append("prompt", "编辑这张图");
      formData.append("image", new File(["fake-image"], "ref.png", { type: "image/png" }));
      if (withToken) formData.append("turnstileToken", "tok_form");
      return formData;
    };

    const withToken = await parseGenerateRequest(build(true));
    expect(withToken.turnstileToken).toBe("tok_form");

    const withoutToken = await parseGenerateRequest(build(false));
    expect(withoutToken.turnstileToken).toBeUndefined();
  });
});
