BEGIN;
SET LOCAL lock_timeout = '5s';
DROP INDEX "Team_slug_orgId_idx";
COMMIT;
