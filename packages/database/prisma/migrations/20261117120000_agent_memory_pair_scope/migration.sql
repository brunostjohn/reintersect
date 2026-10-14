-- db-object AgentMemory_pair_scope_check sha256:dd00b548c8a68912305d4136d38eed7a0e35de0596ce5408283a939530c54a74
ALTER TABLE "AgentMemory" DROP CONSTRAINT IF EXISTS "AgentMemory_pair_scope_check";
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_pair_scope_check" CHECK (("scopeKind" <> 'pair' AND "pairMemberAId" IS NULL AND "pairMemberBId" IS NULL)
    OR ("scopeKind" = 'pair' AND "pairMemberAId" IS NOT NULL AND "pairMemberBId" IS NOT NULL AND "pairMemberAId" COLLATE "C" < "pairMemberBId" COLLATE "C" AND "memberId" IS NULL AND "teamId" IS NULL AND "repositoryId" IS NULL));
