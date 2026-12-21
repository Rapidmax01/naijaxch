-- Daily close digest & alerts (proposal 0011).
-- Hand-written; apply with `prisma migrate deploy` (NOT `migrate dev` — the
-- TimescaleDB hypertable lives outside migration history, see STATUS).
-- PII (G4): opt-in only, cascades on account deletion, no content in the send log.

-- Per-user notification preferences. Digest is OFF until the user opts in.
CREATE TABLE "notification_pref" (
    "user_id" TEXT NOT NULL,
    "digest_enabled" BOOLEAN NOT NULL DEFAULT false,
    "digest_consent_at" TIMESTAMP(3),
    "sections" JSONB NOT NULL DEFAULT '{"watchlist":true,"portfolio":true,"market":true,"filings":true,"dates":true}',
    "show_portfolio_values" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "notification_pref_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "notification_pref"
    ADD CONSTRAINT "notification_pref_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- User-defined EOD alerts.
CREATE TABLE "price_alert" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "level" DECIMAL(20,4),
    "percent" DECIMAL(9,4),
    "days_before" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "last_fired_on" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "price_alert_pkey" PRIMARY KEY ("id"),
    -- Exactly the parameters each kind needs, and sane values. The explicit
    -- IS NOT NULLs matter: a NULL comparison is "unknown", which a CHECK passes.
    CONSTRAINT "price_alert_kind_params_check" CHECK (
        ("kind" IN ('price-above', 'price-below') AND "level" IS NOT NULL AND "level" > 0 AND "percent" IS NULL AND "days_before" IS NULL)
     OR ("kind" = 'day-move' AND "percent" IS NOT NULL AND "percent" > 0 AND "percent" <= 100 AND "level" IS NULL AND "days_before" IS NULL)
     OR ("kind" = 'new-filing' AND "level" IS NULL AND "percent" IS NULL AND "days_before" IS NULL)
     OR ("kind" = 'ca-upcoming' AND "days_before" IS NOT NULL AND "days_before" BETWEEN 1 AND 60 AND "level" IS NULL AND "percent" IS NULL)
    )
);
CREATE INDEX "price_alert_user_id_idx" ON "price_alert"("user_id");
CREATE INDEX "price_alert_active_ticker_idx" ON "price_alert"("active", "ticker");

ALTER TABLE "price_alert"
    ADD CONSTRAINT "price_alert_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "price_alert"
    ADD CONSTRAINT "price_alert_ticker_fkey" FOREIGN KEY ("ticker")
    REFERENCES "companies"("ticker") ON DELETE CASCADE ON UPDATE CASCADE;

-- Send log: idempotency (one digest / one alert email per user per trading day).
CREATE TABLE "notification_send" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "trading_date" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "provider_message_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),
    CONSTRAINT "notification_send_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notification_send_kind_check" CHECK ("kind" IN ('digest', 'alert')),
    CONSTRAINT "notification_send_status_check" CHECK ("status" IN ('pending', 'sent', 'failed', 'skipped'))
);
CREATE UNIQUE INDEX "notification_send_user_id_kind_trading_date_key" ON "notification_send"("user_id", "kind", "trading_date");

ALTER TABLE "notification_send"
    ADD CONSTRAINT "notification_send_user_id_fkey" FOREIGN KEY ("user_id")
    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
