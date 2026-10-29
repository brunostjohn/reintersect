import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { InteractiveCollab } from "./testFixtures.ts";
import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, MutableRef, Option, Runtime } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import { PUBLIC_CIRCLE_ID, seedAccessWorld, TIE_B_CIRCLE_ID } from "#stories/access/testFixtures";
import { makeCirclePrivate } from "#stories/regate/testFixtures";
import { openRouterAnswer } from "#stories/task/testFixtures";
import { gatherInteractiveContext, readInteractiveStory } from "./context.ts";
import { runStoryAgentRequest } from "./run.ts";
import {
  cited,
  coreNode,
  coreTexts,
  INTERACTIVE_TEST_TIMEOUT,
  LAUNCH_TEXT,
  openRouterTextStream,
  PROMPT_BLOCK_ID,
  passageAnchor,
  promptNode,
  regionMarker,
  runRecord,
  STEER_TEXT,
  seedPairStory,
  seedRun,
  withInteractiveWorld,
} from "./testFixtures.ts";

const INSTRUCTION = "Write about the launch";

const STYLE_REWRITE = {
  sentences: [{ text: "The team plans to look over it shortly.", cite: [] }],
  changed: true,
  note: "Made the review sentence shorter.",
};

const CITED_REWRITE = {
  ...STYLE_REWRITE,
  sentences: [{ text: "The team plans to look over it shortly.", cite: ["a2"] }],
};

const STEERED_TEXT = "First sentence here. The team plans to look over it shortly. Last one.";

const citedPost = (postId: string, value: string) =>
  text(value, {
    type: "provenance",
    attrs: { sources: [{ kind: "post", ref: postId, quote: value }] },
  });

interface CitedDocOptions {
  readonly now: StoryNodeJson;
  readonly body: StoryNodeJson;
}

const citedDoc = ({ now, body }: CitedDocOptions) =>
  storyDocJson("Launch", regionMarker("rn", "now"), now, body, regionMarker("rh", "history"));

interface SeedSteerOptions {
  readonly collab: InteractiveCollab;
  readonly doc: StoryNodeJson;
}

const seedSteer = ({ collab, doc }: SeedSteerOptions) =>
  Effect.gen(function* () {
    const story = yield* seedPairStory;

    yield* collab.seed({ storyId: story.id, doc });

    const runId = yield* seedRun({
      storyId: story.id,
      kind: "steer",
      anchor: passageAnchor({ blockId: "p1", blockText: STEER_TEXT, exact: "review the" }),
      instruction: "make it shorter",
    });

    return { storyId: story.id, runId };
  });

const closePublicCircleToFabia = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMember.deleteMany({
    where: { teamId: PUBLIC_CIRCLE_ID, memberId: FABIA_MEMBER_ID },
  });
  yield* makeCirclePrivate(PUBLIC_CIRCLE_ID);
});

const narrowingDuringCall = (respond: () => Response) => {
  const hook = MutableRef.make<() => Promise<unknown>>(() => Promise.resolve());

  return {
    script: () => async () => {
      await MutableRef.get(hook)();

      return respond();
    },
    arm: Effect.flatMap(Effect.runtime<PrismaService>(), (runtime) =>
      Effect.sync(() =>
        MutableRef.set(hook, () => Runtime.runPromise(runtime)(closePublicCircleToFabia)),
      ),
    ),
  };
};

const blockText = (collab: InteractiveCollab, storyId: string, blockId: string) =>
  Effect.map(
    coreNode(collab, storyId, blockId),
    Option.map(({ textContent }) => textContent),
  );

const citesPost = (postId: string) => (source: ProvenanceSource) =>
  source.kind === "post" && source.ref === postId;

const requestUndo = (runId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyAgentRun.update({ where: { id: runId }, data: { undoRequestedAt: new Date() } }),
  );

const undoOutcomes = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filterMap(events, ({ event, properties }) =>
    event === "story_run_undone" ? Option.some(properties?.outcome) : Option.none(),
  );
});

const revisionCount = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) => db.storyRevision.count({ where: { storyId } }));

