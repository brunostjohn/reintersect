-- AlterTable
ALTER TABLE "ReferenceOccurrence" ADD COLUMN     "latestInCircle" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "ReferenceOccurrence_teamId_latestInCircle_createdAt_id_idx" ON "ReferenceOccurrence"("teamId", "latestInCircle", "createdAt", "id");

-- db-object reference_occurrence_stale_latest sha256:6ab3659bc46fc0cfe1c457cd4cc492e63421c9e66b3ea6fe519290421bacf6d3
CREATE OR REPLACE FUNCTION "reference_occurrence_stale_latest"(p_team_id text, p_external_ref text) RETURNS TABLE ("id" text, "latest" boolean) LANGUAGE sql STABLE AS $fn$
SELECT ranked."id", ranked."latest"
FROM (
  SELECT
    share."id",
    share."latestInCircle",
    row_number() OVER (
      PARTITION BY share."externalRef"
      ORDER BY share."createdAt" DESC, share."id" DESC
    ) = 1 AS "latest"
  FROM "ReferenceOccurrence" AS share
  WHERE share."teamId" = p_team_id
    AND (p_external_ref IS NULL OR share."externalRef" = p_external_ref)
) AS ranked
WHERE ranked."latestInCircle" IS DISTINCT FROM ranked."latest"
$fn$;

-- db-object reference_occurrence_refresh_latest sha256:90aa8a3ea6960ac193fed593c4945311c2e0ca4074c57aa8f51870dccc5c641a
CREATE OR REPLACE FUNCTION "reference_occurrence_refresh_latest"(p_team_id text, p_external_ref text) RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE
  v_updated integer;
BEGIN
  IF p_team_id IS NULL THEN
    RETURN 0;
  END IF;

  IF p_external_ref IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtext('reference_occurrence_latest'),
      hashtext(p_team_id || ':' || p_external_ref)
    );
  END IF;

  UPDATE "ReferenceOccurrence" AS share
  SET "latestInCircle" = stale."latest"
  FROM reference_occurrence_stale_latest(p_team_id, p_external_ref) AS stale
  WHERE share."id" = stale."id";

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  RETURN v_updated;
END;
$fn$;

-- db-object reference_occurrence_latest_follow sha256:86be2a2d7f808bc18dddb32d11d8490c0dc85830468c801e412a7c25c55ebc03
CREATE OR REPLACE FUNCTION "reference_occurrence_latest_follow"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM reference_occurrence_refresh_latest(OLD."teamId", OLD."externalRef");
  END IF;

  IF TG_OP <> 'DELETE' THEN
    PERFORM reference_occurrence_refresh_latest(NEW."teamId", NEW."externalRef");

    IF NEW."teamId" IS NULL AND NEW."latestInCircle" THEN
      UPDATE "ReferenceOccurrence" SET "latestInCircle" = false WHERE "id" = NEW."id";
    END IF;
  END IF;

  RETURN NULL;
END;
$fn$;

-- db-object reference_occurrence_latest_on_change sha256:70bb48598781a33ca7798fbcd5e06a94300060da66df88e0fb4db2744c57f377
DROP TRIGGER IF EXISTS "reference_occurrence_latest_on_change" ON "ReferenceOccurrence";
CREATE TRIGGER "reference_occurrence_latest_on_change" AFTER INSERT OR UPDATE OF "teamId", "externalRef", "createdAt" OR DELETE ON "ReferenceOccurrence" FOR EACH ROW EXECUTE FUNCTION "reference_occurrence_latest_follow"();
