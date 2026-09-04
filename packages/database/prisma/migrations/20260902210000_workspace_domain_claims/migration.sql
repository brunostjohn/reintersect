-- AlterTable
ALTER TABLE "organization" ADD COLUMN     "emailDomainClaimedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "member" ADD COLUMN     "setupChecklistDismissedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "workspace_domain_join_dismissal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "dismissedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_domain_join_dismissal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspace_domain_join_dismissal_userId_organizationId_key" ON "workspace_domain_join_dismissal"("userId", "organizationId");

-- Preflight
DO $$
DECLARE
  conflicting text;
BEGIN
  SELECT string_agg(duplicate."emailDomain" || ' -> ' || duplicate.ids, '; ')
    INTO conflicting
    FROM (
      SELECT "emailDomain", string_agg("id", ',' ORDER BY "id") AS ids
        FROM "organization"
       WHERE "emailDomain" IS NOT NULL
       GROUP BY "emailDomain"
      HAVING count(*) > 1
    ) AS duplicate;

  IF conflicting IS NOT NULL THEN
    RAISE EXCEPTION 'organization.emailDomain is not unique: %', conflicting;
  END IF;
END
$$;

-- CreateIndex
CREATE UNIQUE INDEX "organization_emailDomain_key" ON "organization"("emailDomain");

-- AddForeignKey
ALTER TABLE "workspace_domain_join_dismissal" ADD CONSTRAINT "workspace_domain_join_dismissal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_domain_join_dismissal" ADD CONSTRAINT "workspace_domain_join_dismissal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
