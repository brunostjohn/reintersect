import type { DbObjectGroup } from "./types.ts";

const STALE_LATEST_BODY = `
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
`;

const REFRESH_LATEST_BODY = `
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
`;

const FOLLOW_SHARE_BODY = `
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
`;

export const REFERENCE_OCCURRENCE_LATEST: DbObjectGroup = {
  id: "reference_occurrence_latest",
  functions: [
    {
      name: "reference_occurrence_stale_latest",
      args: "p_team_id text, p_external_ref text",
      returns: `TABLE ("id" text, "latest" boolean)`,
      language: "sql",
      volatility: "STABLE",
      body: STALE_LATEST_BODY,
    },
    {
      name: "reference_occurrence_refresh_latest",
      args: "p_team_id text, p_external_ref text",
      returns: "integer",
      language: "plpgsql",
      body: REFRESH_LATEST_BODY,
    },
    {
      name: "reference_occurrence_latest_follow",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: FOLLOW_SHARE_BODY,
    },
  ],
  triggers: [
    {
      name: "reference_occurrence_latest_on_change",
      table: "ReferenceOccurrence",
      timing: "AFTER",
      events: ["INSERT", "UPDATE", "DELETE"],
      updateOf: ["teamId", "externalRef", "createdAt"],
      forEach: "ROW",
      functionName: "reference_occurrence_latest_follow",
    },
  ],
  checks: [],
  partialIndexes: [],
};
