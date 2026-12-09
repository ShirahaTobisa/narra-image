# 前端类型安全

## 1. 适用范围与触发条件

- 适用于 TypeScript 类型组织、输入校验、server/client 边界类型与 Prisma 类型使用。
- 新增业务类型、zod schema、序列化函数或 server-only 模块前，必须先读本规范。

## 2. 类型组织

- **跨域业务类型**聚合在 `src/lib/types.ts`：以字面量联合类型表达领域枚举，不复制 Prisma 枚举。

```ts
// src/lib/types.ts
export type ProviderMode = "built_in" | "custom";
export type GenerationType = "text_to_image" | "image_to_image" | "text_to_video" | "image_to_video";
export type GenerationQuality = "auto" | "low" | "medium" | "high" | "xhigh" | "max";
export type GenerationOutputFormat = "png" | "jpeg" | "webp";
export type GenerationModeration = "auto" | "low";
export type UserRole = "user" | "admin";
```

- feature 内私有类型放该 feature 的 `types.ts`（如 `create/types.ts` 的 `GenerationItem`、`ReferenceImage`、`SessionInfo`）。
- 类型与值分开：只用类型时用 `import type`，避免运行时打包引入。

## 3. 输入校验（zod）

- 所有外部输入（API body、表单、URL 参数）必须经 zod schema 校验，schema 集中在 `src/lib/validators.ts`。
- 窄例外：`create/canvas/draft-store.ts` 的 IndexedDB 私有 envelope、write stamp 和 Blob record 格式由 feature 存储边界持有，必须严格校验并组合中央 scene/outbox/metadata schemas，避免 `lib` 反向依赖组件类型。不得借此复制公共 API 字段、剥离未知运行期字段后假装有效，或允许凭证/预览 URL 持久化。
- 错误消息写中文，内联在 schema 上：

```ts
// src/lib/validators.ts
export const registerSchema = z.object({
  email: z.email("请输入正确的邮箱"),
  inviteCode: z.string().trim().default(""),
  password: z.string().min(8, "密码至少 8 位"),
  turnstileToken: z.string().optional(),
});
```

- 需要归一化的字段用 `transform` + `z.RefinementCtx`（如 `validators.ts` 的 `normalizeGenerationSize` 在对象级 `transform` 里按模型把尺寸字符串归一到 `GenerationSizeToken`）。
- 解析失败统一走 API 层错误映射（`openAiError` / 中文错误响应），不在路由内裸 `console.log`。

## 4. Server / Client 边界类型

- **server-only 模块**必须 `import "server-only"`（`src/lib/server/`、`src/lib/generation/*` 等），防止被 client bundle 引用。
- **Prisma 实体禁止直接跨边界传递**。用 `src/lib/prisma-mappers.ts` 的 `SerializedXxx` 类型 + serialize 函数转纯 JSON：

```ts
// src/lib/prisma-mappers.ts
export type SerializedGeneration = {
  cancelRequestedAt: string | null;
  completedAt: string | null;
  // ...日期已字符串化、枚举转字面量联合
};
export function serializeGeneration(job: GenerationJob & {...}): SerializedGeneration { ... }
```

- client 组件 props 一律使用 Serialized 类型，不用 Prisma 生成类型。
- Next 页面入口的整个 props 参数必须必填，`searchParams` 可选但类型只能为 `Promise<Record<string, string | string[] | undefined>>`。不要写 `props?`、参数默认 `= {}` 或同步对象联合；这些写法会被生成的 `PageProps` 拒绝。单测调用传 `{}` 或 `Promise.resolve(...)`，不能为测试方便放宽页面签名。修改后须执行完整构建，旧 `.next/types` 下单独 `tsc` 通过不代表路由类型通过。

## 5. API 返回类型

- 路由响应结构用明确的返回类型（`formatImageGenerationData`、`SerializedGeneration` 等），不裸返回 `any`。
- fetch 响应先按已知结构断言（`as { data?: { generation: GenerationItem } }`），缺失字段按防御处理，不假设存在。

## 6. 禁止与常见错误

- 禁止把 `process.env` 直接读进组件——统一经 `src/lib/env.ts` / `src/lib/public-env.ts` loader（环境契约审计会拒绝）。
- 禁止 `any` 泄漏：未知输入先 zod 校验，再收窄到明确类型。
- 禁止在 client 组件 import server-only 模块（构建即报错）。
- 禁止两端各自维护一份字段清单——共享字段以 `contracts/*` JSON + 对应 TS/Go 类型为准（见 `generation-worker-contracts.md`）。
