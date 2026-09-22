import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { agentTaskFixture } from "#testFixtures/agentTasks";
import {
  claimAgentTaskContinuations,
  consumeAgentTaskContinuations,
  disableAgentTaskContinuationForCommand,
  parkAgentTaskContinuations,
  promoteAgentTaskContinuationForCommand,
  promoteForegroundCommandTasks,
  reclaimStaleAgentTaskContinuations,
  releaseAgentTaskContinuations,
} from "./agentTaskContinuations";

describe("agent task continuations", () => {
  it.effect("disables an unsettled continuation by command", () => {
    const fixture = agentTaskFixture();

    return Effect.gen(function* () {
      yield* disableAgentTaskContinuationForCommand("command-1");

      expect(fixture.updates).toStrictEqual([
        {
          where: {
            commandId: "command-1",
            continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
          },
          data: { continuationState: "Disabled" },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("promotes the running task of one foreground command", () => {
    const fixture = agentTaskFixture();

    return Effect.gen(function* () {
      const promoted = yield* promoteAgentTaskContinuationForCommand("command-1");

      expect(promoted).toBe(1);
      expect(fixture.updates).toStrictEqual([
        {
          where: {
            commandId: "command-1",
            state: "Running",
            continuationState: "Disabled",
            command: { state: { in: ["Queued", "Running"] } },
          },
          data: { continuationState: "AwaitingCompletion" },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("parks only pending continuations of a conversation", () => {
    const fixture = agentTaskFixture();

    return Effect.gen(function* () {
      yield* parkAgentTaskContinuations("conversation-1");

      expect(fixture.updates).toStrictEqual([
        {
          where: { conversationId: "conversation-1", continuationState: "Pending" },
          data: { continuationState: "Disabled" },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("promotes running foreground command tasks", () => {
    const fixture = agentTaskFixture({ updateCount: 2 });

    return Effect.gen(function* () {
      const promoted = yield* promoteForegroundCommandTasks("conversation-1");

      expect(promoted).toBe(2);
      expect(fixture.updates).toStrictEqual([
        {
          where: {
            conversationId: "conversation-1",
            state: "Running",
            continuationState: "Disabled",
            command: { mode: "Foreground", state: { in: ["Queued", "Running"] } },
          },
          data: { continuationState: "AwaitingCompletion" },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("reclaims only claims older than the cutoff", () => {
    const fixture = agentTaskFixture();

    return Effect.gen(function* () {
      const reclaimed = yield* reclaimStaleAgentTaskContinuations({
        conversationId: "conversation-1",
        before: new Date(1000),
      });

      expect(reclaimed).toBe(1);
      expect(fixture.updates).toStrictEqual([
        {
          where: {
            conversationId: "conversation-1",
            continuationState: "Claimed",
            continuationClaimedAt: { lt: new Date(1000) },
          },
          data: {
            continuationState: "Pending",
            continuationClaimId: null,
            continuationClaimedAt: null,
          },
        },
      ]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("claims every pending task under one claim id", () => {
    const fixture = agentTaskFixture({
      updateCount: 2,
      rows: [{ id: "task-1" }, { id: "task-2" }],
    });

    return Effect.gen(function* () {
      const claimed = yield* claimAgentTaskContinuations({
        conversationId: "conversation-1",
        claimId: "stream-1",
      });

      expect(claimed.map(({ id }) => id)).toStrictEqual(["task-1", "task-2"]);
      expect(fixture.updates[0]).toMatchObject({
        where: { conversationId: "conversation-1", continuationState: "Pending" },
        data: { continuationState: "Claimed", continuationClaimId: "stream-1" },
      });
      expect(fixture.queries[0]).toMatchObject({
        where: {
          conversationId: "conversation-1",
          continuationState: "Claimed",
          continuationClaimId: "stream-1",
        },
        orderBy: { finishedAt: "asc" },
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("returns nothing and reads nothing when no task was pending", () => {
    const fixture = agentTaskFixture({ updateCount: 0 });

    return Effect.gen(function* () {
      const claimed = yield* claimAgentTaskContinuations({
        conversationId: "conversation-1",
        claimId: "stream-1",
      });

      expect(claimed).toStrictEqual([]);
      expect(fixture.queries).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("consumes and releases only the tasks holding the same claim", () => {
    const fixture = agentTaskFixture({ updateCount: 2 });

    return Effect.gen(function* () {
      yield* consumeAgentTaskContinuations({
        taskIds: ["task-1", "task-2"],
        claimId: "stream-1",
      });
      yield* releaseAgentTaskContinuations({
        taskIds: ["task-1", "task-2"],
        claimId: "stream-1",
      });

      expect(fixture.updates[0]).toMatchObject({
        where: {
          id: { in: ["task-1", "task-2"] },
          continuationState: "Claimed",
          continuationClaimId: "stream-1",
        },
        data: { continuationState: "Consumed" },
      });
      expect(fixture.updates[1]).toMatchObject({
        data: {
          continuationState: "Pending",
          continuationClaimId: null,
          continuationClaimedAt: null,
        },
      });
    }).pipe(Effect.provide(fixture.layer));
  });
});
