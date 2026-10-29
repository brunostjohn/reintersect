import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, conversationSourceKey } from "@reintersect/effect/schema";
import {
  gated,
  paragraph,
  privateSection,
  storyDocJson,
  text,
} from "@reintersect/story-doc/testing";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
  TIE_A_CIRCLE_ID,
  TIE_B_CIRCLE_ID,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { runRegate } from "./run.ts";
import { makeCirclePrivate, seedRegateStory, sourceGateOf } from "./testFixtures.ts";

const UnhideableTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const STORY_ID = "story-regate-unhideable";

const OTHER_SECTION_GATE = circleStoryGate(TIE_B_CIRCLE_ID);

const cited = (value: string, replyId: string) =>
  text(value, {
    type: "provenance",
    attrs: { sources: [{ kind: "reply", ref: replyId, quote: "Ship it" }] },
  });

interface UnhideableFixture {
  readonly blocks: (replyId: string) => ReadonlyArray<StoryNodeJson>;
  readonly citedBlockIds: ReadonlyArray<string>;
}

const occurrences = (json: string, needle: string) => json.split(needle).length - 1;

const regateUnhideable = Effect.fn("test.regate.unhideable")(function* ({
  blocks,
  citedBlockIds,
}: UnhideableFixture) {
  const db = yield* PrismaService;

  const memory = yield* makeStoryCollabClientMemory;

  yield* seedAccessWorld;

  const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
  const replyId = `${postId}-reply`;
  const sourceKey = conversationSourceKey(postId);

  yield* db.teamMessageBoardPostComment.create({
    data: { id: replyId, postId, authorId: FABIA_MEMBER_ID, content: textDocument("Ship it.") },
  });
  yield* seedRegateStory({
    storyId: STORY_ID,
    sources: [{ kind: "conversation", sourceKey, entityId: postId, gate: null }],
    citations: Array.map(citedBlockIds, (blockId) => [blockId, "chatMessage", replyId] as const),
  });
  yield* memory.seed({ storyId: STORY_ID, doc: storyDocJson("Launch", ...blocks(replyId)) });
  yield* db.teamMember.deleteMany({
    where: { teamId: PUBLIC_CIRCLE_ID, memberId: AUSTIN_MEMBER_ID },
  });
  yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);

  const exit = yield* runRegate({
    organizationId: REINTERSECT_ORG_ID,
    scope: { _tag: "circle", teamId: PUBLIC_CIRCLE_ID },
    requestKey: "regate-unhideable-1",
  }).pipe(Effect.provide(memory.layer), Effect.exit);

  const requests = yield* memory.requests;
  const core = yield* memory.core(STORY_ID);
  const rewrites = yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);
  const row = yield* sourceGateOf(STORY_ID, sourceKey);

  return {
    exit,
    replyId,
    row,
    lastWrite: Option.getOrNull(Array.findLast(requests, ({ _tag }) => _tag === "write")),
    json: Option.map(core, (doc) => JSON.stringify(doc.toJSON())),
    text: Option.map(core, (doc) => doc.textContent),
    rewrites: Array.map(rewrites, ({ payload }) => payload.storyId),
  };
});

describe("runRegate text it can't hide", () => {
  it.effect(
    "removes what a conflicting gate mark keeps from narrowing, keeps the person's words and succeeds",
    () =>
      Effect.gen(function* () {
        const result = yield* regateUnhideable({
          citedBlockIds: ["p0", "p1"],
          blocks: (replyId) => [
            paragraph("p0", cited("Friday works.", replyId)),
            privateSection(
              { blockId: "s1", gate: OTHER_SECTION_GATE },
              paragraph(
                "p1",
                gated("Only the tie circle knows. ", circleStoryGate(TIE_A_CIRCLE_ID)),
                cited("Ship it.", replyId),
              ),
            ),
          ],
        });

        expect(result.exit).toStrictEqual(Exit.succeed(undefined));
        expect(result.lastWrite).toMatchObject({
          _tag: "write",
          request: {
            origin: { kind: "purge" },
            ops: [
              {
                _tag: "purgeEvidence",
                refs: [{ kind: "chatMessage", id: result.replyId }],
                machineBlockIds: [],
                deletableBlockIds: [],
                withinBlockIds: ["p1"],
              },
            ],
          },
        });
        expect(Option.map(result.json, (json) => occurrences(json, result.replyId))).toStrictEqual(
          Option.some(1),
        );
        expect(result.text).toStrictEqual(
          Option.some("LaunchFriday works.Only the tie circle knows. Ship it."),
        );
        expect(result.rewrites).toStrictEqual([STORY_ID]);
        expect(result.row).toMatchObject({ gateKey: circleStoryGate(PUBLIC_CIRCLE_ID) });
      }).pipe(Effect.provide(UnhideableTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "removes what a section with a different gate keeps from narrowing and succeeds",
    () =>
      Effect.gen(function* () {
        const result = yield* regateUnhideable({
          citedBlockIds: ["s1"],
          blocks: (replyId) => [
            privateSection(
              { blockId: "s1", gate: OTHER_SECTION_GATE },
              paragraph(null, text("We chose Friday. "), cited("Ship it.", replyId)),
            ),
          ],
        });

        expect(result.exit).toStrictEqual(Exit.succeed(undefined));
        expect(result.lastWrite).toMatchObject({
          _tag: "write",
          request: { origin: { kind: "purge" } },
        });
        expect(Option.map(result.json, (json) => json.includes(result.replyId))).toStrictEqual(
          Option.some(false),
        );
        expect(result.text).toStrictEqual(Option.some("LaunchWe chose Friday. Ship it."));
        expect(result.rewrites).toStrictEqual([STORY_ID]);
      }).pipe(Effect.provide(UnhideableTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
