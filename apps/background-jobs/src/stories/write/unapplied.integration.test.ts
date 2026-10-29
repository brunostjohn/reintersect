import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryOp } from "#stories/write/contract";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { StoryCollabClient } from "#stories/collab/client";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { applyWriterPass } from "#stories/write/apply";
import {
  addHistory,
  block,
  passContext,
  passResult,
  retitle,
  rewriteNow,
} from "#stories/write/testFixtures";
import { passNeedsRetry, unappliedOps } from "#stories/write/unapplied";
import { NotificationsTestLayer } from "#testFixtures/notifications";

type StoryCollabMemory = Effect.Effect.Success<typeof makeStoryCollabClientMemory>;

const marker = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const UNSEEDED = storyDocJson("");

const SEEDED = storyDocJson("Decisions feature", marker("rn", "now"), marker("rh", "history"));

const UNSEEDED_TITLE = block("title", { region: "title", kind: "storyTitle", sentences: [] });

const BY_INDEX = Order.mapInput(Order.number, ({ index }: { readonly index: number }) => index);

const seedStory = Effect.flatMap(PrismaService, (db) =>
  db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      title: "Decisions feature",
      createdByKind: "agent",
    },
    select: { id: true },
  }),
);

const writeAfterTheSeed = (memory: StoryCollabMemory, ops: ReadonlyArray<StoryOp>) =>
  Effect.gen(function* () {
    const collab = yield* StoryCollabClient;
    const db = yield* PrismaService;

    const story = yield* seedStory;

    yield* memory.seed({ storyId: story.id, doc: UNSEEDED });

    const read = yield* collab.read({ storyId: story.id, request: { gates: [] } });
    const ctx = passContext({ storyId: story.id, read, blocks: [UNSEEDED_TITLE] });

    yield* memory.seed({ storyId: story.id, doc: SEEDED });

    const applied = yield* applyWriterPass({ reason: "urgent", result: passResult(ctx, ops) });
    const revisions = yield* db.storyRevision.count({ where: { storyId: story.id } });
    const core = yield* memory.core(story.id);
    const requests = yield* memory.requests;

    return { ctx, applied, revisions, core, requests };
  });

const withWorld = <A, E, R>(test: (memory: StoryCollabMemory) => Effect.Effect<A, E, R>) =>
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

describe("a first write planned from a read taken before the owner's seed", () => {
  it.effect(
    "lands nothing on the seeded document and is flagged for a retry instead of passing as written",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const ops = [retitle(), rewriteNow(), addHistory()];

          const { ctx, applied, revisions, core } = yield* writeAfterTheSeed(memory, ops);
          const landing = { result: passResult(ctx, ops), applied };

          expect(
            Array.map(Array.sort(applied.dropped, BY_INDEX), ({ index, reason }) => ({
              index,
              reason,
            })),
          ).toStrictEqual([
            { index: 0, reason: "conflict" },
            { index: 1, reason: "unsupported" },
            { index: 2, reason: "unsupported" },
          ]);
          expect(applied.applied).toStrictEqual([]);
          expect(applied.revisionId).toStrictEqual(Option.none());
          expect(revisions).toBe(0);
          expect(Option.map(core, (doc) => doc.firstChild?.textContent)).toStrictEqual(
            Option.some("Decisions feature"),
          );
          expect(Option.map(unappliedOps(landing), (each) => each.length)).toStrictEqual(
            Option.some(3),
          );
          expect(passNeedsRetry(landing)).toBe(true);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "is still flagged when every op was unsupported and nothing conflicted, so its cursor holds",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const ops = [rewriteNow(), addHistory()];

          const { ctx, applied, revisions, requests } = yield* writeAfterTheSeed(memory, ops);

          expect(applied.conflicted).toBe(false);
          expect(Array.map(applied.dropped, ({ reason }) => reason)).toStrictEqual([
            "unsupported",
            "unsupported",
          ]);
          expect(Array.filter(requests, ({ _tag }) => _tag === "write")).toStrictEqual([]);
          expect(revisions).toBe(0);
          expect(passNeedsRetry({ result: passResult(ctx, ops), applied })).toBe(true);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );
});

describe("a pass whose every op policy held back", () => {
  it.effect(
    "lands nothing but isn't retried, since the same evidence would drop again",
    () =>
      withWorld((memory) =>
        Effect.gen(function* () {
          const collab = yield* StoryCollabClient;

          const story = yield* seedStory;

          yield* memory.seed({
            storyId: story.id,
            doc: storyDocJson(
              "Decisions feature",
              marker("rn", "now"),
              marker("rh", "history"),
              paragraph("hx", text("Oct 23, 2026: The launch moved to Friday.")),
            ),
          });

          const read = yield* collab.read({ storyId: story.id, request: { gates: [] } });
          const ctx = passContext({
            storyId: story.id,
            read,
            blocks: [
              block("hx", {
                region: "history",
                sentences: [{ text: "Oct 23, 2026: The launch moved to Friday.", cites: ["e1"] }],
              }),
            ],
          });
          const ops = [addHistory()];

          const applied = yield* applyWriterPass({
            reason: "urgent",
            result: passResult(ctx, ops),
          });
          const landing = { result: passResult(ctx, ops), applied };

          expect(Array.map(applied.dropped, ({ reason }) => reason)).toStrictEqual(["duplicate"]);
          expect(applied.revisionId).toStrictEqual(Option.none());
          expect(Option.isSome(unappliedOps(landing))).toBe(true);
          expect(passNeedsRetry(landing)).toBe(false);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );
});
