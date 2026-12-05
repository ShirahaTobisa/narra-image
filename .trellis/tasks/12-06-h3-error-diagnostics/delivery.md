# 线上证据与修复

- 基线：线上 DEPLOYED_COMMIT 为 `0e58934d3544cac80b6d999f086418ab231919e3`，本地先从 69ac1a7 快进同步全部已有改动。应用镜像 `sha256:b5b86cde9c7b7ae8c4cb0da43d33d22ca6d4c63dcc1474df17f038e881e2af6e`，Worker `sha256:fbf3fee42f10a32ba34eb815e3c6d388a85cac0324a16110936ef08fd142d737`。
- 原任务 `644129fe-b8a5-4233-985c-cb6fdaa8ba7b`：H3 图生视频，736x1280、8 秒、一张参考图；2026-12-06 02:38:52.192 JST 开始，02:38:52.334 失败并退款。contractVersion=0、attemptCount=1、无 GenerationAttempt；错误码 PROVIDER_REQUEST_INVALID，数据库消息只有“渠道拒绝了生成参数”。日志同次事件仅错误码。原上游 by-request 查询返回 404，无可恢复的原始错误说明。
- H3 上传/提交失败在 dedicatedSubmitFailure 中被用户文案覆盖；safeLogError 再只输出代码。后台列表、详情和 attempt 又用面向普通用户的函数把已有消息变成“视频生成失败，请稍后再试”。旧任务交接 null 被写成“正常”，逐次记录数量被当作重试次数。
- 原生文档 [H3 docs.md](https://h3.coolhs.com/docs.md) 在 12 月 6 日读取，说明 HTTP 错误使用 error/message，422 使用 detail，异步失败原因位于 job.error。没有重发原任务或新建付费测试。
- 修复仅提取受控错误字段，记录失败阶段、HTTP 状态、上游错误代码/说明；清理密钥、URL、媒体路径、控制字符并限制长度。复用现有 errorMessage，不新增数据库列。原错误分类、退款、重试和等待时限不变。管理员使用独立安全投影，普通用户和媒体代理规则不变。
- 独立复查补齐：重试耗尽保留末次诊断、422 type、协议相对媒体地址、管理员用户详情投影、HTTP 策略拒绝状态和无效成功响应阶段；H3 自由诊断不得参与违规关键词累计或改变渠道故障判断。旧版界面及复制报告显示真实执行次数和未记录的交接状态。
- 验证：Go H3/Dedicated/GenerationContract/Log/SafeLog/Redact/ExhaustedAttempts/ProviderPolicy/ResponsesPolicy 定向测试及 vet/build 通过；最终 TS 5 个套件 132 项通过，受影响 ESLint、完整 tsc 通过。最初 tsc 的 3 处错误来自本地 Prisma Client 未同步线上 schema，使用隔离配置重新生成后通过，未连接测试或生产数据库。独立只读复查最终无阻断。
