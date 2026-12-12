CREATE TYPE "JobPhotoUploadReservationStatus" AS ENUM ('PENDING', 'CONFIRMED', 'FAILED');

CREATE TABLE "job_photo_upload_reservations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "JobPhotoUploadReservationStatus" NOT NULL DEFAULT 'PENDING',
    "confirmed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "job_photo_upload_reservations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "job_photo_upload_reservations_storage_key_key"
    ON "job_photo_upload_reservations"("storage_key");
CREATE INDEX "job_photo_upload_reservations_tenant_id_job_id_status_expir_idx"
    ON "job_photo_upload_reservations"("tenant_id", "job_id", "status", "expires_at");
CREATE INDEX "job_photo_upload_reservations_tenant_id_user_id_status_idx"
    ON "job_photo_upload_reservations"("tenant_id", "user_id", "status");

ALTER TABLE "job_photo_upload_reservations"
    ADD CONSTRAINT "job_photo_upload_reservations_tenant_id_job_id_fkey"
    FOREIGN KEY ("tenant_id", "job_id") REFERENCES "jobs"("tenant_id", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "job_photo_upload_reservations"
    ADD CONSTRAINT "job_photo_upload_reservations_tenant_id_user_id_fkey"
    FOREIGN KEY ("tenant_id", "user_id") REFERENCES "memberships"("tenant_id", "user_id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "job_photo_upload_reservations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_photo_upload_reservations" FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_job_photo_upload_reservations
ON "job_photo_upload_reservations"
FOR ALL
USING (
    "tenant_id" = NULLIF(
        current_setting('app.current_tenant_id', true),
        ''
    )::uuid
)
WITH CHECK (
    "tenant_id" = NULLIF(
        current_setting('app.current_tenant_id', true),
        ''
    )::uuid
);
