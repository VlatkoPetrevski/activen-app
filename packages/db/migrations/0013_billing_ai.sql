CREATE TABLE "briefing_ai" (
	"user_id" uuid NOT NULL,
	"calendar_date" date NOT NULL,
	"status" text NOT NULL,
	"text" text,
	"model" text,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_micro_usd" integer DEFAULT 0 NOT NULL,
	"feedback" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "briefing_ai_user_id_calendar_date_pk" PRIMARY KEY("user_id","calendar_date"),
	CONSTRAINT "briefing_ai_status_ck" CHECK ("briefing_ai"."status" in ('pending', 'ready', 'failed')),
	CONSTRAINT "briefing_ai_feedback_ck" CHECK ("briefing_ai"."feedback" is null or "briefing_ai"."feedback" in (-1, 1))
);
--> statement-breakpoint
CREATE TABLE "subscription_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"provider_ref" text,
	CONSTRAINT "subscription_payments_status_ck" CHECK ("subscription_payments"."status" in ('paid', 'failed', 'refunded', 'disputed'))
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"tier" text NOT NULL,
	"coach_id" uuid,
	"price_cents" integer NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"interval" text NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"trial_ends_at" timestamp with time zone,
	"current_period_end" timestamp with time zone NOT NULL,
	"canceled_at" timestamp with time zone,
	"provider" text DEFAULT 'manual' NOT NULL,
	"provider_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_tier_ck" CHECK ("subscriptions"."tier" in ('plan', 'coach')),
	CONSTRAINT "subscriptions_status_ck" CHECK ("subscriptions"."status" in ('trialing', 'active', 'past_due', 'canceled')),
	CONSTRAINT "subscriptions_interval_ck" CHECK ("subscriptions"."interval" in ('month', 'year')),
	CONSTRAINT "subscriptions_price_ck" CHECK ("subscriptions"."price_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD COLUMN "ai_briefing" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD COLUMN "ai_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "briefing_ai" ADD CONSTRAINT "briefing_ai_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscription_id_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_coach_id_users_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "briefing_ai_created_idx" ON "briefing_ai" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "subscription_payments_time_idx" ON "subscription_payments" USING btree ("occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_payments_ref_uq" ON "subscription_payments" USING btree ("provider_ref");--> statement-breakpoint
CREATE INDEX "subscriptions_user_idx" ON "subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subscriptions_provider_ref_uq" ON "subscriptions" USING btree ("provider","provider_ref");