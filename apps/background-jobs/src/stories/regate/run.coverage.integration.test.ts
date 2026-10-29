import type { StoryCollabReadOptions, StoryCollabWriteOptions } from "#stories/collab/types";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  circleStoryGate,
  conversationSourceKey,
  dmWindowSourceKey,
  pairStoryGate,
} from "@reintersect/effect/schema";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryCollabUnavailableError } from "#stories/collab/errors";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { StoryRegateRejectedError, StoryRegateUnavailableError } from "./errors.ts";
import { runRegate } from "./run.ts";
import {
  makeCirclePrivate,
  seedRegateStory,
  sourceGateOf,
  storyAudienceRow,
} from "./testFixtures.ts";

const RegateTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const REQUEST_KEY = "regate-coverage-1";

const PRIVATE_GATE = circleStoryGate(PRIVATE_CIRCLE_ID);

const PUBLIC_GATE = circleStoryGate(PUBLIC_CIRCLE_ID);

const PAIR_GATE = pairStoryGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID);

type StoryCollabMemory = Effect.Effect.Success<typeof makeStoryCollabClientMemory>;

const topLevel = (memory: StoryCollabMemory, storyId: string) =>
  Effect.map(memory.core(storyId), (core) =>
    Option.map(core, ({ children }) =>
      Array.map(children, (child) => [child.type.name, child.attrs.gate ?? null] as const),
    ),
  );

const writesOf = (memory: StoryCollabMemory) =>
  Effect.map(memory.requests, (requests) => Array.filter(requests, ({ _tag }) => _tag === "write"));

const UNGATED_DOC = storyDocJson(
  "Launch",
  paragraph("p1", text("Pricing lands at 40.")),
  paragraph("p2", text("We ship Friday.")),
);

const circleScope = (teamId: string) => ({ _tag: "circle" as const, teamId });

describe("runRegate coverage drift", () => {
  it.effect(
    "narrows pair text a circle story wrote ungated once a third member joins the circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const postId = yield* seedConversation(PRIVATE_CIRCLE_ID);
        const dm = yield* db.memberChatMessage.create({
          data: {
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
            content: textDocument("Pricing lands at 40."),
          },
        });
        const storyId = "story-regate-drift";
        const run = runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: circleScope(PRIVATE_CIRCLE_ID),
          requestKey: REQUEST_KEY,
        }).pipe(Effect.provide(memory.layer));

        yield* seedRegateStory({
          storyId,
          audienceTeamId: PRIVATE_CIRCLE_ID,
          sources: [
            {
              kind: "conversation",
              sourceKey: conversationSourceKey(postId),
              entityId: postId,
              gate: PRIVATE_GATE,
            },
            {
              kind: "dmWindow",
              sourceKey: dmWindowSourceKey({
                memberId: BRUNO_MEMBER_ID,
                otherMemberId: FABIA_MEMBER_ID,
                firstMessageId: dm.id,
              }),
              entityId: dm.id,
              gate: PAIR_GATE,
            },
          ],
          citations: [
            ["p1", "dmMessage", dm.id],
            ["p2", "conversation", postId],
          ],
        });
        yield* memory.seed({ storyId, doc: UNGATED_DOC });

        yield* run;

        expect(yield* memory.requests).toStrictEqual([]);

        yield* db.teamMember.create({
          data: { teamId: PRIVATE_CIRCLE_ID, memberId: AUSTIN_MEMBER_ID, role: "member" },
        });

        yield* run;

        expect(yield* writesOf(memory)).toMatchObject([
          {
            storyId,
            request: {
              ops: [{ _tag: "gateContent", blockIds: ["p1"], ranges: [], gate: PAIR_GATE }],
            },
          },
        ]);
        expect(yield* topLevel(memory, storyId)).toStrictEqual(
          Option.some([
            [STORY_NODE.title, null],
            [STORY_NODE.privateSection, PAIR_GATE],
            ["paragraph", null],
          ]),
        );
        expect(yield* storyAudienceRow(storyId)).toMatchObject({
          audienceKind: "circle",
          audienceTeamId: PRIVATE_CIRCLE_ID,
        });
      }).pipe(Effect.provide(RegateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});

