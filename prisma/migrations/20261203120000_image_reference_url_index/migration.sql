-- 清理过期图片时，image_has_historical_reference 要查「有没有出图任务拿这张图当参考」。原写法
-- a.url = ANY(j."sourceImageUrls") 用不上索引，每张图都把 GenerationJob 整表扫一遍；任务一多，worker 给的
-- 2 秒就做不完，清理一直失败重试。加 GIN 索引并改成能走索引的 @>（url 是 varchar，要转成 text 才能和 text[] 比），查出来的结果不变。
CREATE INDEX "GenerationJob_sourceImageUrls_idx" ON "GenerationJob" USING GIN ("sourceImageUrls");

CREATE OR REPLACE FUNCTION image_has_historical_reference(p_asset UUID) RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "ImageReference" WHERE "assetId" = p_asset AND ((SELECT "expiresAt" IS NULL FROM "ImageAsset" WHERE id=p_asset) OR kind<>'JOB_INPUT' OR "referenceKey" NOT LIKE 'job:%'))
    OR EXISTS (SELECT 1 FROM "ImageGenerationBinding" b JOIN "Canvas" c ON c."ownerId" = b."ownerId" AND c."deletedAt" IS NULL
      CROSS JOIN LATERAL jsonb_array_elements(c.scene->'nodes') n
      WHERE b."assetId" = p_asset AND n->>'kind' = 'result' AND n->>'imageId' = b."imageId" AND n->>'jobId' = b."jobId")
    OR EXISTS (SELECT 1 FROM "ImageGenerationBinding" b JOIN "CanvasRun" r ON r."ownerId" = b."ownerId" AND r.state = 'COMMITTED'
      CROSS JOIN LATERAL jsonb_array_elements(r."inputSnapshot"->'input'->'references') n
      WHERE b."assetId" = p_asset AND n->>'kind' = 'result' AND n->>'imageId' = b."imageId" AND n->>'jobId' = b."jobId")
    OR EXISTS (SELECT 1 FROM "ImageUrlAlias" a JOIN "GenerationJob" j ON j."sourceImageUrls" @> ARRAY[a.url::text] WHERE a."assetId" = p_asset AND ((SELECT "expiresAt" IS NULL FROM "ImageAsset" WHERE id=p_asset) OR image_job_needs_inputs(j.id)))
    OR EXISTS (SELECT 1 FROM "GenerationImage" WHERE "mediaAssetId" = p_asset AND "showcaseStatus"::text IN ('FEATURED','PENDING','TAKEDOWN_PENDING'))
    OR EXISTS (SELECT 1 FROM "ImageUrlAlias" a JOIN "LoginCoverConfig" c ON c.mode = 'custom' AND c."customUrl" = a.url WHERE a."assetId" = p_asset)
$$;
