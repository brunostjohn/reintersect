import type { MemoryScope } from "@reintersect/agent-memory";
import type { ScheduleProfileRefreshOptions } from "#memory/scheduling";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Option } from "effect";
import { AddJobError, GetQueueError } from "#exports/errors/index";
import { refreshProfilesPromptly } from "#memory/followups";
import { MemoryScheduling } from "#memory/scheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const CIRCLE: MemoryScope = { kind: "circle", organizationId: "org-1", teamId: "circle-1" };

const MEMBER: MemoryScope = { kind: "member", organizationId: "org-1", memberId: "member-1" };

const WORKSPACE: MemoryScope = { kind: "workspace", organizationId: "org-1" };

const OTHER_WORKSPACE: MemoryScope = { kind: "workspace", organizationId: "org-2" };

const ENQUEUE_OUTCOMES: Record<string, Effect.Effect<void, AddJobError | GetQueueError>> = {
  "circle:circle-1": Effect.fail(
    new AddJobError({ jobId: "refresh-memory-profile", originalError: Option.none() }),
  ),
  "member:member-1": Effect.fail(
    new GetQueueError({ jobId: "refresh-memory-profile", originalError: Option.none() }),
  ),
  "workspace:org-1": Effect.void,
};

const recordingLayer = (scheduled: Array<ScheduleProfileRefreshOptions>) =>
  Layer.succeed(MemoryScheduling, {
    ...memorySchedulingNoop,
    scheduleProfileRefresh: (options) => Effect.sync(() => void scheduled.push(options)),
  });

describe("refreshProfilesPromptly", () => {
  it.effect("refreshes each distinct scope once, past the throttle, in its own workspace", () => {
    const scheduled: Array<ScheduleProfileRefreshOptions> = [];

    return Effect.gen(function* () {
      yield* refreshProfilesPromptly([CIRCLE, MEMBER, CIRCLE, WORKSPACE, OTHER_WORKSPACE, MEMBER]);

      expect(scheduled).toStrictEqual([
        { bypassThrottle: true, organizationId: "org-1", scopeKey: "circle:circle-1" },
        { bypassThrottle: true, organizationId: "org-1", scopeKey: "member:member-1" },
        { bypassThrottle: true, organizationId: "org-1", scopeKey: "workspace:org-1" },
        { bypassThrottle: true, organizationId: "org-2", scopeKey: "workspace:org-2" },
      ]);
    }).pipe(Effect.provide(recordingLayer(scheduled)));
  });

  it.effect("schedules nothing when no scope was touched", () => {
    const scheduled: Array<ScheduleProfileRefreshOptions> = [];

    return Effect.gen(function* () {
      yield* refreshProfilesPromptly([]);

      expect(scheduled).toStrictEqual([]);
    }).pipe(Effect.provide(recordingLayer(scheduled)));
  });

  it.effect("keeps going past a refresh that could not be enqueued", () => {
    const attempted: Array<string> = [];

    return Effect.gen(function* () {
      const exit = yield* Effect.exit(refreshProfilesPromptly([CIRCLE, MEMBER, WORKSPACE]));

      expect(exit).toStrictEqual(Exit.void);
      expect(attempted).toStrictEqual(["circle:circle-1", "member:member-1", "workspace:org-1"]);
    }).pipe(
      Effect.provide(
        Layer.succeed(MemoryScheduling, {
          ...memorySchedulingNoop,
          scheduleProfileRefresh: ({ scopeKey }) =>
            Effect.sync(() => void attempted.push(scopeKey)).pipe(
              Effect.zipRight(ENQUEUE_OUTCOMES[scopeKey]),
            ),
        }),
      ),
    );
  });
});
