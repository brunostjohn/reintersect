import type { CodingCommandOutcome } from "@reintersect/effect/services";
import type { MarkCodingCommandTerminalOptions } from "#exports/services/codingRuntime";
import { type AgentCodingCommandState, PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { disableAgentTaskContinuationForCommand } from "#exports/services/agentTaskContinuations";
import {
  advanceCodingCommandOutput,
  markCodingCommandTerminal,
} from "#exports/services/codingRuntime";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { CodingWorkspace } from "#services/codingWorkspace";

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];
const COMMAND_WATCH_DELAY = Duration.seconds(1);

const COMMAND_OUTCOMES = {
  Completed: "completed",
  Failed: "failed",
  Cancelled: "cancelled",
  TimedOut: "timed_out",
  OutputLimitExceeded: "output_limit_exceeded",
  Lost: "lost",
} as const satisfies Record<MarkCodingCommandTerminalOptions["state"], CodingCommandOutcome>;

interface CommandActor {
  readonly id: string;
  readonly organizationId: string;
  readonly userId: string;
}

interface CaptureCommandCompletedOptions {
  readonly actor: CommandActor | null;
  readonly commandId: string;
  readonly conversationId: string;
  readonly repositoryId: string | undefined;
  readonly taskId: string | undefined;
  readonly mode: string;
  readonly state: MarkCodingCommandTerminalOptions["state"];
  readonly exitCode: number | undefined;
  readonly startedAt: Date | null;
  readonly finishedAt: Date | null;
  readonly outputBytes: number;
}

const captureCommandCompleted = Effect.fn("jobs.watchCodingCommand.captureCommandCompleted")(
  function* ({ actor, ...options }: CaptureCommandCompletedOptions) {
    if (actor === null) return;

    const analytics = yield* AnalyticsService;
    const now = yield* Clock.currentTimeMillis;

    const finishedAt = Option.fromNullable(options.finishedAt).pipe(
      Option.getOrElse(() => new Date(now)),
    );
    const durationMilliseconds = Option.fromNullable(options.startedAt).pipe(
      Option.map((startedAt) => finishedAt.getTime() - startedAt.getTime()),
      Option.getOrUndefined,
    );
    const session = analytics.forSubject({
      memberId: actor.id,
      orgId: actor.organizationId,
      userId: actor.userId,
    });

    yield* session.capture("agent_coding_command_completed", {
      conversation_id: options.conversationId,
      command_id: options.commandId,
      task_id: options.taskId,
      repository_id: options.repositoryId,
      mode: options.mode,
      outcome: COMMAND_OUTCOMES[options.state],
      exit_code: options.exitCode,
      duration_ms: durationMilliseconds,
      output_bytes: options.outputBytes,
      $insert_id: `coding-command-${options.commandId}`,
    });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Failed to record analytics for a completed coding command", { cause }),
  ),
);

