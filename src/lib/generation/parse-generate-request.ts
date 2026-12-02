import { readCanvasJson } from "@/lib/canvas/body-limit";
import { CANVAS_LIMITS, CANVAS_RUN_OPT_IN_HEADER, CANVAS_RUN_OPT_IN_VALUE, CanvasContractError } from "@/lib/canvas/contracts";
import { GENERATION_UPLOAD_TOO_LARGE } from "@/lib/generation/limits";
import { canvasGenerateRequestSchema, generateSchema } from "@/lib/validators";

function toNullableString(value: FormDataEntryValue | null) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function toBoolean(value: FormDataEntryValue | null) {
  return value === "true";
}

function toNullableNumber(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstString(...values: Array<FormDataEntryValue | null>) {
  for (const value of values) {
    const normalized = toNullableString(value);
    if (normalized) return normalized;
  }

  return null;
}

function getReferenceInputs(formData: FormData) {
  const images: File[] = [];
  const imageUrls: string[] = [];
  const imageInputOrder: Array<"file" | "url"> = [];
  for (const [name, entry] of formData) {
    if (name === "referenceImageUrls" && typeof entry === "string" && entry.trim()) {
      imageUrls.push(entry.trim());
      imageInputOrder.push("url");
    } else if (["referenceImages", "images", "image"].includes(name) && entry instanceof File && entry.size > 0) {
      images.push(entry);
      imageInputOrder.push("file");
    }
  }
  return { images, imageUrls, imageInputOrder };
}

export async function parseGenerateRequest(request: Request | FormData) {
  const parseFormData = (formData: FormData) => {
    if (formData.has("canvasRun")) throw new CanvasContractError("CANVAS_RUN_OPT_IN_REQUIRED");
    const { images, imageUrls, imageInputOrder } = getReferenceInputs(formData);

    if (images.length === 0 && imageUrls.length === 0) {
      throw new Error("请先上传参考图");
    }

    if (images.length + imageUrls.length > 16) {
      throw new Error("参考图最多支持 16 张");
    }

    if (images.some((image) => !image.type.startsWith("image/"))) {
      throw new Error("参考图必须是图片文件");
    }

    const providerMode = toNullableString(formData.get("providerMode")) || "built_in";
    const customApiKey = toNullableString(formData.get("customApiKey"));
    const customModels = (() => {
      const raw = toNullableString(formData.get("customModels"));
      if (!raw) return [] as string[];
      try {
        const parsed = JSON.parse(raw) as unknown;
        return Array.isArray(parsed)
          ? parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          : [];
      } catch {
        return [] as string[];
      }
    })();

    const body = generateSchema.parse({
      count: 1,
      customProvider:
        providerMode === "custom" && customApiKey
          ? {
              apiKey: customApiKey,
              baseUrl: toNullableString(formData.get("customBaseUrl")),
              label: toNullableString(formData.get("customLabel")) || "我的渠道",
              model: toNullableString(formData.get("customModel")) || toNullableString(formData.get("model")),
              models: customModels,
              remember: toBoolean(formData.get("rememberProvider")),
            }
          : null,
      generationType: toNullableString(formData.get("generationType")) || "image_to_image",
      durationSeconds: toNullableNumber(formData.get("durationSeconds")),
      aspectRatio: toNullableString(formData.get("aspectRatio")),
      model: toNullableString(formData.get("model")),
      negativePrompt: null,
      outputCompression: toNullableNumber(formData.get("outputCompression"))
        ?? toNullableNumber(formData.get("output_compression")),
      outputFormat: firstString(formData.get("outputFormat"), formData.get("output_format")) || "png",
      prompt: toNullableString(formData.get("prompt")) ?? "",
      providerMode,
      quality: toNullableString(formData.get("quality")) || "auto",
      moderation: toNullableString(formData.get("moderation")) || "auto",
      seed: null,
      size: toNullableString(formData.get("size")) || "auto",
    });

    return {
      ...body,
      canvasRun: null,
      channelId: toNullableString(formData.get("channelId")) || undefined,
      conversationId: toNullableString(formData.get("conversationId")) || undefined,
      count: 1,
      image: images[0] ?? null,
      imageInputOrder,
      imageUrls,
      images,
      replaceGenerationId: toNullableString(formData.get("replaceGenerationId")) || undefined,
      turnstileToken: toNullableString(formData.get("turnstileToken")) || undefined,
    };
  };

  if (request instanceof FormData) {
    return parseFormData(request);
  }

  const canvasHeader = request.headers.get(CANVAS_RUN_OPT_IN_HEADER);
  if (canvasHeader !== null) {
    if (canvasHeader !== CANVAS_RUN_OPT_IN_VALUE) throw new CanvasContractError("CANVAS_INVALID_INPUT");
    // Keep the legacy parser free of auth/database dependencies unless this
    // explicitly selected bounded transport is being parsed.
    const { parseCanvasInput } = await import("@/lib/canvas/http");
    const input = parseCanvasInput(canvasGenerateRequestSchema, await readCanvasJson(request, CANVAS_LIMITS.runBodyBytes));
    const body = generateSchema.parse({
      ...input.canvasRun.parameters,
      prompt: input.canvasRun.input.prompt.text,
      customProvider: input.canvasRun.parameters.providerMode === "custom" ? input.customProvider : null,
    });
    return {
      ...body,
      canvasRun: input.canvasRun,
      channelId: input.canvasRun.parameters.channelId ?? undefined,
      conversationId: undefined,
      image: null,
      imageInputOrder: [] as Array<"file" | "url">,
      images: [] as File[],
      imageUrls: [] as string[],
      replaceGenerationId: undefined,
      turnstileToken: input.turnstileToken,
    };
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

  if (contentType.includes("multipart/form-data")) {
    // 超过上传上限的请求被 Next 截断了，拆不开
    return parseFormData(await request.formData().catch(() => { throw new Error(GENERATION_UPLOAD_TOO_LARGE); }));
  }

  const json = await request.json() as Record<string, unknown>;
  if (json && typeof json === "object" && Object.hasOwn(json, "canvasRun")) throw new CanvasContractError("CANVAS_RUN_OPT_IN_REQUIRED");
  const body = generateSchema.parse({
    ...json,
    outputCompression: json.outputCompression ?? json.output_compression,
    outputFormat: json.outputFormat ?? json.output_format,
  });
  if (body.generationType === "image_to_image" || body.generationType === "image_to_video") {
    throw new Error("请先上传参考图");
  }

  return {
    ...body,
    canvasRun: null,
    channelId: json.channelId as string | undefined,
    conversationId: typeof json.conversationId === "string" ? json.conversationId : undefined,
    image: null,
    imageInputOrder: [] as Array<"file" | "url">,
    imageUrls: [] as string[],
    images: [],
    replaceGenerationId:
      typeof json.replaceGenerationId === "string" && json.replaceGenerationId.trim()
        ? json.replaceGenerationId.trim()
        : undefined,
    turnstileToken:
      typeof json.turnstileToken === "string" && json.turnstileToken.trim()
        ? json.turnstileToken.trim()
        : undefined,
  };
}
