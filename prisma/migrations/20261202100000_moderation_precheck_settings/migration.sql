-- 预审的开关和阈值放进后台审核设置
ALTER TABLE "ModerationConfig" ADD COLUMN "precheckEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "precheckThreshold" DOUBLE PRECISION NOT NULL DEFAULT 0.5;
