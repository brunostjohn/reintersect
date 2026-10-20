import type { DmPair } from "#dmExtras/types";
import { pairMemoryScope } from "@reintersect/agent-memory";

export const pairScopeOf = (pair: DmPair) =>
  pairMemoryScope({
    organizationId: pair.organizationId,
    memberIds: [pair.memberAId, pair.memberBId],
  });
