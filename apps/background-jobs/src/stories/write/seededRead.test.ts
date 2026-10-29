import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, Exit, Layer, Option, Ref } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { instantSleepClock } from "#stories/interactive/testFixtures";
import { StoryDocUnseededError } from "#stories/write/errors";
import { readSeededStory, STORY_SEEDED_READ_ATTEMPTS } from "#stories/write/seededRead";

const STORY_ID = "seeded-read-story";

const UNSEEDED = storyDocJson("");

const SEEDED = storyDocJson(
  "Decisions feature",
  { type: STORY_NODE.region, attrs: { blockId: "rn", kind: "now" } },
  { type: STORY_NODE.region, attrs: { blockId: "rh", kind: "history" } },
);

const scriptedReads = (docs: Array.NonEmptyReadonlyArray<StoryNodeJson>) =>
  Effect.map(Ref.make(0), (count) => ({
    reads: Ref.get(count),
    layer: Layer.succeed(
      StoryCollabClient,
      StoryCollabClient.make({
        read: () =>
          Effect.map(
            Ref.getAndUpdate(count, (reads) => reads + 1),
            (index) => ({
              doc: Option.getOrElse(Array.get(docs, index), () => Array.lastNonEmpty(docs)),
              blocks: [],
              coreSeq: index,
            }),
          ),
        write: () => Effect.dieMessage("This test never writes"),
      }),
    ),
  }));

const readOnce = readSeededStory({ storyId: STORY_ID, request: { gates: [] } });

describe("readSeededStory", () => {
  it.effect("waits for the owner's seed instead of handing the writer an empty document", () =>
    Effect.gen(function* () {
      const collab = yield* scriptedReads([UNSEEDED, SEEDED]);

      const read = yield* readOnce.pipe(Effect.provide(collab.layer));

      expect(read.doc).toStrictEqual(SEEDED);
      expect(yield* collab.reads).toBe(2);
    }).pipe(Effect.withClock(instantSleepClock(0))),
  );

  it.effect("gives up with a typed failure when the document never gets its seed", () =>
    Effect.gen(function* () {
      const collab = yield* scriptedReads([UNSEEDED]);

      const exit = yield* readOnce.pipe(Effect.provide(collab.layer), Effect.exit);

      expect(exit).toStrictEqual(Exit.fail(new StoryDocUnseededError({ storyId: STORY_ID })));
      expect(yield* collab.reads).toBe(STORY_SEEDED_READ_ATTEMPTS);
    }).pipe(Effect.withClock(instantSleepClock(0))),
  );

  it.effect("reads a titled document straight through, regions or not", () =>
    Effect.gen(function* () {
      const titled = storyDocJson("Launch", paragraph("p1", text("The launch is on Friday.")));
      const collab = yield* scriptedReads([titled]);

      const read = yield* readOnce.pipe(Effect.provide(collab.layer));

      expect(read.doc).toStrictEqual(titled);
      expect(yield* collab.reads).toBe(1);
    }).pipe(Effect.withClock(instantSleepClock(0))),
  );
});
