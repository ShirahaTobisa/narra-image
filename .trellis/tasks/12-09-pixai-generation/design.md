# 接口与职责

扩展现有 dedicated-models 目录：PixAI 增加 sizes、dailyQuota、credits；Seedream/H3 回退到原有共享每日 10/1 和渠道积分配置。目录表示模型约束，站内审核豁免仍仅匹配已授权的 Seedream/H3 供应商，不随新增目录项自动豁免。

`calculateGenerationCost` 接收可选 model/referenceCount，PixAI 使用目录积分，其他模型沿用原价。三种服务端入口都传递实际参考数；创作台和 Canvas 使用同一函数。

ModelDailyUsage 增加 slot，旧行默认 1，主键扩展到 model/dateKey/userId/slot。现有模型日 advisory lock 内计算全站及个人用量并占据最小可用 slot，已发布的释放触发器保持。新增迁移，不改历史 SQL。

Worker 复用 OpenAI 图片协议；严格绑定 PixAI 域名和 canonical model，检查最多 4 参考/输出与支持尺寸。仅 PixAI 的 402 分类为渠道额度耗尽，不能记为内容违规。图生图补传 negative_prompt；不扩展现有图生图输出数。

主代理负责共享目录、TS 服务端/计费、数据库迁移和发布。前端与 Go Worker 分别实施，避免共享文件并发写入；完成后独立复查。
