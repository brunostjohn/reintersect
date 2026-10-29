import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryCollabRecordedRequest } from "#stories/collab/types";
import type { StoryOp } from "#stories/write/contract";
import type { StoryPassContext } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { paragraph as docParagraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Array, Effect, HashSet, Layer } from "effect";
import {
  ACCESS_TEST_TIMEOUT,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { StoryCollabClient } from "#stories/collab/client";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload } from "#stories/regate/contract";
import { applyWriterPass } from "#stories/write/apply";
import { recheckEvidence, STORY_RECHECKED_SUMMARY } from "#stories/write/applyGates";
import {
  addHistory,
  block,
  evidence,
  evidenceMap,
  paragraph,
  passContext,
  passResult,
  retitle,
  reviseBlock,
  rewriteNow,
  sentence,
  titleBlock,
} from "#stories/write/testFixtures";
import { NotificationsTestLayer } from "#testFixtures/notifications";

const STORY_ID = "apply-gates";

const marker = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const seedDoc = (postId: string) =>
  storyDocJson(
    "Launch",
    docParagraph(
      "b1",
      text("Legal flagged the terms.", {
        type: "provenance",
        attrs: { sources: [{ kind: "post", ref: postId, quote: null }] },
      }),
    ),
    marker("rn", "now"),
    docParagraph("n1", text("Old now.")),
    marker("rh", "history"),
  );

const isWrite = (request: StoryCollabRecordedRequest) => request._tag === "write";

const withWorld = <A, E, R>(
  test: (
    memory: Effect.Effect.Success<typeof makeStoryCollabClientMemory>,
  ) => Effect.Effect<A, E, R>,
) =>
  Effect.flatMap(makeStoryCollabClientMemory, (memory) =>
    test(memory).pipe(
      Effect.provide(
        Layer.mergeAll(
          memory.layer,
          createAllDbsLayer({ seed: true }),
          NotificationsTestLayer,
          StorySchedulingTestLayer,
        ),
      ),
    ),
  );

const regates = scheduledStoryJobs(REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload);

const gatheredWhilePublic = (memory: Effect.Effect.Success<typeof makeStoryCollabClientMemory>) =>
  Effect.gen(function* () {
    const collab = yield* StoryCollabClient;

    yield* seedAccessWorld;
    yield* seedStory(STORY_ID);

    const narrowing = yield* seedPost({ teamId: PUBLIC_CIRCLE_ID });

    yield* memory.seed({ storyId: STORY_ID, doc: seedDoc(narrowing) });

    const read = yield* collab.read({ storyId: STORY_ID, request: { gates: [] } });

    return passContext({
      storyId: STORY_ID,
      read,
      blocks: [
        titleBlock,
        block("b1", { sentences: [{ text: "Legal flagged the terms.", cites: [] }] }),
        block("n1", { region: "now", sentences: [{ text: "Old now.", cites: [] }] }),
      ],
      evidence: evidenceMap([
        evidence("e1", {
          provenance: { kind: "post", ref: narrowing, quote: null },
          sourceKey: `conv:${narrowing}`,
        }),
        evidence("e2"),
      ]),
    });
  });

const goPrivate = Effect.flatMap(PrismaService, (db) =>
  db.team.update({ where: { id: PUBLIC_CIRCLE_ID }, data: { visibility: "private" } }),
);

const apply = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOp>) =>
  applyWriterPass({ reason: "scheduled", result: passResult(ctx, ops) });

describe("recheckEvidence", () => {
  it.effect(
    "finds the evidence whose circle went private after the gather",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const ctx = yield* gatheredWhilePublic(memory);

          const before = yield* recheckEvidence(ctx);

          yield* goPrivate;

          const after = yield* recheckEvidence(ctx);

          expect(before.narrowed).toBe(false);
          expect(HashSet.size(before.uncovered)).toBe(0);
          expect(HashSet.size(before.narrowedBlocks)).toBe(0);
          expect(after.narrowed).toBe(true);
          expect(Array.fromIterable(after.uncovered)).toStrictEqual(["e1"]);
          expect(Array.fromIterable(after.narrowedBlocks)).toStrictEqual(["b1"]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );
});

describe("applyWriterPass gate re-check", () => {
  it.effect(
    "lands nothing citing a circle that went private after the pass gathered it",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const ctx = yield* gatheredWhilePublic(memory);

          yield* goPrivate;

          const applied = yield* apply(ctx, [rewriteNow(), retitle()]);

          expect(
            Array.map(applied.dropped, ({ index, reason }) => ({ index, reason })),
          ).toStrictEqual([
            { index: 0, reason: "uncovered" },
            { index: 1, reason: "uncovered" },
          ]);
          expect(yield* db.storyRevision.count({ where: { storyId: STORY_ID } })).toBe(0);
          expect(Array.filter(yield* memory.requests, isWrite)).toStrictEqual([]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps what still cites covered material and writes a plain summary in place of the model's",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const ctx = yield* gatheredWhilePublic(memory);

          yield* goPrivate;

          const applied = yield* apply(ctx, [
            rewriteNow({ paragraphs: [paragraph(sentence("The launch moved to Friday.", "e2"))] }),
            addHistory(),
          ]);
          const revision = yield* db.storyRevision.findFirstOrThrow({
            where: { storyId: STORY_ID },
            select: { summary: true },
          });

          expect(
            Array.map(applied.dropped, ({ index, reason }) => ({ index, reason })),
          ).toStrictEqual([{ index: 1, reason: "uncovered" }]);
          expect(Array.map(applied.applied, ({ op }) => op.kind)).toStrictEqual(["RewriteNow"]);
          expect(revision.summary).toBe(STORY_RECHECKED_SUMMARY);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps the model's summary while everything the pass read is still covered",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          const ctx = yield* gatheredWhilePublic(memory);

          const applied = yield* apply(ctx, [rewriteNow(), retitle()]);
          const revision = yield* db.storyRevision.findFirstOrThrow({
            where: { storyId: STORY_ID },
            select: { summary: true },
          });

          expect(applied.dropped).toStrictEqual([]);
          expect(revision.summary).toBe("Now reflects the Friday launch.");
          expect(yield* regates).toStrictEqual([]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks for a story regate when a narrow lands between the check and the write",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const collab = yield* StoryCollabClient;

          const ctx = yield* gatheredWhilePublic(memory);
          const narrowNow = Effect.orDie(
            db.team.update({ where: { id: PUBLIC_CIRCLE_ID }, data: { visibility: "private" } }),
          );
          const narrowsMidWrite = StoryCollabClient.make({
            read: collab.read,
            write: (options) => Effect.zipRight(narrowNow, collab.write(options)),
          });

          const applied = yield* apply(ctx, [rewriteNow()]).pipe(
            Effect.provideService(StoryCollabClient, narrowsMidWrite),
          );

          expect(applied.dropped).toStrictEqual([]);
          expect(Array.map(yield* regates, ({ payload }) => payload.scope)).toStrictEqual([
            { _tag: "story", storyId: STORY_ID },
          ]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves a block whose own citation went private for regate to narrow, rather than rewrite it",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const ctx = yield* gatheredWhilePublic(memory);
          const revise = reviseBlock("b1", {
            paragraphs: [paragraph(sentence("The terms are settled.", "e2"))],
          });

          yield* goPrivate;

          const applied = yield* apply(ctx, [revise]);

          expect(
            Array.map(applied.dropped, ({ index, reason }) => ({ index, reason })),
          ).toStrictEqual([{ index: 0, reason: "uncovered" }]);
          expect(Array.filter(yield* memory.requests, isWrite)).toStrictEqual([]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );
});