export const WatchCodingCommand = createJob({
  id: "watch-coding-command",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ commandId: Schema.String }),
  run: Effect.fn("jobs.watchCodingCommand")(function* ({ commandId }) {
    const db = yield* PrismaService;
    const runtime = yield* CodingSandboxRuntime;
    const environmentVariables = yield* CodingEnvironmentVariables;
    const scheduling = yield* CodingRuntimeScheduling;
    const workspace = yield* CodingWorkspace;

    const command = yield* db.memberAgentConversationCodingCommand
      .findFirst({
        where: { id: commandId },
        include: {
          initiatedByMember: {
            select: { id: true, organizationId: true, userId: true },
          },
          repository: { select: { githubRepositoryId: true } },
          task: { select: { id: true } },
          sandbox: {
            select: {
              conversationId: true,
              conversation: { select: { deletedAt: true } },
            },
          },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(command)) return;
    if (command.value.sandbox.conversation.deletedAt !== null) {
      yield* disableAgentTaskContinuationForCommand(commandId);

      return;
    }
    if (!ACTIVE_COMMAND_STATES.includes(command.value.state)) return;

    const sandbox = yield* db.memberAgentConversationCodingSandbox
      .findUnique({ where: { id: command.value.sandboxId } })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(sandbox) || sandbox.value.state === "Stopped") return;

    const actor = command.value.initiatedByMember;
    const repositoryId = command.value.repository?.githubRepositoryId;
    const taskId = command.value.task?.id;
    const { conversationId } = command.value.sandbox;
    const sandboxName = sandbox.value.vercelSandboxName;
    const sensitiveValues = yield* environmentVariables.commandSensitiveValues(commandId);
    const observation = yield* runtime.inspectCommand({
      sandboxName,
      sessionId: command.value.vercelSessionId,
      commandId: command.value.vercelCommandId,
      runtimeCommandId: command.value.id,
      cursor: command.value.outputCursor,
    });

    const outputAdvance = yield* advanceCodingCommandOutput({
      commandId,
      cursor: observation.cursor,
      chunks: observation.chunks,
      sensitiveValues,
    });

    if (outputAdvance.limitExceeded) {
      yield* runtime.stopCommand({
        sandboxName,
        commandId: command.value.vercelCommandId,
      });
      const transitioned = yield* markCodingCommandTerminal({
        commandId,
        state: "OutputLimitExceeded",
      });
      yield* captureCommandCompleted({
        actor,
        commandId,
        conversationId,
        repositoryId,
        taskId,
        mode: command.value.mode,
        state: "OutputLimitExceeded",
        exitCode: command.value.exitCode ?? undefined,
        startedAt: command.value.startedAt,
        finishedAt: command.value.finishedAt,
        outputBytes: command.value.outputBytes,
      }).pipe(Effect.when(() => transitioned));
      yield* scheduling.scheduleContinuations(conversationId).pipe(Effect.when(() => transitioned));

      return;
    }

    if (observation.state !== "Running") {
      const transitioned = yield* markCodingCommandTerminal({
        commandId,
        state: observation.state,
        exitCode: observation.exitCode,
      });
      yield* captureCommandCompleted({
        actor,
        commandId,
        conversationId,
        repositoryId,
        taskId,
        mode: command.value.mode,
        state: observation.state,
        exitCode: observation.exitCode,
        startedAt: command.value.startedAt,
        finishedAt: command.value.finishedAt,
        outputBytes: command.value.outputBytes,
      }).pipe(Effect.when(() => transitioned));
      if (
        transitioned &&
        command.value.mode !== "Foreground" &&
        actor !== null &&
        repositoryId !== undefined
      ) {
        yield* workspace.saveRepositoryCaches(repositoryId).pipe(
          Effect.provideService(CurrentUser, {
            memberId: actor.id,
            orgId: actor.organizationId,
            userId: actor.userId,
          }),
          Effect.provideService(CodingConversationContext, { conversationId }),
          Effect.timeout("5 minutes"),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Failed to publish a detached command cache", {
              cause,
              commandId,
            }),
          ),
        );
      }
      yield* scheduling.scheduleContinuations(conversationId).pipe(Effect.when(() => transitioned));

      return;
    }

    const attempt = command.value.watchAttempts + 1;
    const delay = COMMAND_WATCH_DELAY;
    const now = yield* Clock.currentTimeMillis;
    const advanced = yield* db.memberAgentConversationCodingCommand.updateMany({
      where: {
        id: commandId,
        state: { in: ACTIVE_COMMAND_STATES },
        watchAttempts: command.value.watchAttempts,
      },
      data: {
        state: "Running",
        watchAttempts: attempt,
        nextWatchAt: new Date(now + Duration.toMillis(delay)),
      },
    });

    yield* scheduling
      .scheduleCommandWatch(commandId, attempt, delay)
      .pipe(Effect.when(() => advanced.count === 1));
  }),
  onFinalFailure: Effect.fn("jobs.loseUnobservableCodingCommand")(function* ({ commandId }) {
    yield* disableAgentTaskContinuationForCommand(commandId);
    yield* markCodingCommandTerminal({ commandId, state: "Lost" });
  }),
});
