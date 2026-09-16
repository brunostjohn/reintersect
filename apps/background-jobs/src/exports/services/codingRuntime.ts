import type {
  AgentCodingCommandState,
  MemberAgentConversationCodingCommand,
} from "@reintersect/database";
import type { CodingCommandOutputChunk } from "#exports/services/codingSandboxRuntime";
import { Buffer } from "node:buffer";
import { PrismaService } from "@reintersect/database";
import { clampSortPath, createUlid } from "@reintersect/database/ulid";
import { Clock, Duration, Effect, Option } from "effect";
import { visibleRuntimeText } from "#services/codingWorkspaceHelpers";

export const CODING_SANDBOX_RETENTION = Duration.days(30);
export const CODING_SANDBOX_STOP_DELAY = Duration.minutes(30);
export const CODING_CACHE_SAVE_DELAY = Duration.minutes(5);
export const CODING_COMMAND_OUTPUT_BYTE_LIMIT = 16 * 1024 * 1024;
export const CODING_COMMAND_OUTPUT_LINE_LIMIT = 100_000;

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];

export interface TouchCodingSandboxTurnOptions {
  readonly conversationId: string;
}

export interface MarkCodingCommandTerminalOptions {
  readonly commandId: string;
  readonly state: Extract<
    AgentCodingCommandState,
    "Completed" | "Failed" | "Cancelled" | "TimedOut" | "OutputLimitExceeded" | "Lost"
  >;
  readonly exitCode?: number;
}

export interface AdvanceCodingCommandOutputOptions {
  readonly commandId: string;
  readonly cursor: number;
  readonly chunks: ReadonlyArray<CodingCommandOutputChunk>;
  readonly sensitiveValues?: ReadonlyArray<string>;
}

export interface AppendCodingSystemEventOptions {
  readonly conversationId: string;
  readonly kind: string;
  readonly summary: string;
}

export interface CodingCommandContinuationClaim {
  readonly command: MemberAgentConversationCodingCommand;
  readonly conversationId: string;
}

export const touchCodingSandboxTurn = Effect.fn("codingRuntime.touchSandboxTurn")(function* ({
  conversationId,
}: TouchCodingSandboxTurnOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const timestamp = new Date(now);
  const expiresAt = new Date(now + Duration.toMillis(CODING_SANDBOX_RETENTION));

  return yield* db.memberAgentConversationCodingSandbox.upsert({
    where: { conversationId },
    create: {
      conversationId,
      vercelSandboxName: `reintersect-${conversationId}`,
      lastTurnAt: timestamp,
      expiresAt,
    },
    update: {
      lifecycleRevision: { increment: 1 },
      lastTurnAt: timestamp,
      expiresAt,
    },
  });
});

export const advanceCodingCommandOutput = Effect.fn("codingRuntime.advanceCommandOutput")(
  function* ({
    commandId,
    cursor,
    chunks,
    sensitiveValues = [],
  }: AdvanceCodingCommandOutputOptions) {
    const db = yield* PrismaService;

    const redactedChunks = chunks.map((chunk) => ({
      ...chunk,
      content: visibleRuntimeText(chunk.content, sensitiveValues),
    }));
    const addedBytes = redactedChunks.reduce(
      (total, chunk) => total + Buffer.byteLength(chunk.content),
      0,
    );
    const appendedOutput = redactedChunks.map(({ content }) => content).join("");
    const addedNewlines = appendedOutput.match(/\n/gu)?.length ?? 0;
    const firstDiagnostic = redactedChunks
      .map(({ content }) => content)
      .join("")
      .split("\n")
      .find((line) => /error|failed|exception|fatal/iu.test(line))
      ?.slice(0, 4096);

    return yield* db.$transaction(
      Effect.gen(function* () {
        const current = yield* db.memberAgentConversationCodingCommand.findUnique({
          where: { id: commandId },
          select: {
            outputBytes: true,
            outputLines: true,
            outputEndsWithNewline: true,
            firstDiagnostic: true,
          },
        });
        if (current === null) return { advanced: false, limitExceeded: false };

        const outputBytes = current.outputBytes + addedBytes;
        const previousTrailingLine =
          current.outputBytes > 0 && !current.outputEndsWithNewline ? 1 : 0;
        const appendedTrailingLine =
          appendedOutput.length > 0 && !appendedOutput.endsWith("\n") ? 1 : 0;
        const outputLines =
          current.outputLines + addedNewlines + appendedTrailingLine - previousTrailingLine;
        const outputEndsWithNewline =
          appendedOutput.length === 0
            ? current.outputEndsWithNewline
            : appendedOutput.endsWith("\n");
        const limitExceeded =
          outputBytes > CODING_COMMAND_OUTPUT_BYTE_LIMIT ||
          outputLines > CODING_COMMAND_OUTPUT_LINE_LIMIT;
        const updated = yield* db.memberAgentConversationCodingCommand.updateMany({
          where: {
            id: commandId,
            outputCursor: { lt: cursor },
            state: { in: ACTIVE_COMMAND_STATES },
          },
          data: {
            outputCursor: cursor,
            outputBytes,
            outputLines,
            outputEndsWithNewline,
            firstDiagnostic: current.firstDiagnostic ?? firstDiagnostic,
          },
        });

        if (updated.count === 0) return { advanced: false, limitExceeded: false };

        yield* db.memberAgentConversationCodingCommandOutputChunk.createMany({
          data: redactedChunks.map(({ content, cursor: chunkCursor, stream }) => ({
            commandId,
            content,
            cursor: chunkCursor,
            stream,
          })),
          skipDuplicates: true,
        });

        return { advanced: true, limitExceeded };
      }),
    );
  },
);

export const disableCodingCommandContinuation = Effect.fn(
  "codingRuntime.disableCommandContinuation",
)(function* (commandId: string) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationCodingCommand.updateMany({
    where: { id: commandId, state: { in: [...ACTIVE_COMMAND_STATES, "Failed"] } },
    data: { continuationState: "Disabled" },
  });
});

export const parkCodingContinuations = Effect.fn("codingRuntime.parkContinuations")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationCodingCommand.updateMany({
    where: { sandbox: { conversationId }, continuationState: "Pending" },
    data: { continuationState: "Disabled" },
  });
});

export const appendCodingSystemEvent = Effect.fn("codingRuntime.appendSystemEvent")(function* ({
  conversationId,
  kind,
  summary,
}: AppendCodingSystemEventOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
        where: { conversationId },
        orderBy: { sortPath: "desc" },
        select: { sortPath: true },
      });
      const now = yield* Clock.currentTimeMillis;
      const eventId = clampSortPath({
        candidate: createUlid(now),
        lastSortPath: lastEvent?.sortPath ?? null,
        nowMs: now,
      });
      const systemEvent = yield* db.memberAgentConversationSystemEvent.create({
        data: { conversationId, kind, data: { summary } },
      });

      yield* db.memberAgentConversationEvent.create({
        data: {
          id: eventId,
          conversationId,
          sortPath: eventId,
          systemEventId: systemEvent.id,
        },
      });
      yield* db.memberAgentConversation.update({
        where: { id: conversationId },
        data: { eventCount: { increment: 1 } },
      });
    }),
  );
});

export const markCodingCommandTerminal = Effect.fn("codingRuntime.markCommandTerminal")(function* ({
  commandId,
  state,
  exitCode,
}: MarkCodingCommandTerminalOptions) {
  const db = yield* PrismaService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);

  return yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.memberAgentConversationCodingPreview.updateMany({
        where: { commandId, state: { in: ["Active", "WaitingForServer"] } },
        data: { state: "Unavailable" },
      });
      if (state === "Cancelled") {
        const cancelled = yield* db.memberAgentConversationCodingCommand.updateMany({
          where: { id: commandId, state: { in: [...ACTIVE_COMMAND_STATES, "Failed"] } },
          data: {
            state,
            exitCode,
            finishedAt,
            nextWatchAt: null,
            continuationState: "Disabled",
          },
        });
        yield* db.memberAgentConversationCodingCommandEnvironment
          .deleteMany({ where: { commandId } })
          .pipe(Effect.when(() => cancelled.count === 1));

        return cancelled.count === 1;
      }

      const transitioned = yield* db.memberAgentConversationCodingCommand.updateMany({
        where: {
          id: commandId,
          state: { in: ACTIVE_COMMAND_STATES },
          continuationState: "AwaitingCompletion",
        },
        data: {
          state,
          exitCode,
          finishedAt,
          nextWatchAt: null,
          continuationState: "Pending",
        },
      });

      if (transitioned.count === 0) {
        const completed = yield* db.memberAgentConversationCodingCommand.updateMany({
          where: {
            id: commandId,
            state: { in: ACTIVE_COMMAND_STATES },
            continuationState: "Disabled",
          },
          data: { state, exitCode, finishedAt, nextWatchAt: null },
        });

        yield* db.memberAgentConversationCodingCommandEnvironment
          .deleteMany({
            where: { commandId },
          })
          .pipe(Effect.when(() => completed.count === 1));

        return completed.count === 1;
      }

      const command = yield* db.memberAgentConversationCodingCommand.findUniqueOrThrow({
        where: { id: commandId },
        include: { sandbox: { select: { conversationId: true } } },
      });
      const lastEvent = yield* db.memberAgentConversationEvent.findFirst({
        where: { conversationId: command.sandbox.conversationId },
        orderBy: { sortPath: "desc" },
        select: { sortPath: true },
      });
      const now = finishedAt.getTime();
      const eventId = clampSortPath({
        candidate: createUlid(now),
        lastSortPath: lastEvent?.sortPath ?? null,
        nowMs: now,
      });
      const systemEvent = yield* db.memberAgentConversationSystemEvent.create({
        data: {
          conversationId: command.sandbox.conversationId,
          kind: "coding-command-completed",
          data: { summary: `Command ${command.id} finished with state ${state}.` },
        },
      });

      yield* db.memberAgentConversationEvent.create({
        data: {
          id: eventId,
          conversationId: command.sandbox.conversationId,
          sortPath: eventId,
          systemEventId: systemEvent.id,
        },
      });
      yield* db.memberAgentConversation.update({
        where: { id: command.sandbox.conversationId },
        data: { eventCount: { increment: 1 } },
      });
      yield* db.memberAgentConversationCodingCommandEnvironment.deleteMany({
        where: { commandId },
      });

      return true;
    }),
  );
});

export const claimCodingCommandContinuation = Effect.fn("codingRuntime.claimCommandContinuation")(
  function* (commandId: string, claimId: string) {
    const db = yield* PrismaService;

    const claimedAt = new Date(yield* Clock.currentTimeMillis);
    const claimed = yield* db.memberAgentConversationCodingCommand.updateMany({
      where: { id: commandId, continuationState: "Pending" },
      data: {
        continuationState: "Claimed",
        continuationClaimId: claimId,
        continuationClaimedAt: claimedAt,
      },
    });

    if (claimed.count === 0) return Option.none<CodingCommandContinuationClaim>();

    const command = yield* db.memberAgentConversationCodingCommand.findUniqueOrThrow({
      where: { id: commandId },
      include: { sandbox: { select: { conversationId: true } } },
    });

    return Option.some({ command, conversationId: command.sandbox.conversationId });
  },
);

export const consumeCodingCommandContinuation = Effect.fn(
  "codingRuntime.consumeCommandContinuation",
)(function* (commandId: string, claimId: string) {
  const db = yield* PrismaService;

  const consumedAt = new Date(yield* Clock.currentTimeMillis);
  const consumed = yield* db.memberAgentConversationCodingCommand.updateMany({
    where: { id: commandId, continuationState: "Claimed", continuationClaimId: claimId },
    data: { continuationState: "Consumed", continuationConsumedAt: consumedAt },
  });

  return consumed.count === 1;
});

export const releaseCodingCommandContinuation = Effect.fn(
  "codingRuntime.releaseCommandContinuation",
)(function* (commandId: string, claimId: string) {
  const db = yield* PrismaService;

  const released = yield* db.memberAgentConversationCodingCommand.updateMany({
    where: { id: commandId, continuationState: "Claimed", continuationClaimId: claimId },
    data: {
      continuationState: "Pending",
      continuationClaimId: null,
      continuationClaimedAt: null,
    },
  });

  return released.count === 1;
});
