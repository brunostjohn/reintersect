import type { InteractiveCollab } from "./testFixtures.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { circleStoryGate } from "@reintersect/effect/schema";
import { gated, paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, MutableRef, Option } from "effect";
import { openRouterAnswer } from "#stories/task/testFixtures";
import { runStoryAgentRequest } from "./run.ts";
import {
  cited,
  coreNode,
  INTERACTIVE_TEST_TIMEOUT,
  LAUNCH_TEXT,
  openRouterTextStream,
  PROMPT_BLOCK_ID,
  passageAnchor,
  regionMarker,
  runRecord,
  STEER_TEXT,
  seedPairStory,
  seedRun,
  segmentDoc,
  steerDoc,
  withInteractiveWorld,
} from "./testFixtures.ts";

const STYLE_REWRITE = {
  sentences: [{ text: "The team plans to look over it shortly.", cite: [] }],
  changed: true,
  note: "Made the review sentence shorter.",
};

const seedSteerRun = (collab: InteractiveCollab, instruction: string) =>
  Effect.gen(function* () {
    const story = yield* seedPairStory;

    yield* collab.seed({ storyId: story.id, doc: steerDoc() });

    const runId = yield* seedRun({
      storyId: story.id,
      kind: "steer",
      anchor: passageAnchor({ blockId: "p1", blockText: STEER_TEXT, exact: "review the" }),
      instruction,
    });

    return { storyId: story.id, runId };
  });

const PRIVATE_TEAM = circleStoryGate("team_steer_private");

const privateSteerDoc = () =>
  storyDocJson(
    "Launch",
    regionMarker("rn", "now"),
    paragraph("n1", cited(LAUNCH_TEXT)),
    paragraph(
      "p1",
      text("We ship Friday"),
      gated(" because Acme pays late", PRIVATE_TEAM),
      text(" to the client. Last one."),
    ),
    regionMarker("rh", "history"),
  );

const seedPrivateSteerRun = (collab: InteractiveCollab) =>
  Effect.gen(function* () {
    const story = yield* seedPairStory;

    yield* collab.seed({ storyId: story.id, doc: privateSteerDoc() });

    const runId = yield* seedRun({
      storyId: story.id,
      kind: "steer",
      anchor: passageAnchor({ blockId: "p1", blockText: "We ship Friday", exact: "ship Friday" }),
      instruction: "make it clearer",
    });

    return { storyId: story.id, runId };
  });

const blockRuns = (collab: InteractiveCollab, storyId: string, blockId: string) =>
  Effect.map(
    coreNode(collab, storyId, blockId),
    Option.map((node) =>
      node.children.map((child) => [
        child.textContent,
        child.marks.map((mark) => mark.attrs.gate ?? mark.type.name),
      ]),
    ),
  );

const blockText = (collab: InteractiveCollab, storyId: string, blockId: string) =>
  Effect.map(
    coreNode(collab, storyId, blockId),
    Option.map(({ textContent }) => textContent),
  );

