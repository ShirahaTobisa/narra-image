import "server-only";

import sharp from "sharp";

import { verifyCanvasImage } from "@/lib/canvas/image-container";
import { ModerationFailure } from "@/lib/moderation/failure";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const STATIC_IMAGE_MESSAGE = "参考图仅支持静态 PNG、JPEG、WebP 或 GIF 图片";

/**
 * 能正常打开、只是文件结构过不了下面严格检查的上传图（多见于手机照片：图片数据后面还带着动态照片、HDR 之类的数据），
 * 按原格式重新存一份干净的，审核、保存、出图都用这一份。读不出来、格式和标的不符或是动图的原样返回，照旧由下面报错。
 */
export async function repairUploadedImage<T extends { data: Buffer; mimeType: string }>(image: T): Promise<T> {
  if (image.data.byteLength > MAX_IMAGE_BYTES || !["image/png", "image/jpeg", "image/webp"].includes(image.mimeType)) return image;
  try {
    verifyCanvasImage(image.data, image.mimeType, MAX_IMAGE_BYTES);
    return image;
  } catch {
    const input = sharp(image.data);
    const metadata = await input.metadata().catch(() => null);
    const format = metadata?.format;
    if (!format || `image/${format}` !== image.mimeType || (metadata?.pages ?? 1) > 1) return image;
    const output = format === "png" ? input.autoOrient().png() : input.autoOrient().toFormat(format, { quality: 95 });
    const data = await output.toBuffer().catch(() => null);
    return data ? { ...image, data } : image;
  }
}

/** Validate the original bytes; moderation and generation must use the same image. */
export async function assertModerationImages(
  images: ReadonlyArray<{ data: Buffer | Uint8Array; mimeType: string }>,
): Promise<void> {
  for (const image of images) {
    if (image.data.byteLength > MAX_IMAGE_BYTES) {
      throw new ModerationFailure("image_byte_limit", { message: "参考图超过审核接口 20MB 上限" });
    }
    const bytes = Buffer.from(image.data);
    const metadata = await sharp(bytes).metadata().catch(() => { throw new ModerationFailure("image_decode_failed"); });
    if (!["png", "jpeg", "webp", "gif"].includes(metadata.format)) {
      throw new ModerationFailure("image_format_unsupported", { message: STATIC_IMAGE_MESSAGE, actualFormat: metadata.format });
    }
    if (image.mimeType !== `image/${metadata.format}`) {
      throw new ModerationFailure("image_mime_mismatch", { message: STATIC_IMAGE_MESSAGE, actualFormat: metadata.format });
    }
    if ((metadata.pages ?? 1) > 1) throw new ModerationFailure("image_animated", { message: STATIC_IMAGE_MESSAGE });
    if (metadata.format !== "gif") {
      try { verifyCanvasImage(bytes, image.mimeType, MAX_IMAGE_BYTES); }
      catch { throw new ModerationFailure("image_container_invalid"); }
    }

    // libvips reads APNG as a still PNG, so inspect verified chunk boundaries.
    if (metadata.format === "png") {
      for (let offset = 8; offset + 12 <= bytes.length; offset += bytes.readUInt32BE(offset) + 12) {
        if (["acTL", "fcTL", "fdAT"].includes(bytes.toString("latin1", offset + 4, offset + 8))) {
          throw new ModerationFailure("image_animated", { message: STATIC_IMAGE_MESSAGE });
        }
      }
    }
    if (metadata.format === "webp" && bytes.toString("latin1", 12, 16) === "VP8X" && (bytes[20] & 2)) {
      throw new ModerationFailure("image_animated", { message: STATIC_IMAGE_MESSAGE });
    }
  }
}
