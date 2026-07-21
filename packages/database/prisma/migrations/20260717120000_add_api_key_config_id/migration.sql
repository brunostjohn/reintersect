-- Add the configuration identifier required by the Better Auth API-key plugin.
-- Existing keys belong to the plugin's default configuration.
ALTER TABLE "apikey" ADD COLUMN "configId" TEXT;

UPDATE "apikey"
SET "configId" = 'default'
WHERE "configId" IS NULL;

ALTER TABLE "apikey"
ALTER COLUMN "configId" SET DEFAULT 'default',
ALTER COLUMN "configId" SET NOT NULL;

CREATE INDEX "apikey_configId_idx" ON "apikey"("configId");