describe("runStoryAgentRequest Steer", () => {
  it.effect(
    "rewrites the whole sentences around the highlight and nothing else",
    () =>
      withInteractiveWorld(
        () => () => openRouterAnswer(STYLE_REWRITE, 0.01),
        ({ collab, model }) =>
          Effect.gen(function* () {
            const db = yield* PrismaService;

            const { storyId, runId } = yield* seedSteerRun(collab, "make it shorter");

            yield* runStoryAgentRequest({ runId, action: "run" });

            const run = yield* runRecord(runId);
            const revision = yield* db.storyRevision.findFirstOrThrow({ where: { storyId } });

            expect(run).toMatchObject({ state: "applied", segmentBlockIds: ["p1"] });
            expect(yield* blockText(collab, storyId, "p1")).toStrictEqual(
              Option.some("First sentence here. The team plans to look over it shortly. Last one."),
            );
            expect(revision).toMatchObject({
              reason: "steer",
              summary: "Made the review sentence shorter.",
            });
            expect(JSON.stringify(model.requests[0]?.messages)).toContain(
              "⟦The team will review the plan soon.⟧",
            );
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "fails without writing when a style rewrite of a person's text adds a date",
    () =>
      withInteractiveWorld(
        () => () =>
          openRouterAnswer(
            {
              sentences: [{ text: "The team will review the plan on Friday.", cite: [] }],
              changed: true,
              note: null,
            },
            0.01,
          ),
        ({ collab, model }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* seedSteerRun(collab, "make it clearer");

            yield* runStoryAgentRequest({ runId, action: "run" });

            expect(yield* runRecord(runId)).toMatchObject({ state: "failed", error: "invalid" });
            expect(model.requests).toHaveLength(2);
            expect(yield* blockText(collab, storyId, "p1")).toStrictEqual(Option.some(STEER_TEXT));
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "fails without writing when the block changed while the model worked",
    () => {
      const storyRef = MutableRef.make("");
      const edited = "First sentence here. Someone rewrote this part. Last one.";

      return withInteractiveWorld(
        (collab) => () => {
          Effect.runSync(collab.seed({ storyId: MutableRef.get(storyRef), doc: steerDoc(edited) }));

          return openRouterAnswer(STYLE_REWRITE, 0.01);
        },
        ({ collab }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* seedSteerRun(collab, "make it shorter");

            MutableRef.set(storyRef, storyId);

            yield* runStoryAgentRequest({ runId, action: "run" });

            expect(yield* runRecord(runId)).toMatchObject({
              state: "failed",
              error: "blockChanged",
            });
            expect(yield* blockText(collab, storyId, "p1")).toStrictEqual(Option.some(edited));
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true })));
    },
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "rewrites a sentence around private text the run can't see and keeps that text in place",
    () =>
      withInteractiveWorld(
        () => () =>
          openRouterAnswer(
            {
              sentences: [{ text: "We plan to ship Friday⟪1⟫ for the client.", cite: [] }],
              changed: true,
              note: "Reworded the shipping sentence.",
            },
            0.01,
          ),
        ({ collab, model }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* seedPrivateSteerRun(collab);

            yield* runStoryAgentRequest({ runId, action: "run" });

            const sent = JSON.stringify(model.requests[0]?.messages);

            expect(yield* runRecord(runId)).toMatchObject({ state: "applied" });
            expect(yield* blockRuns(collab, storyId, "p1")).toStrictEqual(
              Option.some([
                ["We plan to ship Friday", []],
                [" because Acme pays late", [PRIVATE_TEAM]],
                [" for the client. Last one.", []],
              ]),
            );
            expect(sent).toContain("⟦We ship Friday⟪1⟫ to the client.⟧");
            expect(sent).toContain("⟪1⟫ is private text you can't see.");
            expect(sent).not.toContain("Acme pays late");
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "fails without writing when the model drops the private text's marker",
    () =>
      withInteractiveWorld(
        () => () =>
          openRouterAnswer(
            {
              sentences: [{ text: "We plan to ship Friday for the client.", cite: [] }],
              changed: true,
              note: null,
            },
            0.01,
          ),
        ({ collab, model }) =>
          Effect.gen(function* () {
            const { storyId, runId } = yield* seedPrivateSteerRun(collab);

            yield* runStoryAgentRequest({ runId, action: "run" });

            expect(yield* runRecord(runId)).toMatchObject({ state: "failed", error: "invalid" });
            expect(model.requests).toHaveLength(2);
            expect(yield* blockText(collab, storyId, "p1")).toStrictEqual(
              Option.some("We ship Friday because Acme pays late to the client. Last one."),
            );
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );

  it.effect(
    "supersedes the /agent run whose passage a later Steer rewrote",
    () =>
      withInteractiveWorld(
        () => (request) =>
          request.stream === true
            ? openRouterTextStream([`${LAUNCH_TEXT} [[a1]]`])
            : openRouterAnswer(
                {
                  sentences: [{ text: "The launch is on Friday now.", cite: ["a1"] }],
                  changed: true,
                  note: null,
                },
                0.01,
              ),
        ({ collab }) =>
          Effect.gen(function* () {
            const story = yield* seedPairStory;

            yield* collab.seed({ storyId: story.id, doc: segmentDoc() });

            const asked = yield* seedRun({
              storyId: story.id,
              kind: "prompt",
              promptBlockId: PROMPT_BLOCK_ID,
              instruction: "Write about the launch",
            });

            yield* runStoryAgentRequest({ runId: asked, action: "run" });

            const [segmentBlockId] = (yield* runRecord(asked)).segmentBlockIds;
            const steered = yield* seedRun({
              storyId: story.id,
              kind: "steer",
              anchor: passageAnchor({
                blockId: segmentBlockId ?? "",
                blockText: LAUNCH_TEXT,
                exact: "moved to Friday",
              }),
              instruction: "say it more directly",
            });

            yield* runStoryAgentRequest({ runId: steered, action: "run" });

            expect((yield* runRecord(steered)).state).toBe("applied");
            expect((yield* runRecord(asked)).state).toBe("superseded");
            expect(yield* blockText(collab, story.id, segmentBlockId ?? "")).toStrictEqual(
              Option.some("The launch is on Friday now."),
            );
          }),
      ).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    INTERACTIVE_TEST_TIMEOUT,
  );
});
