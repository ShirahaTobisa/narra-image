// 生成相关输入限制。前后端共用，避免 UI 与接口校验不一致。
export const GENERATION_PROMPT_MAX_LENGTH = 8000;

// 一次生成请求（连同上传的参考图）的大小上限，和 next.config.ts 的 proxyClientMaxBodySize 写的同一个数、要一起改：超过的部分 Next 会直接截掉，接口就拆不开
export const GENERATION_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;
export const GENERATION_UPLOAD_TOO_LARGE = `参考图加起来超过 ${GENERATION_UPLOAD_MAX_BYTES / 1024 / 1024}MB 了，请少传几张或压缩后再试`;