interface StoryFailureOptions {
  readonly memory: StoryCollabMemory;
  readonly failing: string;
  readonly mode: "unavailable" | "rejected";
}

const failingFor = ({ memory, failing, mode }: StoryFailureOptions) =>
  Layer.effect(
    StoryCollabClient,
    Effect.map(StoryCollabClient, (delegate) => {
      const unavailable = (storyId: string) =>
        Effect.fail(new StoryCollabUnavailableError({ storyId, reason: "ownerUnavailable" }));

      return StoryCollabClient.make({
        read: (options: StoryCollabReadOptions) =>
          options.storyId === failing && mode === "unavailable"
            ? unavailable(options.storyId)
            : delegate.read(options),
        write: (options: StoryCollabWriteOptions) =>
          options.storyId === failing
            ? Effect.succeed({
                coreSeq: 0,
                results: Array.map(options.request.ops, (_, opIndex) => ({
                  _tag: "rejected" as const,
                  opIndex,
                  reason: "invalidContent" as const,
                })),
              })
            : delegate.write(options),
      });
    }),
  ).pipe(Layer.provide(memory.layer));

const seedTwoCitingStories = Effect.gen(function* () {
  const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
  const sourceKey = conversationSourceKey(postId);

  yield* Effect.forEach(["story-regate-ok", "story-regate-failing"], (storyId) =>
    seedRegateStory({
      storyId,
      sources: [{ kind: "conversation", sourceKey, entityId: postId, gate: null }],
      citations: [["p1", "conversation", postId]],
    }),
  );

  return sourceKey;
});

describe("runRegate per-story isolation", () => {
  it.effect.each([{ mode: "unavailable" }, { mode: "rejected" }] as const)(
    "narrows every other story when one story's doc is $mode, keeps that story's row wide and fails for a retry",
    ({ mode }) =>
      Effect.gen(function* () {
        const memory = yield* makeStoryCollabClientMemory;

        yield* seedAccessWorld;

        const sourceKey = yield* seedTwoCitingStories;

        yield* memory.seed({ storyId: "story-regate-ok", doc: UNGATED_DOC });
        yield* memory.seed({ storyId: "story-regate-failing", doc: UNGATED_DOC });
        yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

        const exit = yield* runRegate({
          organizationId: REINTERSECT_ORG_ID,
          scope: circleScope(PUBLIC_CIRCLE_ID),
          requestKey: REQUEST_KEY,
        }).pipe(
          Effect.provide(failingFor({ memory, failing: "story-regate-failing", mode })),
          Effect.exit,
        );

        expect(exit).toStrictEqual(
          mode === "unavailable"
            ? Exit.fail(new StoryRegateUnavailableError({ storyIds: ["story-regate-failing"] }))
            : Exit.fail(
                new StoryRegateRejectedError({
                  storyIds: ["story-regate-failing"],
                  sourceKeys: [`coverage:${PUBLIC_GATE}:${PUBLIC_GATE}`],
                }),
              ),
        );
        expect(yield* topLevel(memory, "story-regate-ok")).toStrictEqual(
          Option.some([
            [STORY_NODE.title, null],
            [STORY_NODE.privateSection, PUBLIC_GATE],
            ["paragraph", null],
          ]),
        );
        expect(yield* sourceGateOf("story-regate-ok", sourceKey)).toMatchObject({
          gateKey: PUBLIC_GATE,
        });
        expect(yield* sourceGateOf("story-regate-failing", sourceKey)).toMatchObject({
          gateKind: "story",
          gateTeamId: null,
        });
      }).pipe(Effect.provide(RegateTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
