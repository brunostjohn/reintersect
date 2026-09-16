import type { CommandOutputPage, CommandResult } from "#ai/tools/coding/schemas";
import type { CommandOptions } from "./codingWorkspaceTypes";
import { Buffer } from "node:buffer";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import {
  CodingCommandNotFoundError,
  CodingEnvironmentUnavailableError,
} from "#ai/tools/coding/errors";
import {
  disableCodingCommandContinuation,
  markCodingCommandTerminal,
} from "#exports/services/codingRuntime";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import {
  decodeOutputCursor,
  encodeOutputCursor,
  foldRepeatedLines,
  keyLinesOf,
  utf8Page,
  utf8Prefix,
  utf8Suffix,
} from "#services/codingCommandOutput";
import { COMMAND_RUNNER_PATH } from "#services/codingCommandRunner";
import {
  CodingEnvironmentVariables,
  withSystemEnvironment,
} from "#services/codingEnvironmentVariables";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";
import { previewCommandEnvironment } from "./codingPreviewRegistry";
import {
  resolveCommandCwd,
  resolveSandboxCwd,
  visibleRuntimeText,
  withRepositoryToolchain,
} from "./codingWorkspaceHelpers";
import { repository } from "./codingWorkspaceRepositories";
import { sandbox } from "./codingWorkspaceSandbox";

