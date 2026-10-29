import type { StoryHumanEditSession } from "@reintersect/story-doc";
import { describe, expect, it } from "@effect/vitest";
import { AddJobError, GetQueueError } from "@reintersect/background-jobs/errors";
import { StoryScheduling } from "@reintersect/background-jobs/services/storyScheduling";
import { Array, Effect, Exit, Layer, Option, Ref, Scope, TestServices } from "effect";
import { drainStoryOwnersFirst, StoryEditSinkLive } from "#collab/layer";
import { StoryEditSink } from "#collab/owner/editSink";
import { StoryOwnerRegistry } from "#collab/ownership/registry";

const SESSION: StoryHumanEditSession = {
  storyId: "story-edits",
  blockId: "p1",
  memberIds: ["member-a"],
  attribution: "exact",
  sigHash: "sig",
  gate: null,
  region: "body",
  startedAt: 1,
  endedAt: 2,
  before: null,
  after: { type: "paragraph", attrs: { blockId: "p1" }, content: [] },
  createdFromScratch: true,
};

type EnqueueFailure = AddJobError | GetQueueError;

const sinkFailing = (failures: ReadonlyArray<EnqueueFailure>) =>
  Effect.gen(function* () {
    const attempts = yield* Ref.make(0);

    const scheduling = {
      requestEditRecord: (session: StoryHumanEditSession) =>
        Ref.getAndUpdate(attempts, (count) => count + 1).pipe(
          Effect.flatMap((attempt) =>
            Option.match(Array.get(failures, attempt), {
              onNone: () => Effect.succeed(session.blockId),
              onSome: Effect.fail,
            }),
          ),
          Effect.asVoid,
        ),
    } as unknown as StoryScheduling;
    const sink = yield* StoryEditSink.pipe(
      Effect.provide(
        StoryEditSinkLive.pipe(Layer.provide(Layer.succeed(StoryScheduling, scheduling))),
      ),
    );

    return { sink, attempts };
  });

const addJobFailed = new AddJobError({ jobId: "record-story-edit", originalError: Option.none() });

const queueFailed = new GetQueueError({ jobId: "record-story-edit", originalError: Option.none() });

describe("story edit sink", () => {
  it.effect("retries a lost enqueue before giving up on the steer", () =>
    Effect.gen(function* () {
      const { sink, attempts } = yield* sinkFailing([addJobFailed, queueFailed]);

      yield* sink.record(SESSION);

      expect(yield* Ref.get(attempts)).toBe(3);
    }).pipe(TestServices.provideLive),
  );

  it.effect("reports the story and block after three failed attempts", () =>
    Effect.gen(function* () {
      const { sink, attempts } = yield* sinkFailing([addJobFailed, addJobFailed, queueFailed]);

      const failure = yield* Effect.flip(sink.record(SESSION));

      expect(failure).toMatchObject({
        _tag: "StoryEditRecordError",
        storyId: "story-edits",
        blockId: "p1",
      });
      expect(yield* Ref.get(attempts)).toBe(3);
    }).pipe(TestServices.provideLive),
  );
});

describe("story owner drain on shutdown", () => {
  it.effect("drains story owners before the serving layers it wraps shut down", () =>
    Effect.gen(function* () {
      const events = yield* Ref.make(Array.empty<string>());

      const record = (event: string) => Ref.update(events, Array.append(event));
      const registry = Layer.scoped(
        StoryOwnerRegistry,
        Effect.as(
          Effect.addFinalizer(() => record("registry released")),
          {
            drain: record("drained"),
          } as never,
        ),
      );
      const serving = Layer.scopedDiscard(
        Effect.addFinalizer(() => record("stopped serving")),
      ).pipe(Layer.provideMerge(registry));
      const scope = yield* Scope.make();

      yield* Layer.buildWithScope(drainStoryOwnersFirst(serving), scope);
      yield* Scope.close(scope, Exit.void);

      expect(yield* Ref.get(events)).toEqual(["drained", "stopped serving", "registry released"]);
    }),
  );
});
