import type { StoryReadBlock, StoryReadResult } from "@reintersect/story-doc";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import {
  gated,
  paragraph,
  privateSection,
  storyDocJson,
  text,
} from "@reintersect/story-doc/testing";
import { Array, Effect, Layer, Option, TestServices } from "effect";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryLease } from "#collab/ownership/lease";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { StoryNotFoundError, StoryNotOwnerError, StoryOwnerUnavailableError } from "#collab/types";
import { StoryPassages } from "#mutations/server/stories/passages";
import {
  STORY_PASSAGE_READ_TIMEOUT,
  StoryPassagesLive,
} from "#mutations/server/stories/passagesLive";

const STORY = "story-passages";

const OWNER = "replica-1:owner";

const SELF = "local:passages";

const MAIN = "local:main";

const TEAM_A = circleStoryGate("team-a");

const TEAM_B = circleStoryGate("team-b");

const CORE = storyDocJson(
  "Launch",
  paragraph("p1", text("The launch moves to Friday.")),
  privateSection(
    { blockId: "s1", gate: TEAM_A },
    paragraph("p2", text("Budget is tight.")),
    paragraph("p5", gated("secret plan", TEAM_B)),
  ),
  paragraph("p3", text("Board approved the "), gated("budget for Q3", TEAM_A), text(" yesterday")),
  paragraph("p4", text("go, go, go")),
);

const readBlock = (blockId: string, gate: StoryReadBlock["gate"]): StoryReadBlock => ({
  blockId,
  hash: `hash-${blockId}`,
  gate,
  origin: null,
  region: "body",
});

const READ: StoryReadResult = {
  doc: CORE,
  blocks: [
    readBlock("p1", null),
    readBlock("s1", TEAM_A),
    readBlock("p2", TEAM_A),
    readBlock("p5", TEAM_A),
    readBlock("p3", null),
    readBlock("p4", null),
  ],
  coreSeq: 7,
};

type ReadOutcome = Effect.Effect<
  StoryReadResult,
  StoryNotFoundError | StoryNotOwnerError | StoryOwnerUnavailableError
>;

interface PassagesOptions {
  readonly holder: Option.Option<string>;
  readonly outcomes: ReadonlyArray<ReadOutcome>;
  readonly serving?: ReadonlyArray<string>;
}

const passagesWith = ({ holder, outcomes, serving = [] }: PassagesOptions) => {
  const calls: Array<Record<string, unknown>> = [];
  const rpc = ReplicaRpc.make({
    call: (options) =>
      Effect.suspend(() => {
        const outcome = Option.getOrElse(Array.get(outcomes, calls.length), () =>
          Effect.dieMessage("No more scripted owner answers"),
        );

        calls.push({ to: options.to, payload: options.payload, timeout: options.timeout });

        return outcome;
      }) as never,
    serve: () => Effect.dieMessage("Story passages never serve replica RPC"),
    servingReplicas: Effect.succeed(Array.copy(serving)),
  });
  const lease = StoryLease.make({
    acquire: () => Effect.dieMessage("Story passages never take a lease"),
    renew: () => Effect.dieMessage("Story passages never renew a lease"),
    release: () => Effect.dieMessage("Story passages never release a lease"),
    holder: () => Effect.succeed(holder),
  });
  const passages = StoryPassages.pipe(
    Effect.provide(
      StoryPassagesLive.pipe(
        Layer.provide(
          Layer.mergeAll(
            Layer.succeed(ReplicaRpc, rpc),
            Layer.succeed(StoryLease, lease),
            Layer.succeed(ReplicaIdentity, ReplicaIdentity.make({ replicaKey: SELF })),
            StoryCollabSchema.Default,
          ),
        ),
      ),
    ),
  );

  return { passages, calls };
};

const ownerAnswering = (reads: number) => ({
  holder: Option.some(OWNER),
  outcomes: Array.replicate(Effect.succeed(READ), reads),
});

const anchorOf = (blockId: string, exact: string, start: number): StoryPassageAnchor => ({
  blockId,
  exact,
  prefix: "",
  suffix: "",
  start,
});

const FRIDAY = anchorOf("p1", "Friday", 20);

const READ_PAYLOAD = { storyId: STORY, command: { _tag: "ReadStory", request: { gates: null } } };

