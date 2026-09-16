import type { CommandResult } from "#ai/tools/coding/schemas";
import type { CommandOptions } from "./codingWorkspaceTypes";
import { Buffer } from "node:buffer";
import { posix } from "node:path";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  CodingActionableError,
  CodingCommandNotFoundError,
  CodingEnvironmentUnavailableError,
} from "#ai/tools/coding/errors";
import {
  disableCodingCommandContinuation,
  markCodingCommandTerminal,
} from "#exports/services/codingRuntime";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { COMMAND_RUNNER_PATH } from "#services/codingCommandRunner";
import {
  CodingEnvironmentVariables,
  withSystemEnvironment,
} from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { previewCommandEnvironment } from "./codingPreviewRegistry";
import { suggestSimilarPaths } from "./codingWorkspaceFiles";
import { shellQuote, visibleRuntimeText, withRepositoryToolchain } from "./codingWorkspaceHelpers";
import { markRepositoryTouched, resolveWorkspacePath } from "./codingWorkspaceRepositoryResolution";
import { sandbox } from "./codingWorkspaceSandbox";

const COMMAND_WATCH_UNAVAILABLE_MESSAGE = "The command couldn't be watched, so it was stopped.";
const COMMAND_WATCH_UNAVAILABLE_RECOVERY = "Run the command again.";

export const commandStatus = (state: string): CommandResult["status"] => {
  if (state === "Completed") return "completed";
  if (state === "Failed") return "failed";
  if (state === "Lost") return "lost";
  if (state === "Cancelled") return "cancelled";
  if (state === "TimedOut") return "timedOut";
  if (state === "OutputLimitExceeded") return "outputLimitExceeded";

  return "running";
};

export const command = Effect.fn("codingWorkspace.command")(function* (commandId: string) {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;

  const found = yield* db.memberAgentConversationCodingCommand.findFirst({
    where: {
      id: commandId,
      OR: [
        { personalEnvironmentIncluded: false },
        {
          sandbox: {
            conversation: {
              hasMultipleParticipants: false,
              sharedWithMembers: { none: {} },
              sharedWithCircles: { none: {} },
            },
          },
        },
      ],
      sandbox: { conversationId },
    },
    include: { sandbox: true },
  });

  return yield* Option.match(Option.fromNullable(found), {
    onNone: () =>
      Effect.fail(
        new CodingCommandNotFoundError({
          commandId,
          message: "The command was not found.",
          suggestedRecovery: "Check the command ID, or start the command again.",
        }),
      ),
    onSome: Effect.succeed,
  });
});

