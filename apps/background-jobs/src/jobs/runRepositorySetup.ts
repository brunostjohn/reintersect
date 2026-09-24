import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { markAgentTaskTerminal, SANDBOX_STOPPED_SUMMARY } from "#exports/services/agentTasks";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import {
  CodingRepositorySetupPayload,
  CodingRuntimeScheduling,
} from "#services/codingRuntimeScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";
import { captureAgentTaskCompleted } from "#services/codingWorkspaceCacheAnalytics";

const REPOSITORY_UNAVAILABLE_SUMMARY =
  "The repository was no longer reachable when setup started, so setup didn't run.";
const SETUP_JOB_LOST_SUMMARY =
  "The setup job stopped unexpectedly. Call OpenRepository again to rerun setup.";

export const RunRepositorySetup = createJob({
  id: "run-repository-setup",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: CodingRepositorySetupPayload,
  run: Effect.fn("jobs.runRepositorySetup")(function* (payload) {
    const db = yield* PrismaService;
    const workspace = yield* CodingWorkspace;
    const scheduling = yield* CodingRuntimeScheduling;

    const task = yield* db.memberAgentConversationTask
      .findUnique({
        where: { id: payload.taskId },
        select: {
          state: true,
          startedAt: true,
          conversation: { select: { deletedAt: true } },
        },
      })
      .pipe(Effect.map(Option.fromNullable));
    if (Option.isNone(task)) return;
    if (task.value.state !== "Running" || task.value.conversation.deletedAt !== null) return;

    const subject = { memberId: payload.memberId, orgId: payload.orgId, userId: payload.userId };
    const outcome = yield* workspace
      .runRepositorySetup({
        bypassCache: payload.bypassCache,
        repositoryId: payload.repositoryId,
        taskId: payload.taskId,
      })
      .pipe(
        Effect.as("completed" as const),
        Effect.catchTags({
          CodingActionableError: () => Effect.succeed("failed" as const),
          CodingEnvironmentUnavailableError: () =>
            markAgentTaskTerminal({
              taskId: payload.taskId,
              state: "Failed",
              summary: SANDBOX_STOPPED_SUMMARY,
            }).pipe(Effect.as("failed" as const)),
          CodingRepositoryNotFoundError: () =>
            markAgentTaskTerminal({
              taskId: payload.taskId,
              state: "Failed",
              summary: REPOSITORY_UNAVAILABLE_SUMMARY,
            }).pipe(Effect.as("failed" as const)),
        }),
        Effect.provideService(CurrentUser, subject),
        Effect.provideService(CodingConversationContext, {
          conversationId: payload.conversationId,
        }),
      );
    const finishedAt = yield* Clock.currentTimeMillis;

    yield* captureAgentTaskCompleted({
      conversationId: payload.conversationId,
      taskId: payload.taskId,
      outcome,
      durationMilliseconds: finishedAt - task.value.startedAt.getTime(),
      repositoryId: payload.repositoryId,
      async: true,
    }).pipe(Effect.provideService(CurrentUser, subject));
    yield* scheduling.scheduleContinuations(payload.conversationId);
  }, Effect.scoped),
  onFinalFailure: Effect.fn("jobs.runRepositorySetup.onFinalFailure")(function* (payload) {
    const scheduling = yield* CodingRuntimeScheduling;

    yield* markAgentTaskTerminal({
      taskId: payload.taskId,
      state: "Lost",
      summary: SETUP_JOB_LOST_SUMMARY,
    });
    yield* captureAgentTaskCompleted({
      conversationId: payload.conversationId,
      taskId: payload.taskId,
      outcome: "lost",
      repositoryId: payload.repositoryId,
      async: true,
    }).pipe(
      Effect.provideService(CurrentUser, {
        memberId: payload.memberId,
        orgId: payload.orgId,
        userId: payload.userId,
      }),
    );
    yield* scheduling.scheduleContinuations(payload.conversationId);
  }),
});
