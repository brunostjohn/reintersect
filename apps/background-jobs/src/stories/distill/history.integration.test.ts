import type { StoryGate } from "@reintersect/effect/schema";
import type { DistillStory } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_ORG_ID } from "@reintersect/database";
import { StoryAudience } from "@reintersect/effect/schema";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, HashSet, Layer, Option } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import {
  block,
  CIRCLE_GATE,
  evidence,
  evidenceMap,
  passContext,
  titleBlock,
  utc,
} from "#stories/write/testFixtures";
import { historyEras } from "./eras.ts";
import { writeEras } from "./history.ts";

const story: DistillStory = {
  organizationId: REINTERSECT_ORG_ID,
  storyId: "distill-history",
  audience: StoryAudience.Workspace(),
  title: "Mobile app",
  circleId: Option.none(),
};

const ERA_ANSWER = {
  eras: [
    { era: "era1", sentences: [{ text: "The team shipped both betas.", cites: ["a_h1", "a_h2"] }] },
  ],
};

const entry = (blockId: string, iso: string) =>
  block(blockId, {
    region: "history",
    sentences: [{ text: `The team shipped ${blockId}.`, cites: [`a_${blockId}`] }],
    dated: { at: utc(`${iso}T00:00:00.000Z`), until: Option.none() },
  });

const loggedEras = (gate: StoryGate | null) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedOpenRouter(() => openRouterAnswer(ERA_ANSWER, 0.01));

    const entries = [entry("h1", "2026-09-01"), entry("h2", "2026-09-15")];
    const ctx = passContext({
      blocks: [titleBlock, ...entries],
      evidence: evidenceMap(
        Array.map(entries, ({ blockId }) => evidence(`a_${blockId}`, { gate })),
      ),
    });
    const eras = historyEras({ ctx, dead: HashSet.empty() });

    yield* writeEras({ story, ctx, eras }).pipe(
      Effect.provide(Layer.mergeAll(log.layer, openRouter.layer, AiObservabilityDisabled)),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    );

    return { eras: eras.length, rows: yield* log.rows };
  });

describe("writeEras privacy", () => {
  it.effect(
    "keeps an era out of the task log once any entry it cites is gated",
    () =>
      Effect.gen(function* () {
        const { eras, rows } = yield* loggedEras(CIRCLE_GATE);

        expect(eras).toBe(1);
        expect(rows).not.toHaveLength(0);
        expect(
          Array.every(rows, ({ input, output }) => Option.isNone(input) && Option.isNone(output)),
        ).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "logs an era that cites only ungated entries",
    () =>
      Effect.gen(function* () {
        const { eras, rows } = yield* loggedEras(null);

        expect(eras).toBe(1);
        expect(rows).not.toHaveLength(0);
        expect(Array.every(rows, ({ input }) => Option.isSome(input))).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
