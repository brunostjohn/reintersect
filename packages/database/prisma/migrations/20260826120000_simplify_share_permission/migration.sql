-- AlterEnum
CREATE TYPE "SharePermission_new" AS ENUM ('read', 'readWrite');
ALTER TABLE "SharedMemberToMemberAgentConversation"
  ALTER COLUMN "permission" TYPE "SharePermission_new"
  USING (
    CASE "permission"::text
      WHEN 'readReactCommentWrite' THEN 'readWrite'
      ELSE 'read'
    END
  )::"SharePermission_new";
ALTER TABLE "SharedCircleToMemberAgentConversation"
  ALTER COLUMN "permission" TYPE "SharePermission_new"
  USING (
    CASE "permission"::text
      WHEN 'readReactCommentWrite' THEN 'readWrite'
      ELSE 'read'
    END
  )::"SharePermission_new";
DROP TYPE "SharePermission";
ALTER TYPE "SharePermission_new" RENAME TO "SharePermission";