const COMMAND_WATCH_UNAVAILABLE_MESSAGE = "The command couldn't be watched, so it was stopped.";
const COMMAND_WATCH_UNAVAILABLE_RECOVERY = "Run the command again.";
const MODEL_OUTPUT_HEAD_LIMIT = 4 * 1024;
const MODEL_OUTPUT_TAIL_LIMIT = 12 * 1024;
const COMMAND_OUTPUT_PAGE_LIMIT = 32 * 1024;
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

  const opened =
    options.repositoryId === undefined
      ? undefined
      : yield* repository({ repositoryId: options.repositoryId });
  const commandCwd = yield* opened === undefined
    ? Effect.succeed(resolveSandboxCwd(options.cwd))
    : resolveCommandCwd(opened.repo.localPath, options.cwd);
  const commandRowId = createId();
  const includePersonal = yield* environmentVariables.personalAvailable(conversationId);
  const configured = yield* environmentVariables.effective(options.env, includePersonal);
  const openedRepositories = yield* db.memberAgentConversationCodingRepository.findMany({
    where: { sandboxId: row.id },
    select: { githubRepositoryId: true },
  });
  const githubCredential = yield* lease.githubCredential(
    openedRepositories.map(({ githubRepositoryId }) => githubRepositoryId),
  );
  const environment = Option.match(githubCredential, {
    onNone: () => configured,
    onSome: ({ accessToken }) =>
      withSystemEnvironment(configured, { GH_TOKEN: accessToken, GITHUB_TOKEN: accessToken }),
  });
  const personalEnvironmentIncluded = includePersonal && environment.personalIncluded;
  const displayCwd = visibleRuntimeText(commandCwd);
  const encodedCommand = Buffer.from(
    opened === undefined
      ? options.command
      : withRepositoryToolchain(
          options.repositoryId ?? opened.repo.githubRepositoryId,
          options.command,
        ),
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
              repositoryId: opened?.repo.id,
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

export const commandResult = Effect.fn("codingWorkspace.commandResult")(function* (
  commandId: string,
) {
  const db = yield* PrismaService;
  const found = yield* command(commandId);
  const headChunks = yield* db.memberAgentConversationCodingCommandOutputChunk.findMany({
    where: { commandId },
    orderBy: { cursor: "asc" },
    select: { content: true },
    take: 128,
  });
  const tailChunks = yield* db.memberAgentConversationCodingCommandOutputChunk.findMany({
    where: { commandId },
    orderBy: { cursor: "desc" },
    select: { content: true },
    take: 256,
  });
  const headSource = headChunks.map(({ content }) => content).join("");
  const tailSource = [...tailChunks]
    .reverse()
    .map(({ content }) => content)
    .join("");
  const completeFits = found.outputBytes <= MODEL_OUTPUT_HEAD_LIMIT + MODEL_OUTPUT_TAIL_LIMIT;
  const head = utf8Prefix(headSource, completeFits ? found.outputBytes : MODEL_OUTPUT_HEAD_LIMIT);
  const tail = completeFits ? "" : utf8Suffix(tailSource, MODEL_OUTPUT_TAIL_LIMIT);
  const visibleBytes = Buffer.byteLength(head) + Buffer.byteLength(tail);
  const visibleLines = (head.match(/\n/gu)?.length ?? 0) + (tail.match(/\n/gu)?.length ?? 0);
  const keyLines = keyLinesOf(tailSource);

  return {
    commandId,
    command: found.command,
    cwd: found.cwd,
    status: commandStatus(found.state),
    startedAt: (found.startedAt ?? found.createdAt).toISOString(),
    finishedAt: found.finishedAt?.toISOString(),
    exitCode: found.exitCode ?? undefined,
    totalBytes: found.outputBytes,
    totalLines: found.outputLines,
    head: foldRepeatedLines(head) || undefined,
    tail: foldRepeatedLines(tail) || undefined,
    diagnostic: found.firstDiagnostic ?? undefined,
    keyLines: keyLines.length > 0 ? keyLines : undefined,
    omittedBytes: Math.max(0, found.outputBytes - visibleBytes),
    omittedLines: Math.max(0, found.outputLines - visibleLines),
    modelOutputTruncated: found.outputBytes > visibleBytes,
  } satisfies CommandResult;
});

export const readCommandOutput = Effect.fn("codingWorkspace.readCommandOutput")(function* (
  commandId: string,
  options: { readonly cursor?: string; readonly query?: string },
) {
  const db = yield* PrismaService;
  const found = yield* command(commandId);
  const position = decodeOutputCursor(options.cursor);
  const stored = yield* db.memberAgentConversationCodingCommandOutputChunk.findMany({
    where: { commandId, cursor: { gte: position.cursor } },
    orderBy: { cursor: "asc" },
    take: 512,
  });
  const page = stored.reduce(
    (state, chunk) => {
      if (state.done) return state;

      const offset = chunk.cursor === position.cursor ? position.offset : 0;
      const capacity = COMMAND_OUTPUT_PAGE_LIMIT - state.bytes;
      const selected = utf8Page(chunk.content, offset, capacity);
      const content =
        options.query === undefined || selected.content.includes(options.query)
          ? selected.content
          : "";
      const bytes = Buffer.byteLength(content);

      return {
        chunks: content
          ? [
              ...state.chunks,
              {
                cursor: chunk.cursor,
                stream: chunk.stream === "Stdout" ? ("stdout" as const) : ("stderr" as const),
                content,
              },
            ]
          : state.chunks,
        bytes: state.bytes + bytes,
        done: !selected.complete || state.bytes + bytes >= COMMAND_OUTPUT_PAGE_LIMIT,
        next: selected.complete
          ? { cursor: chunk.cursor + 1, offset: 0 }
          : { cursor: chunk.cursor, offset: selected.nextOffset },
      };
    },
    {
      chunks: [] as Array<{ cursor: number; stream: "stdout" | "stderr"; content: string }>,
      bytes: 0,
      done: false,
      next: position,
    },
  );
  const complete = !["Queued", "Running"].includes(found.state);
  const scannedCursor = {
    cursor: (stored.at(-1)?.cursor ?? position.cursor - 1) + 1,
    offset: 0,
  };
  const next = page.done ? page.next : scannedCursor;
  const hasMore = page.done || stored.length === 512 || !complete;

  return {
    commandId,
    chunks: page.chunks,
    nextCursor: hasMore ? encodeOutputCursor(next) : undefined,
    totalBytes: found.outputBytes,
    totalLines: found.outputLines,
    complete,
  } satisfies CommandOutputPage;
});

export const sendCommandInput = Effect.fn("codingWorkspace.sendCommandInput")(function* (
  commandId: string,
  input: string,
) {
  const runtime = yield* CodingSandboxRuntime;
  const found = yield* command(commandId);
  yield* runtime.sendCommandInput({
    sandboxName: found.sandbox.vercelSandboxName,
    runtimeCommandId: found.id,
    input,
  });

  return yield* commandResult(commandId);
});

export const stopCommand = Effect.fn("codingWorkspace.stopCommand")(function* (commandId: string) {
  const runtime = yield* CodingSandboxRuntime;
  const found = yield* command(commandId);
  yield* disableCodingCommandContinuation(commandId);
  yield* runtime.stopCommand({
    sandboxName: found.sandbox.vercelSandboxName,
    commandId: found.vercelCommandId,
  });
  yield* markCodingCommandTerminal({ commandId, state: "Cancelled" });

  return yield* commandResult(commandId);
});
