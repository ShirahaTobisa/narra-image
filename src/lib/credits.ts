import type { GenerationType, ProviderMode } from "@/lib/types";
import { getDedicatedModelLimits } from "@/lib/generation/model-limits";

type CreditInput = {
  providerMode: ProviderMode;
  builtInCreditCost: number;
  count: number;
  model?: string;
  referenceCount?: number;
};

type CreditGuardInput = CreditInput & {
  credits: number;
};

export function shouldChargeCredits(providerMode: ProviderMode) {
  return providerMode === "built_in";
}

export function resolveGenerationCount({ generationType, count }: { generationType: GenerationType; count: number }) {
  return generationType === "text_to_image" ? count : 1;
}

export function calculateGenerationCost({
  providerMode,
  builtInCreditCost,
  count,
  model,
  referenceCount = 0,
}: CreditInput) {
  if (!shouldChargeCredits(providerMode)) return 0;
  const pricing = getDedicatedModelLimits(model ?? "")?.credits;
  return pricing ? pricing.perOutput * count + pricing.perReference * referenceCount : builtInCreditCost * count;
}

/** 模型目录里单独定价的模型，拼出给用户看的价格说明；没有单独定价返回空串。 */
export function describeModelPricing(model: string) {
  const pricing = getDedicatedModelLimits(model)?.credits;
  return pricing ? `每张输出 ${pricing.perOutput} 积分，每张参考图额外 ${pricing.perReference} 积分` : "";
}

export function hasEnoughCredits({
  providerMode,
  credits,
  builtInCreditCost,
  count,
  model,
  referenceCount,
}: CreditGuardInput) {
  return credits >= calculateGenerationCost({ providerMode, builtInCreditCost, count, model, referenceCount });
}

type ResolveCreditCostInput = {
  generationType: GenerationType;
  imageCreditCost: number;
  videoCreditCost: number;
};

export function isVideoGenerationType(generationType: GenerationType) {
  return generationType === "text_to_video" || generationType === "image_to_video";
}

export function resolveCreditCost({
  generationType,
  imageCreditCost,
  videoCreditCost,
}: ResolveCreditCostInput) {
  return isVideoGenerationType(generationType) ? videoCreditCost : imageCreditCost;
}
