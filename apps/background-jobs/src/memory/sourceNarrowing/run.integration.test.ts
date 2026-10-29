import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Effect } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  disableMembership,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  SOLO_CIRCLE_ID,
  seedAccessWorld,
  TIE_B_CIRCLE_ID,
} from "#stories/access/testFixtures";
import { makeCirclePrivate } from "#stories/regate/testFixtures";
import { narrowSourceMemories } from "./run.ts";
import {
  circleScope,
  fromChat,
  fromPost,
  NarrowingTestLayer,
  rememberedIn,
  retirementRequests,
  scopeKeyOf,
  seedChat,
  seedMemory,
  WORKSPACE,
  WORKSPACE_KEY,
} from "./testFixtures.ts";

const goPrivateWithout = (teamId: string, memberId: string) =>
  Effect.zipRight(makeCirclePrivate(teamId), disableMembership({ teamId, memberId }));

describe("narrowSourceMemories", () => {
  it.effect(
    "narrows a workspace memory from a circle that went private and leaves its circle memory",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);

        yield* seedMemory({
          id: "narrow-workspace",
          scope: WORKSPACE,
          provenance: [fromPost(postId)],
        });
        yield* seedMemory({
          id: "narrow-circle",
          scope: circleScope(PUBLIC_CIRCLE_ID),
          provenance: [fromPost(postId)],
        });
        yield* goPrivateWithout(PUBLIC_CIRCLE_ID, AUSTIN_MEMBER_ID);

        yield* narrowSourceMemories({
          organizationId: REINTERSECT_ORG_ID,
          source: "circle",
          id: PUBLIC_CIRCLE_ID,
        });

        expect(yield* scopeKeyOf("narrow-workspace")).toBe(`circle:${PUBLIC_CIRCLE_ID}`);
        expect(yield* scopeKeyOf("narrow-circle")).toBe(`circle:${PUBLIC_CIRCLE_ID}`);
        expect(yield* retirementRequests).toStrictEqual([]);
      }).pipe(Effect.provide(NarrowingTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps member memories even once their member can no longer read the circle",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);

        yield* seedMemory({
          id: "narrow-austin",
          scope: { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: AUSTIN_MEMBER_ID },
          provenance: [fromPost(postId)],
        });
        yield* seedMemory({
          id: "narrow-bruno",
          scope: { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
          provenance: [fromPost(postId)],
        });
        yield* goPrivateWithout(PUBLIC_CIRCLE_ID, AUSTIN_MEMBER_ID);

        yield* narrowSourceMemories({
          organizationId: REINTERSECT_ORG_ID,
          source: "circle",
          id: PUBLIC_CIRCLE_ID,
        });

        expect(yield* retirementRequests).toStrictEqual([]);
        expect(yield* scopeKeyOf("narrow-austin")).toBe(`member:${AUSTIN_MEMBER_ID}`);
        expect(yield* scopeKeyOf("narrow-bruno")).toBe(`member:${BRUNO_MEMBER_ID}`);
      }).pipe(Effect.provide(NarrowingTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "narrows an unshared chat's memory to a circle it is still shared with, else retires it",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedChat({ id: "narrow-chat-solo", sharedWith: [SOLO_CIRCLE_ID] });
        yield* seedChat({ id: "narrow-chat-alone", sharedWith: [] });
        yield* seedMemory({
          id: "narrow-chat-workspace",
          scope: WORKSPACE,
          provenance: [fromChat("narrow-chat-solo")],
        });
        yield* seedMemory({
          id: "narrow-chat-remembered",
          scope: WORKSPACE,
          provenance: [rememberedIn("narrow-chat-solo")],
        });
        yield* seedMemory({
          id: "narrow-chat-circle",
          scope: circleScope(PRIVATE_CIRCLE_ID),
          provenance: [fromChat("narrow-chat-alone")],
        });

        yield* narrowSourceMemories({
          organizationId: REINTERSECT_ORG_ID,
          source: "agentChat",
          id: "narrow-chat-solo",
        });
        yield* narrowSourceMemories({
          organizationId: REINTERSECT_ORG_ID,
          source: "agentChat",
          id: "narrow-chat-alone",
        });

        expect(yield* scopeKeyOf("narrow-chat-workspace")).toBe(`circle:${SOLO_CIRCLE_ID}`);
        expect(yield* scopeKeyOf("narrow-chat-remembered")).toBe(WORKSPACE_KEY);
        expect(yield* retirementRequests).toStrictEqual([["narrow-chat-circle"]]);
      }).pipe(Effect.provide(NarrowingTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "narrows a memory with two sources to what both allow, and retires one nothing fits",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const privatePost = yield* seedConversation(PRIVATE_CIRCLE_ID);
        const soloPost = yield* seedConversation(SOLO_CIRCLE_ID);
        const austinPost = yield* seedConversation(TIE_B_CIRCLE_ID);

        yield* seedMemory({
          id: "narrow-both-fit",
          scope: WORKSPACE,
          provenance: [fromPost(privatePost), fromPost(soloPost)],
        });
        yield* seedMemory({
          id: "narrow-none-fit",
          scope: WORKSPACE,
          provenance: [fromPost(privatePost), fromPost(austinPost)],
        });

        yield* narrowSourceMemories({
          organizationId: REINTERSECT_ORG_ID,
          source: "circle",
          id: PRIVATE_CIRCLE_ID,
        });

        expect(yield* scopeKeyOf("narrow-both-fit")).toBe(`circle:${SOLO_CIRCLE_ID}`);
        expect(yield* scopeKeyOf("narrow-none-fit")).toBe(WORKSPACE_KEY);
        expect(yield* retirementRequests).toStrictEqual([["narrow-none-fit"]]);
      }).pipe(Effect.provide(NarrowingTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "changes nothing on a rerun once the first run has settled",
    () =>
      Effect.gen(function* () {
        const agentMemory = yield* AgentMemory;

        yield* seedAccessWorld;

        const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);

        yield* seedMemory({
          id: "rerun-workspace",
          scope: WORKSPACE,
          provenance: [fromPost(postId)],
        });
        const austinPost = yield* seedConversation(TIE_B_CIRCLE_ID);

        yield* seedMemory({
          id: "rerun-unfit",
          scope: WORKSPACE,
          provenance: [fromPost(postId), fromPost(austinPost)],
        });
        yield* goPrivateWithout(PUBLIC_CIRCLE_ID, AUSTIN_MEMBER_ID);

        const narrow = narrowSourceMemories({
          organizationId: REINTERSECT_ORG_ID,
          source: "circle",
          id: PUBLIC_CIRCLE_ID,
        });

        yield* narrow;

        const firstRequests = yield* retirementRequests;

        yield* Effect.forEach(firstRequests, (memoryIds) =>
          agentMemory.retractMemories({ organizationId: REINTERSECT_ORG_ID, memoryIds }),
        );
        yield* narrow;

        expect(firstRequests).toStrictEqual([["rerun-unfit"]]);
        expect(yield* retirementRequests).toStrictEqual(firstRequests);
        expect(yield* scopeKeyOf("rerun-workspace")).toBe(`circle:${PUBLIC_CIRCLE_ID}`);
      }).pipe(Effect.provide(NarrowingTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
