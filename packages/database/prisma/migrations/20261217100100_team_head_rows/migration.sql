SET LOCAL lock_timeout = '5s';
INSERT INTO "TeamHead" (
    "id", "latestStreamEntryId", "latestActivityId", "postCount", "eventCount", "createdAt", "updatedAt"
)
SELECT team."id", team."latestStreamEntryId", team."latestActivityId", team."postCount", team."eventCount",
    team."createdAt", (now() AT TIME ZONE 'UTC')
FROM "Team" AS team
ON CONFLICT ("id") DO NOTHING;
