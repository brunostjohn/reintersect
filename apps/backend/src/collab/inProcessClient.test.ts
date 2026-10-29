import type { StoryReadResult, StoryWriteRequest, StoryWriteResult } from "@reintersect/story-doc";
import type { ReadStoryCommand, SubmitWriteCommand } from "#collab/ownership/ownerRpc";
import { describe, expect, it } from "@effect/vitest";
import { StoryCollabClient } from "@reintersect/background-jobs/ai/tools";
import { Effect, Layer } from "effect";
import { StoryCollabClientInProcessLive } from "#collab/inProcessClient";
import { StoryOwnerRouter } from "#collab/ownership/router";
import {
  StoryLeakRefusedError,
  StoryNotFoundError,
  StoryOwnerUnavailableError,
  StoryViewStaleError,
} from "#collab/types";

const STORY = "story-in-process";

const WRITE_REQUEST: StoryWriteRequest = {
  origin: {
    kind: "agent",
    writeId: "w-in-process",
    passGate: null,
    revisionId: null,
    steerId: null,
    requestedByMemberId: null,
  },
  ops: [{ _tag: "setTitle", emoji: null, title: "Launch" }],
  durability: "applied",
};

const WRITE_RESULT: StoryWriteResult = {
  coreSeq: 4,
  results: [{ _tag: "applied", opIndex: 0, blockIds: [], before: [], after: [], inverse: [] }],
};

const READ_RESULT: StoryReadResult = { doc: { type: "doc", content: [] }, blocks: [], coreSeq: 4 };

type RouterFailure =
  | StoryNotFoundError
  | StoryOwnerUnavailableError
  | StoryViewStaleError
  | StoryLeakRefusedError;

interface RouterCalls {
  readonly reads: Array<{ readonly storyId: string; readonly command: ReadStoryCommand }>;
  readonly writes: Array<{ readonly storyId: string; readonly command: SubmitWriteCommand }>;
}

const clientWith = (failure: RouterFailure | null) => {
  const calls: RouterCalls = { reads: [], writes: [] };
  const outcome = <A>(value: A) =>
    failure === null ? Effect.succeed(value) : Effect.fail(failure);
  const router = StoryOwnerRouter.make({
    ensureView: () => Effect.dieMessage("The in-process client never ensures views"),
    loadView: () => Effect.dieMessage("The in-process client never loads views"),
    submitWrite: (storyId, command) =>
      Effect.sync(() => calls.writes.push({ storyId, command })).pipe(
        Effect.zipRight(outcome(WRITE_RESULT)),
      ),
    readStory: (storyId, command) =>
      Effect.sync(() => calls.reads.push({ storyId, command })).pipe(
        Effect.zipRight(outcome(READ_RESULT)),
      ),
    retireStory: () => Effect.dieMessage("The in-process client never retires stories"),
  });
  const client = StoryCollabClient.pipe(
    Effect.provide(
      StoryCollabClientInProcessLive.pipe(Layer.provide(Layer.succeed(StoryOwnerRouter, router))),
    ),
  );

  return { client, calls };
};

describe("in-process story collab client", () => {
  it.effect("reads and writes through the owner router, never over HTTP", () =>
    Effect.gen(function* () {
      const { client, calls } = clientWith(null);
      const collab = yield* client;

      const read = yield* collab.read({ storyId: STORY, request: { gates: null } });
      const written = yield* collab.write({ storyId: STORY, request: WRITE_REQUEST });

      expect(read).toEqual(READ_RESULT);
      expect(written).toEqual(WRITE_RESULT);
      expect(calls.reads).toEqual([
        { storyId: STORY, command: { _tag: "ReadStory", request: { gates: null } } },
      ]);
      expect(calls.writes).toEqual([
        { storyId: STORY, command: { _tag: "SubmitWrite", request: WRITE_REQUEST } },
      ]);
    }),
  );

  it.effect("maps owner failures to the errors the HTTP client reports", () =>
    Effect.gen(function* () {
      const cases = [
        {
          failure: new StoryNotFoundError({ storyId: STORY }),
          expected: { _tag: "StoryCollabNotFoundError", storyId: STORY },
        },
        {
          failure: new StoryOwnerUnavailableError({ storyId: STORY, reason: "timeout" }),
          expected: {
            _tag: "StoryCollabUnavailableError",
            storyId: STORY,
            reason: "ownerUnavailable",
          },
        },
        {
          failure: new StoryViewStaleError({ storyId: STORY, room: "room" }),
          expected: { _tag: "StoryCollabRejectedError", storyId: STORY, status: 409 },
        },
        {
          failure: new StoryLeakRefusedError({ storyId: STORY, sigHash: "sig" }),
          expected: { _tag: "StoryCollabRejectedError", storyId: STORY, status: 409 },
        },
      ];

      for (const { failure, expected } of cases) {
        const collab = yield* clientWith(failure).client;

        const readError = yield* Effect.flip(
          collab.read({ storyId: STORY, request: { gates: null } }),
        );
        const writeError = yield* Effect.flip(
          collab.write({ storyId: STORY, request: WRITE_REQUEST }),
        );

        expect(readError).toMatchObject(expected);
        expect(writeError).toMatchObject(expected);
      }
    }),
  );
});
