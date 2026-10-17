import type { MemberAgentConversationCodingRepository } from "@reintersect/database";
import type { CommandResult } from "#ai/tools/coding/schemas";
import type { CommandOptions } from "./codingWorkspaceTypes";
import { Buffer } from "node:buffer";
import { posix } from "node:path";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { redactSecrets } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option, String } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  CodingActionableError,
  CodingCommandNotFoundError,
  CodingEnvironmentUnavailableError,
} from "#ai/tools/coding/errors";
import { disableAgentTaskContinuationForCommand } from "#exports/services/agentTaskContinuations";
import { createAgentTask } from "#exports/services/agentTasks";
import { markCodingCommandTerminal } from "#exports/services/codingRuntime";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { HOSTED_REPOSITORY_CONFIG_KEY } from "#hostedRepositories/constants";
import { COMMAND_RUNNER_PATH } from "#services/codingCommandRunner";
import {
  CodingEnvironmentVariables,
  withSystemEnvironment,
} from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { previewCommandEnvironment } from "./codingPreviewRegistry";
import { shellQuote, withRepositoryToolchain } from "./codingWorkspaceHelpers";
import { suggestSimilarPaths } from "./codingWorkspacePaths";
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

const repositorySetupWarnings = Effect.fn("codingWorkspace.repositorySetupWarnings")(function* (
  repository: Option.Option<MemberAgentConversationCodingRepository>,
) {
  const db = yield* PrismaService;

  if (Option.isNone(repository)) return [];

  const repo = repository.value;
  const fullName = `${repo.owner}/${repo.name}`;
  const latest = yield* db.memberAgentConversationTask.findFirst({
    where: { repositoryId: repo.id, kind: "RepositorySetup" },
    orderBy: { startedAt: "desc" },
    select: { id: true, state: true },
  });

  if (latest === null) return [];

  return Match.value(latest.state).pipe(
    Match.when("Running", () => [
      `Repository setup task ${latest.id} for ${fullName} is still running; toolchain and dependencies may be missing. Call AwaitTasks({ taskIds: ["${latest.id}"] }) before install, build, test, typecheck, codegen, or dev-server commands.`,
    ]),
    Match.whenOr("Failed", "Lost", () => [
      `Repository setup task ${latest.id} for ${fullName} failed; read its summary with CheckTasks and call OpenRepository again after fixing the cause.`,
    ]),
    Match.orElse(() => []),
  );
});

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
    include: { sandbox: true, task: { select: { id: true } } },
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
  const { conversationId, appBuilder } = yield* CodingConversationContext;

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
    command: `[ -d ${shellQuote(commandCwd)} ] || exit 1; git -C ${shellQuote(commandCwd)} config --get ${HOSTED_REPOSITORY_CONFIG_KEY} 2>/dev/null; exit 0`,
  });

  if (directory.exitCode !== 0) {
    const suggestions = yield* suggestSimilarPaths({
      sandbox: wrapper,
      localPath: root,
      relative: posix.relative(root, commandCwd),
    });

    return yield* new CodingActionableError({
      code: "PATH_NOT_FOUND",
      path: redactSecrets(commandCwd),
      message: "The working directory was not found.",
      similarPaths: suggestions?.map((suggestion) =>
        redactSecrets(posix.resolve(root, suggestion)),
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
  const shellGit = yield* lease.shellGit;
  const environment = Option.match(githubCredential, {
    onNone: () => configured,
    onSome: ({ accessToken }) =>
      withSystemEnvironment(configured, { GH_TOKEN: accessToken, GITHUB_TOKEN: accessToken }),
  });
  const personalEnvironmentIncluded = includePersonal && environment.personalIncluded;
  const displayCwd = redactSecrets(commandCwd);
  const hostedCheckout = Option.liftPredicate(String.trim(directory.stdout), String.isNonEmpty);
  const toolchain = Option.orElse(
    Option.map(repository, (repo) => repo.githubRepositoryId),
    () => hostedCheckout,
  );
  const encodedCommand = Buffer.from(
    Option.match(toolchain, {
      onNone: () => options.command,
      onSome: (repositoryId) => withRepositoryToolchain(repositoryId, options.command),
    }),
  ).toString("base64");
  const execution = yield* wrapper.startCommand({
    command: "node",
    args: [
      COMMAND_RUNNER_PATH,
      commandRowId,
      commandCwd,
      encodedCommand,
      options.interactive ? "pty" : "pipe",
    ],
    environment: {
      ...previewEnvironment,
      ...shellGit,
      ...environment.values,
      ...appBuilder?.environment,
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
      const { commandRow: persisted, taskId } = yield* db.$transaction(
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
              command: redactSecrets(
                options.displayCommand ?? options.command,
                environment.sensitiveValues,
              ),
              cwd: displayCwd,
              mode: options.background ? "Background" : "Foreground",
              interactive: options.interactive === true,
              state: "Running",
              startedAt: now,
              nextWatchAt: now,
            },
          });
          const task = yield* createAgentTask({
            conversationId,
            kind: "Command",
            description: commandRow.command,
            initiatedByMemberId: currentUser.memberId,
            commandId: commandRow.id,
            repositoryId: Option.getOrUndefined(Option.map(repository, (repo) => repo.id)),
            continuation: options.background ? "AwaitingCompletion" : "Disabled",
            startedAt: now,
          });
          yield* db.memberAgentConversationCodingCommandEnvironment.create({
            data: { commandId: commandRow.id, encryptedEnvironment },
          });

          return { commandRow, taskId: task.id };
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
        yield* disableAgentTaskContinuationForCommand(persisted.id);
        yield* runtime.stopCommand({
          sandboxName: wrapper.id,
          commandId: execution.id,
        });
        yield* markCodingCommandTerminal({ commandId: persisted.id, state: "Cancelled" });

        return { command: persisted, taskId, status: "cancelled" as const };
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

      return { command: persisted, taskId, status: "running" as const };
    }),
  );
  const warnings = yield* repositorySetupWarnings(repository);

  return {
    commandId: created.command.id,
    taskId: created.taskId,
    command: created.command.command,
    cwd: created.command.cwd,
    status: created.status,
    startedAt: now.toISOString(),
    totalBytes: 0,
    totalLines: 0,
    omittedBytes: 0,
    omittedLines: 0,
    modelOutputTruncated: false,
    warnings: warnings.length > 0 ? warnings : undefined,
  } satisfies CommandResult;
});
