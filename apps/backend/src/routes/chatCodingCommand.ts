import { HttpServerResponse } from "@effect/platform";
import {
  CodingSandboxRuntime,
  disableAgentTaskContinuationForCommand,
  markCodingCommandTerminal,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { toSSEStream } from "@reintersect/effect";
import { GenericError, NotFoundError } from "@reintersect/effect/errors";
import { Effect, Option, Schedule, Stream } from "effect";
import { CurrentPaid } from "#middleware/paid/definition";
import {
  agentConversationAccessibleBy,
  agentConversationWritableBy,
} from "#services/realtimeActivityAccess";

const COMMAND_SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  "X-Accel-Buffering": "no",
  Connection: "keep-alive",
};
const COMMAND_OUTPUT_CHUNK_PAGE_SIZE = 32;

interface CodingCommandOptions {
  readonly conversationId: string;
  readonly commandId: string;
  readonly writable: boolean;
}

export const codingCommand = Effect.fn("chat.codingCommand")(function* (
  options: CodingCommandOptions,
) {
  const db = yield* PrismaService;
  const { member, org, user } = yield* CurrentPaid;

  const access = options.writable ? agentConversationWritableBy : agentConversationAccessibleBy;

  return yield* db.memberAgentConversationCodingCommand
    .findFirst({
      where: {
        id: options.commandId,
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
        sandbox: {
          conversation: {
            id: options.conversationId,
            AND: [access({ memberId: member.id, orgId: org.id, userId: user.id })],
          },
        },
      },
      include: { sandbox: true },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", (error) => Effect.die(error)),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () => new NotFoundError({ message: "Command not found" }),
      ),
    );
});

export const codingCommandStream = Effect.fn("chat.codingCommandStream")(function* (
  conversationId: string,
  commandId: string,
) {
  const current = yield* CurrentPaid;
  const db = yield* PrismaService;

  yield* codingCommand({ conversationId, commandId, writable: false });

  const updates = Stream.repeatEffectWithSchedule(
    codingCommand({ conversationId, commandId, writable: false }).pipe(
      Effect.map((command) => ({
        commandId: command.id,
        command: command.command,
        cwd: command.cwd,
        status: command.state,
        startedAt: command.startedAt?.toISOString(),
        finishedAt: command.finishedAt?.toISOString(),
        exitCode: command.exitCode,
        outputChunks: [],
        outputBytes: command.outputBytes,
        outputLines: command.outputLines,
        cursor: command.outputCursor,
      })),
    ),
    Schedule.spaced("1 second"),
  ).pipe(
    Stream.takeUntil(({ status }) => status !== "Queued" && status !== "Running"),
    Stream.provideService(CurrentPaid, current),
    Stream.provideService(PrismaService, db),
  );

  return HttpServerResponse.stream(toSSEStream(updates), {
    contentType: "text/event-stream",
    headers: COMMAND_SSE_HEADERS,
  });
});

export const codingCommandOutput = Effect.fn("chat.codingCommandOutput")(function* (options: {
  readonly conversationId: string;
  readonly commandId: string;
  readonly afterCursor: number;
}) {
  const db = yield* PrismaService;
  const command = yield* codingCommand({
    conversationId: options.conversationId,
    commandId: options.commandId,
    writable: false,
  });
  const chunks = yield* db.memberAgentConversationCodingCommandOutputChunk
    .findMany({
      where: { commandId: command.id, cursor: { gt: options.afterCursor } },
      orderBy: { cursor: "asc" },
      take: COMMAND_OUTPUT_CHUNK_PAGE_SIZE,
    })
    .pipe(Effect.catchTag("PrismaConnectionError", (error) => Effect.die(error)));

  return {
    chunks: chunks.map(({ cursor, stream, content }) => ({ cursor, stream, content })),
    cursor: chunks.at(-1)?.cursor ?? options.afterCursor,
    hasMore: chunks.length === COMMAND_OUTPUT_CHUNK_PAGE_SIZE,
    totalBytes: command.outputBytes,
    totalLines: command.outputLines,
  };
});

interface SendCodingCommandInputOptions {
  readonly conversationId: string;
  readonly commandId: string;
  readonly input: string;
}

export const sendCodingCommandInput = Effect.fn("chat.sendCodingCommandInput")(function* (
  options: SendCodingCommandInputOptions,
) {
  const runtime = yield* CodingSandboxRuntime;

  const command = yield* codingCommand({
    conversationId: options.conversationId,
    commandId: options.commandId,
    writable: true,
  });

  yield* runtime
    .sendCommandInput({
      sandboxName: command.sandbox.vercelSandboxName,
      runtimeCommandId: command.id,
      input: options.input,
    })
    .pipe(Effect.mapError(() => new GenericError({ message: "Could not send command input" })));
});

export const stopCodingCommand = Effect.fn("chat.stopCodingCommand")(function* (
  conversationId: string,
  commandId: string,
) {
  const runtime = yield* CodingSandboxRuntime;

  const command = yield* codingCommand({ conversationId, commandId, writable: true });

  yield* disableAgentTaskContinuationForCommand(commandId).pipe(
    Effect.mapError(() => new GenericError({ message: "Could not prepare command stop" })),
  );
  yield* runtime
    .stopCommand({
      sandboxName: command.sandbox.vercelSandboxName,
      commandId: command.vercelCommandId,
    })
    .pipe(Effect.mapError(() => new GenericError({ message: "Could not stop the command" })));
  yield* markCodingCommandTerminal({ commandId, state: "Cancelled" }).pipe(
    Effect.mapError(() => new GenericError({ message: "Could not record command stop" })),
  );
});
