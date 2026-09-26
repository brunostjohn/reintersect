import type { MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PENDING_CHOICE_CONVERSATION_ID } from "@reintersect/database/agentFixtures";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { BRUNO_TEAM_ID, createAllDbsLayer, FABIA_TEAM_ID } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { buildMemoryScopeInputs } from "#memory/scopes";

const SHARED_WITH_CIRCLE_CONVERSATION_ID = "ltcvsharedcircle";

const OWNER = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const memberScope = (memberId: string): MemoryScope => ({
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId,
});

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      MemoryRepositoryAccessAllowAll,
    ),
  ),
);

const putMemberProfiles = Effect.gen(function* () {
  const agentMemory = yield* AgentMemory;

  yield* Effect.forEach(
    [
      [BRUNO_MEMBER_ID, "Bruno is interviewing at Stripe next week."],
      [AUSTIN_MEMBER_ID, "Austin's partner Ana runs the pottery studio."],
    ] as const,
    ([memberId, summary]) =>
      agentMemory.profile.put({
        factsRevision: 1,
        model: null,
        promptVersion: "test",
        scope: memberScope(memberId),
        summary,
        summaryKind: "fallback",
      }),
  );
});

const circleScope = (teamId: string): MemoryScope => ({
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId,
});

const allowedFor = Effect.fn("test.allowedFor")(function* (conversationId: string) {
  const agentMemory = yield* AgentMemory;

  return yield* agentMemory.access.allowedScopesForConversation({
    conversationId,
    subject: OWNER,
  });
});

describe("buildMemoryScopeInputs", () => {
  it.effect(
    "keeps every author's member scope as a write target but reads none of them in a shared conversation",
    () =>
      Effect.gen(function* () {
        yield* putMemberProfiles;

        const inputs = yield* buildMemoryScopeInputs({
          allowed: yield* allowedFor(SHARED_WITH_CIRCLE_CONVERSATION_ID),
          authorMemberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
          owner: OWNER,
          personalExtraction: false,
          primaryCircleIds: [],
          repositoryCandidates: [],
        });

        expect(inputs.scopes).toEqual(
          expect.arrayContaining([memberScope(BRUNO_MEMBER_ID), memberScope(AUSTIN_MEMBER_ID)]),
        );
        expect(inputs.readScopes.some((scope) => scope.kind === "member")).toBe(false);
        expect(inputs.peopleProfiles).toEqual([]);
        expect(inputs.people.map(({ handle }) => handle)).toEqual(["m1", "m2"]);
        expect(inputs.members[0]?.handle).toBe("m3");
        expect(inputs.members.map(({ handle }) => handle)).toEqual(
          inputs.directoryIdentities.map(({ handle }) => handle),
        );
        expect(inputs.directoryIdentities.map(({ memberId }) => memberId)).not.toContain(
          BRUNO_MEMBER_ID,
        );
        expect(inputs.directoryIdentities.map(({ memberId }) => memberId)).not.toContain(
          AUSTIN_MEMBER_ID,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads the owner's own profile in a private conversation",
    () =>
      Effect.gen(function* () {
        yield* putMemberProfiles;

        const inputs = yield* buildMemoryScopeInputs({
          allowed: yield* allowedFor(PENDING_CHOICE_CONVERSATION_ID),
          authorMemberIds: [BRUNO_MEMBER_ID],
          owner: OWNER,
          personalExtraction: true,
          primaryCircleIds: [],
          repositoryCandidates: [],
        });

        expect(inputs.readScopes).toContainEqual(memberScope(BRUNO_MEMBER_ID));
        expect(inputs.peopleProfiles.map(({ handle }) => handle)).toEqual(["m1"]);
        expect(inputs.peopleProfiles[0]?.profile.length).toBeGreaterThan(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "carries a circle's pinned bookmarks and leaves the key off a circle without any",
    () =>
      Effect.gen(function* () {
        const inputs = yield* buildMemoryScopeInputs({
          allowed: [circleScope(BRUNO_TEAM_ID), circleScope(FABIA_TEAM_ID)],
          authorMemberIds: [BRUNO_MEMBER_ID],
          owner: OWNER,
          personalExtraction: false,
          primaryCircleIds: [BRUNO_TEAM_ID],
          repositoryCandidates: [],
        });
        const circleFor = (teamId: string) => {
          const handle = inputs.circleIdentities.find(
            (identity) => identity.teamId === teamId,
          )?.handle;

          return inputs.circles.find((circle) => circle.handle === handle);
        };

        expect(circleFor(BRUNO_TEAM_ID)?.bookmarks).toStrictEqual([
          { name: "Scratchpad", href: "https://www.notion.so", folder: null },
        ]);
        expect(circleFor(FABIA_TEAM_ID)).toBeDefined();
        expect(circleFor(FABIA_TEAM_ID)).not.toHaveProperty("bookmarks");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
