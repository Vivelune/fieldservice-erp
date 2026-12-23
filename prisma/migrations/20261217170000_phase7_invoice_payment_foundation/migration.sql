-- ============================================================
-- FIELD SERVICE ERP
-- PHASE 7: INVOICE, PAYMENT AND PDF FOUNDATION
-- ============================================================
--
-- Preserves historical Stripe payment and webhook records.
-- Introduces provider-neutral payment processing.
-- Adds invoice PDF generation tracking.
--
-- ============================================================


-- 1. INVOICE STATUS
ALTER TYPE "InvoiceStatus"
ADD VALUE IF NOT EXISTS 'PARTIALLY_PAID';


-- 2. PDF GENERATION STATUS
CREATE TYPE "InvoicePdfStatus" AS ENUM (
    'NOT_REQUESTED',
    'PENDING',
    'GENERATING',
    'GENERATED',
    'FAILED'
);


-- 3. PAYMENT PROVIDER
CREATE TYPE "PaymentProvider" AS ENUM (
    'PAWAPAY',
    'CASH',
    'BANK_TRANSFER',
    'OTHER',
    'STRIPE'
);


-- 4. PAYMENT WEBHOOK STATUS
CREATE TYPE "PaymentWebhookStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'PROCESSED',
    'FAILED'
);


-- 5. INVOICE PDF FIELDS
ALTER TABLE "invoices"
ADD COLUMN "pdf_status" "InvoicePdfStatus"
    NOT NULL DEFAULT 'NOT_REQUESTED',
ADD COLUMN "pdf_storage_key" VARCHAR(500),
ADD COLUMN "pdf_generated_at" TIMESTAMPTZ(6);


-- Invoice PDF status index.
CREATE INDEX "invoices_tenant_id_pdf_status_idx"
ON "invoices"("tenant_id", "pdf_status");


-- 6. PAYMENT MODEL TRANSITION
--
-- Preserve the original Stripe identifiers by mapping:
-- checkout session ID -> provider_reference
-- payment intent ID   -> provider_transaction_id
--

ALTER TABLE "payments"
ADD COLUMN "provider" "PaymentProvider";

UPDATE "payments"
SET "provider" = 'STRIPE';

ALTER TABLE "payments"
ALTER COLUMN "provider" SET NOT NULL;


ALTER TABLE "payments"
ADD COLUMN "provider_reference" VARCHAR(255),
ADD COLUMN "provider_transaction_id" VARCHAR(255),
ADD COLUMN "checkout_url" VARCHAR(1000),
ADD COLUMN "failure_code" VARCHAR(100),
ADD COLUMN "failure_message" VARCHAR(500);


UPDATE "payments"
SET
    "provider_reference" = "stripe_checkout_session_id",
    "provider_transaction_id" = "stripe_payment_intent_id";


-- Remove old Stripe indexes.
DROP INDEX IF EXISTS "payments_stripe_checkout_session_id_key";
DROP INDEX IF EXISTS "payments_stripe_payment_intent_id_key";


-- Remove old Stripe columns after preserving their values.
ALTER TABLE "payments"
DROP COLUMN "stripe_checkout_session_id",
DROP COLUMN "stripe_payment_intent_id";


-- New payment indexes.
CREATE UNIQUE INDEX "payments_provider_provider_reference_key"
ON "payments"("provider", "provider_reference");

CREATE INDEX "payments_provider_transaction_id_idx"
ON "payments"("provider_transaction_id");


-- 7. WEBHOOK TABLE TRANSITION
--
-- Rename the existing table instead of deleting it.
-- Existing event IDs and timestamps are preserved.
--

ALTER TABLE "stripe_events"
RENAME TO "payment_webhook_events";


ALTER TABLE "payment_webhook_events"
RENAME COLUMN "event_id" TO "provider_event_id";


-- Replace the old foreign key with the new table constraint name.
ALTER TABLE "payment_webhook_events"
DROP CONSTRAINT "stripe_events_tenant_id_fkey";


ALTER TABLE "payment_webhook_events"
ADD CONSTRAINT "payment_webhook_events_tenant_id_fkey"
FOREIGN KEY ("tenant_id")
REFERENCES "tenants"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;


-- Add provider-neutral webhook fields.
ALTER TABLE "payment_webhook_events"
ADD COLUMN "provider" "PaymentProvider"
    NOT NULL DEFAULT 'STRIPE',
ADD COLUMN "payload" JSONB
    NOT NULL DEFAULT '{}'::jsonb,
ADD COLUMN "status" "PaymentWebhookStatus"
    NOT NULL DEFAULT 'PENDING',
ADD COLUMN "attempts" INTEGER
    NOT NULL DEFAULT 0,
ADD COLUMN "last_error" VARCHAR(1000);


-- Remove defaults after existing records have been preserved.
ALTER TABLE "payment_webhook_events"
ALTER COLUMN "provider" DROP DEFAULT,
ALTER COLUMN "payload" DROP DEFAULT,
ALTER COLUMN "status" DROP DEFAULT;


-- Previously processed Stripe events remain processed.
UPDATE "payment_webhook_events"
SET "status" = 'PROCESSED'
WHERE "processed_at" IS NOT NULL;


-- Replace the old event ID uniqueness constraint.
DROP INDEX IF EXISTS "stripe_events_event_id_key";

CREATE UNIQUE INDEX "payment_webhook_events_provider_provider_event_id_key"
ON "payment_webhook_events"("provider", "provider_event_id");


-- Replace old indexes with the new model indexes.
DROP INDEX IF EXISTS "stripe_events_tenant_id_idx";
DROP INDEX IF EXISTS "stripe_events_processed_at_idx";


CREATE INDEX "payment_webhook_events_status_created_at_idx"
ON "payment_webhook_events"("status", "created_at");

CREATE INDEX "payment_webhook_events_tenant_id_idx"
ON "payment_webhook_events"("tenant_id");


-- ============================================================
-- END OF PHASE 7 FOUNDATION MIGRATION
-- ============================================================