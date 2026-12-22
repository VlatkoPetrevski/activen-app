CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"given_name" text,
	"family_name" text,
	"sex" text,
	"height_cm" real,
	"weight_kg" real,
	"avatar_key" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_sex_ck" CHECK ("user_profiles"."sex" is null or "user_profiles"."sex" in ('female', 'male', 'other')),
	CONSTRAINT "user_profiles_height_ck" CHECK ("user_profiles"."height_cm" is null or "user_profiles"."height_cm" between 100 and 250),
	CONSTRAINT "user_profiles_weight_ck" CHECK ("user_profiles"."weight_kg" is null or "user_profiles"."weight_kg" between 30 and 250)
);
--> statement-breakpoint
CREATE TABLE "vendor_profiles" (
	"user_id" uuid NOT NULL,
	"vendor" "vendor" NOT NULL,
	"given_name" text,
	"family_name" text,
	"birth_date" date,
	"sex" text,
	"height_cm" real,
	"weight_kg" real,
	"max_heart_rate" smallint,
	"resting_heart_rate" smallint,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_profiles_user_id_vendor_pk" PRIMARY KEY("user_id","vendor")
);
--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD COLUMN "appearance" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD COLUMN "resting_heart_rate" smallint;--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD COLUMN "lthr" smallint;--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD COLUMN "zone_basis" text DEFAULT 'max' NOT NULL;--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD COLUMN "zone_values" real[];--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_profiles" ADD CONSTRAINT "vendor_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD CONSTRAINT "athlete_settings_appearance_ck" CHECK ("athlete_settings"."appearance" in ('auto', 'light', 'dark', 'sun'));--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD CONSTRAINT "athlete_settings_zone_basis_ck" CHECK ("athlete_settings"."zone_basis" in ('bpm', 'max', 'hrr', 'lthr'));--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD CONSTRAINT "athlete_settings_resting_hr_ck" CHECK ("athlete_settings"."resting_heart_rate" is null or "athlete_settings"."resting_heart_rate" between 25 and 120);--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD CONSTRAINT "athlete_settings_lthr_ck" CHECK ("athlete_settings"."lthr" is null or "athlete_settings"."lthr" between 100 and 230);--> statement-breakpoint
ALTER TABLE "athlete_settings" ADD CONSTRAINT "athlete_settings_zone_values_ck" CHECK ("athlete_settings"."zone_values" is null or cardinality("athlete_settings"."zone_values") = 4);