export const startCommand = Effect.fn("codingWorkspace.startCommand")(function* (
  options: CommandOptions,
) {
  const db = yield* PrismaService;
  const environmentVariables = yield* CodingEnvironmentVariables;
  const currentUser = yield* CurrentUser;
  const runtime = yield* CodingSandboxRuntime;
  const { conversationId } = yield* CodingConversationContext;

  const previewEnvironment = yield* previewCommandEnvironment;
  const lease = yield* sandbox();
  const { row, wrapper } = lease;

  const {
    absolute: commandCwd,
    root,
    repository,
    repositories,
  } = yield* resolveWorkspacePath({ sandboxId: row.id, requested: options.cwd ?? "." });
  const directory = yield* wrapper.executeCommand({
    command: `[ -d ${shellQuote(commandCwd)} ]`,
  });

  if (directory.exitCode !== 0) {
    const suggestions = yield* suggestSimilarPaths({
      sandbox: wrapper,
      localPath: root,
      relative: posix.relative(root, commandCwd),
    });

    return yield* new CodingActionableError({
      code: "PATH_NOT_FOUND",
      path: visibleRuntimeText(commandCwd),
      message: "The working directory was not found.",
      similarPaths: suggestions?.map((suggestion) =>
        visibleRuntimeText(posix.resolve(root, suggestion)),
      ),
      suggestedRecovery: "List the parent directory and pass an existing cwd.",
    });
  }

  const commandRowId = createId();
  const includePersonal = yield* environmentVariables.personalAvailable(conversationId);
  const configured = yield* environmentVariables.effective(options.env, includePersonal);
  const githubCredential = yield* lease.githubCredential(
    repositories.map(({ githubRepositoryId }) => githubRepositoryId),
  );
  const environment = Option.match(githubCredential, {
    onNone: () => configured,
    onSome: ({ accessToken }) =>
      withSystemEnvironment(configured, { GH_TOKEN: accessToken, GITHUB_TOKEN: accessToken }),
  });
  const personalEnvironmentIncluded = includePersonal && environment.personalIncluded;
  const displayCwd = visibleRuntimeText(commandCwd);
  const encodedCommand = Buffer.from(
    Option.match(repository, {
      onNone: () => options.command,
      onSome: (repo) => withRepositoryToolchain(repo.githubRepositoryId, options.command),
    }),
  ).toString("base64");
  const execution = yield* wrapper.startCommand({
    command: "node",
    args: [COMMAND_RUNNER_PATH, commandRowId, commandCwd, encodedCommand],
    environment: {
      ...previewEnvironment,
      ...environment.values,
      REINTERSECT_SENSITIVE_VALUES: Buffer.from(
        JSON.stringify(environment.sensitiveValues),
      ).toString("base64"),
    },
    ownership: "foreground",
  });
  const now = new Date(yield* Clock.currentTimeMillis);

  const created = yield* Effect.uninterruptibleMask((restore) =>
    Effect.gen(function* () {
      const encryptedEnvironment = yield* environmentVariables.encryptCommandEnvironment(
        commandRowId,
        environment.sensitiveEnvironment,
      );
      const persisted = yield* db.$transaction(
        Effect.gen(function* () {
          const commandRow = yield* db.memberAgentConversationCodingCommand.create({
            data: {
              id: commandRowId,
              sandboxId: row.id,
              initiatedByMemberId: currentUser.memberId,
              personalEnvironmentIncluded,
              repositoryId: Option.getOrUndefined(Option.map(repository, (repo) => repo.id)),
              vercelSessionId: (yield* wrapper.runtimeSession).id,
              vercelCommandId: execution.id,
              command: visibleRuntimeText(
                options.displayCommand ?? options.command,
                environment.sensitiveValues,
              ),
              cwd: displayCwd,
              mode: options.background ? "Background" : "Foreground",
              state: "Running",
              startedAt: now,
              continuationState: options.background ? "AwaitingCompletion" : "Disabled",
              nextWatchAt: now,
            },
          });
          yield* db.memberAgentConversationCodingCommandEnvironment.create({
            data: { commandId: commandRow.id, encryptedEnvironment },
          });

          return commandRow;
        }),
      );
      yield* Option.match(repository, {
        onNone: () => Effect.void,
        onSome: (repo) => markRepositoryTouched(repo.githubRepositoryId),
      });
      const personalEnvironmentStillAvailable =
        !personalEnvironmentIncluded ||
        (yield* environmentVariables.personalAvailable(conversationId));

      if (!personalEnvironmentStillAvailable) {
        yield* disableCodingCommandContinuation(persisted.id);
        yield* runtime.stopCommand({
          sandboxName: wrapper.id,
          commandId: execution.id,
        });
        yield* markCodingCommandTerminal({ commandId: persisted.id, state: "Cancelled" });

        return { command: persisted, status: "cancelled" as const };
      }

      const handoff = Effect.gen(function* () {
        const scheduling = yield* Effect.serviceOption(CodingRuntimeScheduling);

        const scheduler = yield* Option.match(scheduling, {
          onNone: () =>
            Effect.fail(
              new CodingEnvironmentUnavailableError({
                message: COMMAND_WATCH_UNAVAILABLE_MESSAGE,
                suggestedRecovery: COMMAND_WATCH_UNAVAILABLE_RECOVERY,
              }),
            ),
          onSome: Effect.succeed,
        });

        yield* scheduler.scheduleCommandWatch(persisted.id, 0);
        yield* execution.transferToBackground;
      }).pipe(
        Effect.onError(() =>
          Effect.all(
            [
              runtime
                .stopCommand({ sandboxName: wrapper.id, commandId: execution.id })
                .pipe(Effect.ignore),
              markCodingCommandTerminal({ commandId: persisted.id, state: "Failed" }).pipe(
                Effect.ignore,
              ),
            ],
            { discard: true },
          ),
        ),
      );

      yield* restore(handoff);

      return { command: persisted, status: "running" as const };
    }),
  );

  return {
    commandId: created.command.id,
    command: created.command.command,
    cwd: created.command.cwd,
    status: created.status,
    startedAt: now.toISOString(),
    totalBytes: 0,
    totalLines: 0,
    omittedBytes: 0,
    omittedLines: 0,
    modelOutputTruncated: false,
  } satisfies CommandResult;
});
