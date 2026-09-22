import type { AgentTaskContinuationState } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect } from "effect";

export const CANCELLABLE_CONTINUATION_STATES: AgentTaskContinuationState[] = [
  "AwaitingCompletion",
  "Pending",
  "Claimed",
];

export interface ReclaimStaleAgentTaskContinuationsOptions {
  readonly conversationId: string;
  readonly before: Date;
}

export interface ClaimAgentTaskContinuationsOptions {
  readonly conversationId: string;
  readonly claimId: string;
}

export interface SettleAgentTaskContinuationsOptions {
  readonly taskIds: ReadonlyArray<string>;
  readonly claimId: string;
}

export const disableAgentTaskContinuationForCommand = Effect.fn(
  "agentTasks.disableContinuationForCommand",
)(function* (commandId: string) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask.updateMany({
    where: { commandId, continuationState: { in: CANCELLABLE_CONTINUATION_STATES } },
    data: { continuationState: "Disabled" },
  });
});

export const promoteAgentTaskContinuationForCommand = Effect.fn(
  "agentTasks.promoteContinuationForCommand",
)(function* (commandId: string) {
  const db = yield* PrismaService;

  const promoted = yield* db.memberAgentConversationTask.updateMany({
    where: {
      commandId,
      state: "Running",
      continuationState: "Disabled",
      command: { state: { in: ["Queued", "Running"] } },
    },
    data: { continuationState: "AwaitingCompletion" },
  });

  return promoted.count;
});

export const parkAgentTaskContinuations = Effect.fn("agentTasks.parkContinuations")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask.updateMany({
    where: { conversationId, continuationState: "Pending" },
    data: { continuationState: "Disabled" },
  });
});

export const promoteForegroundCommandTasks = Effect.fn("agentTasks.promoteForegroundCommandTasks")(
  function* (conversationId: string) {
    const db = yield* PrismaService;

    const promoted = yield* db.memberAgentConversationTask.updateMany({
      where: {
        conversationId,
        state: "Running",
        continuationState: "Disabled",
        command: { mode: "Foreground", state: { in: ["Queued", "Running"] } },
      },
      data: { continuationState: "AwaitingCompletion" },
    });

    return promoted.count;
  },
);

export const reclaimStaleAgentTaskContinuations = Effect.fn("agentTasks.reclaimStaleContinuations")(
  function* ({ conversationId, before }: ReclaimStaleAgentTaskContinuationsOptions) {
    const db = yield* PrismaService;

    const reclaimed = yield* db.memberAgentConversationTask.updateMany({
      where: {
        conversationId,
        continuationState: "Claimed",
        continuationClaimedAt: { lt: before },
      },
      data: {
        continuationState: "Pending",
        continuationClaimId: null,
        continuationClaimedAt: null,
      },
    });

    return reclaimed.count;
  },
);

export const claimAgentTaskContinuations = Effect.fn("agentTasks.claimContinuations")(function* ({
  conversationId,
  claimId,
}: ClaimAgentTaskContinuationsOptions) {
  const db = yield* PrismaService;

  const claimedAt = new Date(yield* Clock.currentTimeMillis);
  const claimed = yield* db.memberAgentConversationTask.updateMany({
    where: { conversationId, continuationState: "Pending" },
    data: {
      continuationState: "Claimed",
      continuationClaimId: claimId,
      continuationClaimedAt: claimedAt,
    },
  });

  if (claimed.count === 0) return [];

  return yield* db.memberAgentConversationTask.findMany({
    where: { conversationId, continuationState: "Claimed", continuationClaimId: claimId },
    include: {
      repository: { select: { githubRepositoryId: true } },
      initiatedByMember: true,
    },
    orderBy: { finishedAt: "asc" },
  });
});

export const consumeAgentTaskContinuations = Effect.fn("agentTasks.consumeContinuations")(
  function* ({ taskIds, claimId }: SettleAgentTaskContinuationsOptions) {
    const db = yield* PrismaService;

    const consumedAt = new Date(yield* Clock.currentTimeMillis);
    yield* db.memberAgentConversationTask
      .updateMany({
        where: {
          id: { in: [...taskIds] },
          continuationState: "Claimed",
          continuationClaimId: claimId,
        },
        data: { continuationState: "Consumed", continuationConsumedAt: consumedAt },
      })
      .pipe(Effect.asVoid);
  },
);

export const releaseAgentTaskContinuations = Effect.fn("agentTasks.releaseContinuations")(
  function* ({ taskIds, claimId }: SettleAgentTaskContinuationsOptions) {
    const db = yield* PrismaService;

    yield* db.memberAgentConversationTask
      .updateMany({
        where: {
          id: { in: [...taskIds] },
          continuationState: "Claimed",
          continuationClaimId: claimId,
        },
        data: {
          continuationState: "Pending",
          continuationClaimId: null,
          continuationClaimedAt: null,
        },
      })
      .pipe(Effect.asVoid);
  },
);
