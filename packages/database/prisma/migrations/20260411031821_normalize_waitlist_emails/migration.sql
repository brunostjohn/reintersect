-- Step 1: Delete duplicate waitlist entries that would conflict after lowercasing.
-- For each group of emails that match when lowercased, keep the best row:
-- prefer accepted=true, then most recently updated.
DELETE FROM "waitlist"
WHERE "id" NOT IN (
  SELECT DISTINCT ON (LOWER("email"))
    "id"
  FROM "waitlist"
  ORDER BY LOWER("email"), "accepted" DESC, "updatedAt" DESC
);

-- Step 2: Normalize remaining emails to lowercase
UPDATE "waitlist" SET "email" = LOWER("email");

-- Step 3: Create unique index on normalized email
DROP INDEX "waitlist_email_idx";
CREATE UNIQUE INDEX "waitlist_email_key" ON "waitlist"("email");
