import type { MemoryCircleSource, MemoryScope, MemoryScopeCircle } from "@reintersect/agent-memory";
import type { PostMemoryRun } from "#memory/postFirewall";
import type { RenderedMemoryEntry } from "#memory/types";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { Effect, HashMap } from "effect";
import { withCircleBookmarks } from "#memory/circleBookmarkSource";
import {
  existingMemorySources,
  memoryDedupFacts,
  subjectRoleFactCandidates,
} from "#memory/existingMemories";
import { postRunReadScopes } from "#memory/postFirewall";
import { profileFor } from "#memory/scopes";
import { loadTeamBookmarks } from "#services/circleBookmarks";

export interface PostMemoryContextOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly circleName: string;
  readonly privateSource: boolean;
  readonly run: PostMemoryRun;
  readonly memberIds: ReadonlyArray<string>;
  readonly entries: ReadonlyArray<Pick<RenderedMemoryEntry, "role" | "text">>;
  readonly handleByMemberId: HashMap.HashMap<string, string>;
}

export const loadPostMemoryContext = Effect.fn("memory.postSource.context")(function* ({
  organizationId,
  teamId,
  circleName,
  privateSource,
  run,
  memberIds,
  entries,
  handleByMemberId,
}: PostMemoryContextOptions) {
  const agentMemory = yield* AgentMemory;

  const circleScope: MemoryScopeCircle = { kind: "circle", organizationId, teamId };
  const memberScopes = memberIds.map(
    (memberId): MemoryScope => ({ kind: "member", organizationId, memberId }),
  );
  const readScopes = postRunReadScopes({ circle: circleScope, privateSource, run });
  const circleOffered = run !== "local";
  const scopes: ReadonlyArray<MemoryScope> = [...readScopes, ...memberScopes];
  const scopeProfiles = yield* agentMemory.profile.get({ scopes: readScopes });
  const profiles = HashMap.fromIterable(
    scopeProfiles.map((profile) => [scopeKey(profile.scope), profile.summary] as const),
  );
  const [groups, subjectRoleFacts] = yield* Effect.all(
    [
      agentMemory.findDedupCandidates({
        facts: memoryDedupFacts(
          entries.map(({ role, text }) => ({ context: false, role, text })),
          readScopes,
        ),
        organizationId,
      }),
      subjectRoleFactCandidates({ memberIds, organizationId, scopes: readScopes }),
    ],
    { concurrency: 2 },
  );
  const { existingMemories, memoryIds } = existingMemorySources(
    groups,
    {
      circleHandles: HashMap.make([teamId, "c1"]),
      memberHandles: handleByMemberId,
      repositoryHandles: HashMap.empty(),
    },
    subjectRoleFacts,
  );
  const bookmarks = yield* loadTeamBookmarks(run === "open" ? [teamId] : []);
  const circles: ReadonlyArray<MemoryCircleSource> = circleOffered
    ? [
        withCircleBookmarks(
          {
            handle: "c1",
            name: circleName,
            isPrimary: true,
            profile: profileFor(profiles, circleScope),
          },
          bookmarks.get(teamId) ?? [],
        ),
      ]
    : [];

  return { circleOffered, circles, existingMemories, memberScopes, memoryIds, profiles, scopes };
});
