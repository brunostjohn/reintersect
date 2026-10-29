import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { gated, paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, HashMap, Option } from "effect";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { briefReadKey, readNowLinesOnce } from "./now.ts";

const LEADS = circleStoryGate("circle-leads");

const PRIVATE = circleStoryGate("circle-private");

const STORY_ID = "story-pricing";

const nowRegion = (...content: ReadonlyArray<StoryNodeJson>) => [
  { type: STORY_NODE.region, attrs: { blockId: "rn", kind: "now" } } satisfies StoryNodeJson,
  paragraph("n1", ...content),
];

const MIXED_NOW = nowRegion(
  text("Pricing moved to annual plans. "),
  text("The launch waits on "),
  gated("the Acme discount", PRIVATE),
  text(" and "),
  gated("the legal review", LEADS),
  text(". "),
  gated("Finance wants it signed this week.", PRIVATE),
);

const readAs = (gates: ReadonlyArray<StoryGate>) =>
  Effect.gen(function* () {
    const collab = yield* makeStoryCollabClientMemory;

    yield* collab.seed({ storyId: STORY_ID, doc: storyDocJson("Pricing", ...MIXED_NOW) });

    const lines = yield* readNowLinesOnce([{ storyId: STORY_ID, gates }]).pipe(
      Effect.provide(collab.layer),
    );

    return Option.getOrElse(HashMap.get(lines, briefReadKey({ storyId: STORY_ID, gates })), () =>
      Array.empty(),
    );
  });

describe("readNowLinesOnce", () => {
  it.effect(
    "gives a Now sentence every gate its runs carry, even when it mixes open and private runs",
    () =>
      Effect.gen(function* () {
        const lines = yield* readAs([LEADS, PRIVATE]);

        expect(Array.map(lines, ({ text: line, gates }) => [line, gates])).toStrictEqual([
          ["Pricing moved to annual plans.", []],
          ["The launch waits on the Acme discount and the legal review.", [LEADS, PRIVATE]],
          ["Finance wants it signed this week.", [PRIVATE]],
        ]);
      }),
  );

  it.effect("reads only what the reader passes, so a private run never reaches the material", () =>
    Effect.gen(function* () {
      const lines = yield* readAs([]);

      expect(JSON.stringify(lines)).not.toContain("Acme");
      expect(JSON.stringify(lines)).not.toContain("legal review");
      expect(JSON.stringify(lines)).not.toContain("Finance");
      expect(Array.every(lines, ({ gates }) => Array.isEmptyReadonlyArray(gates))).toBe(true);
      expect(Array.map(lines, ({ text: line }) => line)).toContain(
        "Pricing moved to annual plans.",
      );
    }),
  );
});
