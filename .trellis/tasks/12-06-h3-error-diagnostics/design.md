# 设计

- H3 错误在 dedicatedSubmitFailure 中被共享用户文案覆盖，safeLogError 对 ContractFailure 仅输出 code。为 H3 提取受控的 error/message 或 422 detail.loc/msg/type，不接受 input、ctx 或任意响应字段；保留现有分类函数。
- 复用 GenerationJob.errorMessage 和 GenerationAttempt.errorMessage 保存清理后的诊断，不增加表或打开 worker contract v1。日志只输出经过 H3 清理的诊断，其他 provider 保持原规则。
- 同步错误附阶段和 HTTP 状态，异步失败读取 native job.error；key 在内存中精确剔除，URL 整段替换，文本有长度上限。上传/轮询时原有 handoff、重试语义不变。
- 后台单独使用错误展示函数并再次清理；普通用户继续 h3VideoErrorMessage。媒体代理与权限白名单不变。
- 旧任务没有逐次轨迹是当前 contractVersion=0 行为，界面按真实 attemptCount 展示，不构造不存在的历史轨迹。
