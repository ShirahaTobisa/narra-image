-- Add persisted credit weight on ModelDailyUsage so PixAI models share a single
-- site-wide (4500/day) and per-user (90/day) daily credit pool, even if job history is deleted.
ALTER TABLE "ModelDailyUsage" ADD COLUMN "credits" INTEGER NOT NULL DEFAULT 0;

UPDATE "ModelDailyUsage" AS u
SET "credits" = COALESCE(
    (SELECT j."creditsSpent" FROM "GenerationJob" AS j WHERE j.id = u."jobId" AND j."creditsSpent" > 0),
    CASE
        WHEN u.model = 'tsubaki-3-ultra' THEN 28
        WHEN u.model = 'tsubaki-3-pro' THEN 18
        WHEN u.model = 'wai-illustrious' THEN 10
        ELSE 8
    END
)
WHERE u.model IN ('tsubaki-3-flash', 'tsubaki-3-pro', 'tsubaki-3-ultra', 'wai-illustrious');

CREATE OR REPLACE FUNCTION narra_enforce_model_daily_quota() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    quota_day TEXT;
    site_limit INTEGER;
    user_limit INTEGER;
    default_credits INTEGER;
    job_credits INTEGER;
    user_used_credits INTEGER;
    site_used_credits INTEGER;
    available_slot INTEGER;
BEGIN
    IF NEW."providerMode" <> 'BUILT_IN' THEN
        RETURN NEW;
    END IF;

    IF NEW.model IN ('tsubaki-3-flash', 'tsubaki-3-pro', 'tsubaki-3-ultra', 'wai-illustrious') THEN
        quota_day := to_char(clock_timestamp() AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD');
        PERFORM pg_advisory_xact_lock(hashtextextended('narra:pixai-credits:' || quota_day, 0));

        default_credits := CASE
            WHEN NEW.model = 'tsubaki-3-ultra' THEN 28
            WHEN NEW.model = 'tsubaki-3-pro' THEN 18
            WHEN NEW.model = 'wai-illustrious' THEN 10
            ELSE 8
        END;
        job_credits := CASE
            WHEN COALESCE(NEW."creditsSpent", 0) > 0 THEN NEW."creditsSpent"
            ELSE default_credits
        END;

        SELECT COALESCE(SUM(
            CASE
                WHEN "credits" > 0 THEN "credits"
                WHEN model = 'tsubaki-3-ultra' THEN 28
                WHEN model = 'tsubaki-3-pro' THEN 18
                WHEN model = 'wai-illustrious' THEN 10
                ELSE 8
            END
        ), 0)
        INTO user_used_credits
        FROM "ModelDailyUsage"
        WHERE model IN ('tsubaki-3-flash', 'tsubaki-3-pro', 'tsubaki-3-ultra', 'wai-illustrious')
          AND "dateKey" = quota_day
          AND "userId" = NEW."userId";

        IF user_used_credits + job_credits > 90 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MODEL_DAILY_QUOTA_USED';
        END IF;

        SELECT COALESCE(SUM(
            CASE
                WHEN "credits" > 0 THEN "credits"
                WHEN model = 'tsubaki-3-ultra' THEN 28
                WHEN model = 'tsubaki-3-pro' THEN 18
                WHEN model = 'wai-illustrious' THEN 10
                ELSE 8
            END
        ), 0)
        INTO site_used_credits
        FROM "ModelDailyUsage"
        WHERE model IN ('tsubaki-3-flash', 'tsubaki-3-pro', 'tsubaki-3-ultra', 'wai-illustrious')
          AND "dateKey" = quota_day;

        IF site_used_credits + job_credits > 4500 THEN
            RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'MODEL_DAILY_QUOTA_EXHAUSTED';
        END IF;

        SELECT COALESCE(MAX(slot), 0) + 1
        INTO available_slot
        FROM "ModelDailyUsage"
        WHERE model = NEW.model AND "dateKey" = quota_day AND "userId" = NEW."userId";

        INSERT INTO "ModelDailyUsage" (model, "dateKey", "userId", "slot", "credits", "jobId")
        VALUES (NEW.model, quota_day, NEW."userId", available_slot, job_credits, NEW.id);
        RETURN NEW;
    END IF;

    IF NEW.model NOT IN ('seedream-5-5', 'h3') THEN
        RETURN NEW;
    END IF;

    site_limit := 10;
    user_limit := 1;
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

    INSERT INTO "ModelDailyUsage" (model, "dateKey", "userId", "slot", "credits", "jobId")
    VALUES (NEW.model, quota_day, NEW."userId", available_slot, 0, NEW.id);
    RETURN NEW;
END;
$$;