describe("story passages through the lease holder", () => {
  it.effect("reads the core from the lease holder within the short timeout", () =>
    Effect.gen(function* () {
      const { passages, calls } = passagesWith(ownerAnswering(1));
      const resolved = yield* passages;

      yield* resolved.blockGate({ storyId: STORY, blockId: "p1" });

      expect(calls).toEqual([
        { to: OWNER, payload: READ_PAYLOAD, timeout: STORY_PASSAGE_READ_TIMEOUT },
      ]);
    }),
  );

  it.effect("reports the innermost section gate of a block, or none for a missing block", () =>
    Effect.gen(function* () {
      const resolved = yield* passagesWith(ownerAnswering(3)).passages;

      expect(yield* resolved.blockGate({ storyId: STORY, blockId: "p1" })).toEqual(
        Option.some(null),
      );
      expect(yield* resolved.blockGate({ storyId: STORY, blockId: "p2" })).toEqual(
        Option.some(TEAM_A),
      );
      expect(yield* resolved.blockGate({ storyId: STORY, blockId: "gone" })).toEqual(Option.none());
    }),
  );

  it.effect("stores start inside the passage's gate run, so hidden text length never shows", () =>
    Effect.gen(function* () {
      const resolved = yield* passagesWith(ownerAnswering(2)).passages;

      const afterHidden = yield* resolved.passage({
        storyId: STORY,
        anchor: { blockId: "p3", exact: "yesterday", prefix: " ", suffix: "", start: 1 },
      });
      const inSection = yield* resolved.passage({
        storyId: STORY,
        anchor: anchorOf("p2", "tight", 10),
      });

      expect(afterHidden).toEqual(
        Option.some({
          anchor: { blockId: "p3", exact: "yesterday", prefix: " ", suffix: "", start: 1 },
          gate: null,
        }),
      );
      expect(inSection).toEqual(
        Option.some({
          anchor: { blockId: "p2", exact: "tight", prefix: "Budget is ", suffix: ".", start: 10 },
          gate: TEAM_A,
        }),
      );
    }),
  );

  it.effect("refuses absent, ambiguous, crossing and doubly gated passages", () =>
    Effect.gen(function* () {
      const resolved = yield* passagesWith(ownerAnswering(5)).passages;

      const passageOf = (anchor: StoryPassageAnchor) =>
        resolved.passage({ storyId: STORY, anchor });

      expect(yield* passageOf(anchorOf("p1", "Tuesday", 0))).toEqual(Option.none());
      expect(
        yield* passageOf({ blockId: "p4", exact: "go", prefix: "x", suffix: "x", start: 2 }),
      ).toEqual(Option.none());
      expect(yield* passageOf(anchorOf("p3", "the budget", 15))).toEqual(Option.none());
      expect(yield* passageOf(anchorOf("p5", "secret", 0))).toEqual(Option.none());
      expect(yield* passageOf(anchorOf("gone", "Friday", 0))).toEqual(Option.none());
    }),
  );

  it.effect("treats a story the owner can't find as having no passage", () =>
    Effect.gen(function* () {
      const resolved = yield* passagesWith({
        holder: Option.some(OWNER),
        outcomes: [Effect.fail(new StoryNotFoundError({ storyId: STORY }))],
      }).passages;

      expect(yield* resolved.blockGate({ storyId: STORY, blockId: "p1" })).toEqual(Option.none());
    }),
  );

  it.effect("asks this process's replica to take over a story nobody owns", () =>
    Effect.gen(function* () {
      const { passages, calls } = passagesWith({
        holder: Option.none(),
        outcomes: [Effect.succeed(READ)],
        serving: ["replica-9:elsewhere", MAIN],
      });
      const resolved = yield* passages;

      expect(yield* resolved.passage({ storyId: STORY, anchor: FRIDAY })).toEqual(
        Option.some({
          anchor: {
            blockId: "p1",
            exact: "Friday",
            prefix: "The launch moves to ",
            suffix: ".",
            start: 20,
          },
          gate: null,
        }),
      );
      expect(calls).toEqual([
        { to: MAIN, payload: READ_PAYLOAD, timeout: STORY_PASSAGE_READ_TIMEOUT },
      ]);
    }),
  );

  it.effect("falls back to any replica that serves story requests", () =>
    Effect.gen(function* () {
      const { passages, calls } = passagesWith({
        holder: Option.none(),
        outcomes: [Effect.succeed(READ)],
        serving: ["replica-9:elsewhere"],
      });
      const resolved = yield* passages;

      yield* resolved.blockGate({ storyId: STORY, blockId: "p1" });

      expect(Array.map(calls, ({ to }) => to)).toEqual(["replica-9:elsewhere"]);
    }),
  );

  it.effect("retries once when ownership moves between the lookup and the read", () =>
    Effect.gen(function* () {
      const { passages, calls } = passagesWith({
        holder: Option.some(OWNER),
        outcomes: [Effect.fail(new StoryNotOwnerError({ storyId: STORY })), Effect.succeed(READ)],
      });
      const resolved = yield* passages;

      expect(yield* resolved.blockGate({ storyId: STORY, blockId: "p2" })).toEqual(
        Option.some(TEAM_A),
      );
      expect(calls).toHaveLength(2);
    }).pipe(TestServices.provideLive),
  );

  it.effect("fails as unavailable when nobody serves or the owner doesn't answer", () =>
    Effect.gen(function* () {
      const unserved = yield* passagesWith({ holder: Option.none(), outcomes: [] }).passages;
      const silent = yield* passagesWith({
        holder: Option.some(OWNER),
        outcomes: [
          Effect.fail(new StoryOwnerUnavailableError({ storyId: STORY, reason: "timeout" })),
        ],
      }).passages;

      const noOwner = yield* Effect.flip(unserved.blockGate({ storyId: STORY, blockId: "p1" }));
      const noAnswer = yield* Effect.flip(silent.passage({ storyId: STORY, anchor: FRIDAY }));

      expect(noOwner).toMatchObject({ _tag: "StoryPassagesUnavailableError", storyId: STORY });
      expect(noAnswer).toMatchObject({ _tag: "StoryPassagesUnavailableError", storyId: STORY });
    }),
  );
});