describe("interactive runs re-check what they read", () => {
  it.effect(
    "never offers a passage citing a source that went private as already cited",
    () =>
      withInteractiveWorld(
        () => () => openRouterAnswer(STYLE_REWRITE, 0.01),
        ({ collab }) =>
          Effect.gen(function* () {
            yield* seedAccessWorld;

            const hiddenPostId = yield* seedConversation(TIE_B_CIRCLE_ID);
            const openPostId = yield* seedConversation(PUBLIC_CIRCLE_ID);
            const { storyId } = yield* seedSteer({
              collab,
              doc: citedDoc({
                now: paragraph("n1", citedPost(hiddenPostId, LAUNCH_TEXT)),
                body: paragraph("p1", citedPost(openPostId, STEER_TEXT)),
              }),
            });

            const read = yield* readInteractiveStory({
              organizationId: REINTERSECT_ORG_ID,
              storyId,
              gate: null,
            });
            const context = yield* gatherInteractiveContext(read);
            const offered = Array.map(
              Array.fromIterable(context.ctx.evidence.values()),
              ({ provenance }) => provenance,
            );

            expect(Array.some(offered, citesPost(hiddenPostId))).toBe(false);
            expect(Array.some(offered, citesPost(openPostId))).toBe(true);
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "fails a Steer without writing when a source it read goes private while the model writes",
    () => {
      const narrowing = narrowingDuringCall(() => openRouterAnswer(STYLE_REWRITE, 0.01));

      return withInteractiveWorld(narrowing.script, ({ collab }) =>
        Effect.gen(function* () {
          yield* seedAccessWorld;

          const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
          const { storyId, runId } = yield* seedSteer({
            collab,
            doc: citedDoc({
              now: paragraph("n1", citedPost(postId, LAUNCH_TEXT)),
              body: paragraph("p1", text(STEER_TEXT)),
            }),
          });

          yield* narrowing.arm;
          yield* runStoryAgentRequest({ runId, action: "run" });

          expect(yield* runRecord(runId)).toMatchObject({
            state: "failed",
            error: "gateChanged",
          });
          expect(yield* blockText(collab, storyId, "p1")).toStrictEqual(Option.some(STEER_TEXT));
          expect(yield* revisionCount(storyId)).toBe(0);
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true })));
    },
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "fails an /agent passage without committing when a source it cites goes private mid-stream",
    () => {
      const narrowing = narrowingDuringCall(() => openRouterTextStream([`${LAUNCH_TEXT} [[a1]]`]));

      return withInteractiveWorld(narrowing.script, ({ collab }) =>
        Effect.gen(function* () {
          yield* seedAccessWorld;

          const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
          const story = yield* seedPairStory;

          yield* collab.seed({
            storyId: story.id,
            doc: citedDoc({
              now: paragraph("n1", citedPost(postId, LAUNCH_TEXT)),
              body: promptNode(PROMPT_BLOCK_ID, INSTRUCTION),
            }),
          });

          const runId = yield* seedRun({
            storyId: story.id,
            kind: "prompt",
            promptBlockId: PROMPT_BLOCK_ID,
            instruction: INSTRUCTION,
          });

          yield* narrowing.arm;
          yield* runStoryAgentRequest({ runId, action: "run" });

          expect(yield* runRecord(runId)).toMatchObject({
            state: "failed",
            error: "gateChanged",
            segmentBlockIds: [],
          });
          expect(yield* coreTexts(collab, story.id)).toStrictEqual([
            "Launch",
            "",
            LAUNCH_TEXT,
            INSTRUCTION,
            "",
          ]);
          expect(yield* revisionCount(story.id)).toBe(0);
        }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true })));
    },
    INTERACTIVE_TEST_TIMEOUT,
  );
});

describe("Undo restores only what its readers may still see", () => {
  const steerCitedPassage = (collab: InteractiveCollab) =>
    Effect.gen(function* () {
      yield* seedAccessWorld;

      const postId = yield* seedConversation(PUBLIC_CIRCLE_ID);
      const seeded = yield* seedSteer({
        collab,
        doc: citedDoc({
          now: paragraph("n1", cited(LAUNCH_TEXT)),
          body: paragraph("p1", citedPost(postId, STEER_TEXT)),
        }),
      });

      yield* runStoryAgentRequest({ runId: seeded.runId, action: "run" });

      expect((yield* runRecord(seeded.runId)).state).toBe("applied");

      return { ...seeded, postId };
    });

  it.effect(
    "refuses to bring back a passage whose cited conversation went private to fewer people",
    () =>
      withInteractiveWorld(
        () => () => openRouterAnswer(CITED_REWRITE, 0.01),
        ({ collab }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* steerCitedPassage(collab);

            yield* closePublicCircleToFabia;
            yield* requestUndo(runId);
            yield* runStoryAgentRequest({ runId, action: "undo" });

            expect((yield* runRecord(runId)).state).toBe("undoConflict");
            expect(yield* blockText(collab, storyId, "p1")).toStrictEqual(
              Option.some(STEERED_TEXT),
            );
            expect(yield* revisionCount(storyId)).toBe(1);
            expect(yield* undoOutcomes).toStrictEqual(["narrowed"]);
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "never brings back a passage whose cited conversation was deleted",
    () =>
      withInteractiveWorld(
        () => () => openRouterAnswer(CITED_REWRITE, 0.01),
        ({ collab }) =>
          Effect.gen(function* () {
            const db = yield* PrismaService;

            const { storyId, runId, postId } = yield* steerCitedPassage(collab);

            yield* db.structuringTombstone.create({
              data: {
                organizationId: REINTERSECT_ORG_ID,
                teamId: PUBLIC_CIRCLE_ID,
                kind: "conversation",
                entityId: postId,
              },
            });
            yield* requestUndo(runId);
            yield* runStoryAgentRequest({ runId, action: "undo" });

            expect((yield* runRecord(runId)).state).toBe("undoConflict");
            expect(yield* blockText(collab, storyId, "p1")).toStrictEqual(
              Option.some(STEERED_TEXT),
            );
            expect(yield* undoOutcomes).toStrictEqual(["narrowed"]);
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "still restores a passage whose cited conversation everyone can still read",
    () =>
      withInteractiveWorld(
        () => () => openRouterAnswer(CITED_REWRITE, 0.01),
        ({ collab }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* steerCitedPassage(collab);

            yield* requestUndo(runId);
            yield* runStoryAgentRequest({ runId, action: "undo" });

            expect((yield* runRecord(runId)).state).toBe("undone");
            expect(yield* blockText(collab, storyId, "p1")).toStrictEqual(Option.some(STEER_TEXT));
            expect(yield* undoOutcomes).toStrictEqual(["undone"]);
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );
});
