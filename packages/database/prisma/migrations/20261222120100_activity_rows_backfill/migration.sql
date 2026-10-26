SET LOCAL lock_timeout = '10s';

-- Backfill
UPDATE "ActivityItem"
SET
  "unread" = ("state" = 'new' OR ("state" = 'snoozed' AND "seenAt" IS NULL)),
  "readAt" = GREATEST("seenAt", "doneAt")
WHERE ("unread", "readAt") IS DISTINCT FROM (
  ("state" = 'new' OR ("state" = 'snoozed' AND "seenAt" IS NULL)),
  GREATEST("seenAt", "doneAt")
);

-- Backfill
UPDATE "ActivityItem" AS item
SET
  "deletedAt" = item."doneAt",
  "reasons" = COALESCE(
    (
      SELECT jsonb_agg(entry ORDER BY ordinal)
      FROM jsonb_array_elements(item."reasons") WITH ORDINALITY AS kept(entry, ordinal)
      WHERE NOT (
        entry->>'tier' = 'needsYou'
        AND (entry->>'at')::double precision <= extract(epoch FROM item."doneAt") * 1000
      )
    ),
    '[]'::jsonb
  )
WHERE item."state" = 'done'
  AND item."doneAt" IS NOT NULL
  AND item."deletedAt" IS DISTINCT FROM item."doneAt";

-- Backfill
WITH "legacyRequests" AS (
  SELECT DISTINCT ON (item."id", derived."identity")
    item."id" AS "itemId",
    (entry->>'at')::double precision AS "occurredAt",
    jsonb_build_object(
      'identity', derived."identity",
      'mode', CASE
        WHEN entry->>'reason' IN (
          'waitingOnYou', 'mentioned', 'repliedToYou', 'direct', 'agentQuestion',
          'agentNeedsInput', 'callMissed', 'followUp', 'agentAnswered', 'movedFromDm'
        ) THEN 'conversational'
        ELSE 'exact'
      END,
      'reason', entry->>'reason',
      'tier', 'needsYou',
      'verb', entry->'verb',
      'target', entry->'target',
      'actorId', entry->'actorId',
      'occurrenceKey', derived."occurrenceKey",
      'key', NULL,
      'occurredAt', (entry->>'at')::double precision
    ) AS "request"
  FROM "ActivityItem" AS item
  CROSS JOIN LATERAL jsonb_array_elements(item."reasons") AS entry
  CROSS JOIN LATERAL (
    SELECT COALESCE(
      NULLIF(entry->>'sourceKey', ''),
      item."subjectKey" || ':' || (entry->>'reason') || ':' || (entry->>'at')
    ) AS "occurrenceKey"
  ) AS occurrence
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN entry->>'reason' IN ('callLive', 'callSoon') AND item."subjectKind" = 'dm'
        AND entry->>'target' IS NOT NULL THEN 'call:' || (entry->>'target') || ':join'
      WHEN entry->>'reason' IN ('callLive', 'callSoon') AND item."subjectKind" = 'call'
        AND EXISTS (SELECT 1 FROM "ConnectCallMirror" AS mirror WHERE mirror."id" = item."subjectId")
        THEN 'mirror:' || item."subjectId" || ':join'
      WHEN entry->>'reason' IN ('callLive', 'callSoon') AND item."subjectKind" = 'call'
        THEN 'call:' || item."subjectId" || ':join'
      WHEN entry->>'reason' IN ('promiseDue', 'promiseOverdue') AND item."subjectKind" = 'promise'
        THEN 'promise:' || item."subjectId"
      WHEN entry->>'reason' = 'moveRequested' AND item."subjectKind" = 'moveRequest'
        THEN 'move:' || item."subjectId"
      WHEN entry->>'reason' = 'mentioned' AND entry->>'target' IS NOT NULL
        THEN 'mention:' || (entry->>'target')
      WHEN entry->>'reason' = 'mentioned' AND item."subjectKind" = 'conversation'
        THEN 'mention:post:' || item."subjectId"
      ELSE 'legacy:' || occurrence."occurrenceKey"
    END AS "identity",
    occurrence."occurrenceKey"
  ) AS derived
  WHERE item."state" <> 'done'
    AND entry->>'tier' = 'needsYou'
    AND entry->>'reason' <> 'movedFromDm'
    AND (
      item."doneAt" IS NULL
      OR (entry->>'at')::double precision > extract(epoch FROM item."doneAt") * 1000
    )
  ORDER BY item."id", derived."identity", (entry->>'at')::double precision DESC
),
"itemRequests" AS (
  SELECT "itemId", jsonb_agg("request" ORDER BY "occurredAt") AS "requests"
  FROM "legacyRequests"
  GROUP BY "itemId"
)
UPDATE "ActivityItem" AS item
SET "openRequests" = "itemRequests"."requests", "hasOpenRequest" = true
FROM "itemRequests"
WHERE item."id" = "itemRequests"."itemId";
