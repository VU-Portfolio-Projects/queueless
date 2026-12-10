CREATE TABLE "clinics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" text NOT NULL,
	"slug" text NOT NULL UNIQUE,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"version" bigint DEFAULT 1 NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "doctors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"clinic_id" uuid NOT NULL,
	"name" text NOT NULL,
	"room" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"doctor_id" uuid NOT NULL,
	"date" date NOT NULL,
	"seq" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"next_number" integer DEFAULT 1 NOT NULL,
	"break_started_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"public_id" text NOT NULL UNIQUE,
	"status" text DEFAULT 'waiting' NOT NULL,
	"patient_name" text,
	"phone" text,
	"idempotency_key" text NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"called_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"back_requested_at" timestamp with time zone,
	"requeued_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "doctors_clinic_idx" ON "doctors" ("clinic_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_doctor_date_seq_uq" ON "sessions" ("doctor_id","date","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "tokens_session_number_uq" ON "tokens" ("session_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "tokens_session_key_uq" ON "tokens" ("session_id","idempotency_key");--> statement-breakpoint
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_clinic_id_clinics_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_doctor_id_doctors_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_session_id_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE;