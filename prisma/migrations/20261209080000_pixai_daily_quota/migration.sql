-- Existing Seedream/H3 claims remain in slot 1, including detached job history.
ALTER TABLE "ModelDailyUsage" ADD COLUMN "slot" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ModelDailyUsage" DROP CONSTRAINT "ModelDailyUsage_pkey";
ALTER TABLE "ModelDailyUsage" ADD CONSTRAINT "ModelDailyUsage_pkey" PRIMARY KEY ("model", "dateKey", "userId", "slot");

CREATE OR REPLACE FUNCTION narra_enforce_model_daily_quota() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    quota_day TEXT;
    site_limit INTEGER;
    user_limit INTEGER;
    available_slot INTEGER;
BEGIN
    IF NEW."providerMode" <> 'BUILT_IN' OR NEW.model NOT IN ('seedream-5-5', 'h3', 'tsubaki-3-flash') THEN
        RETURN NEW;
    END IF;
    site_limit := CASE WHEN NEW.model = 'tsubaki-3-flash' THEN 200 ELSE 10 END;
    user_limit := CASE WHEN NEW.model = 'tsubaki-3-flash' THEN 10 ELSE 1 END;
    quota_day := to_char(clock_timestamp() AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD');
    PERFORM pg_advisory_xact_lock(hashtextextended('narra:model-day:' || NEW.model || ':' || quota_day, 0));
    IF (SELECT count(*) FROM "ModelDailyUsage" WHERE model = NEW.model AND "dateKey" = quota_day AND "userId" = NEW."userId") >= user_limit THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MODEL_DAILY_QUOTA_USED';
    END IF;
    IF (SELECT count(*) FROM "ModelDailyUsage" WHERE model = NEW.model AND "dateKey" = quota_day) >= site_limit THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MODEL_DAILY_QUOTA_EXHAUSTED';
    END IF;
    SELECT candidate INTO available_slot FROM generate_series(1, user_limit) AS candidate
    WHERE NOT EXISTS (SELECT 1 FROM "ModelDailyUsage" WHERE model = NEW.model AND "dateKey" = quota_day AND "userId" = NEW."userId" AND slot = candidate)
    ORDER BY candidate LIMIT 1;
    INSERT INTO "ModelDailyUsage" (model, "dateKey", "userId", "slot", "jobId") VALUES (NEW.model, quota_day, NEW."userId", available_slot, NEW.id);
    RETURN NEW;
END;
$$;

-- Keep the existing release trigger: only definitively failed, refunded and
-- undelivered jobs release quota. Deleting history does not grant another turn.
