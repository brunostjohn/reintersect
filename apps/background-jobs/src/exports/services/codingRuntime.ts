import type { AgentCodingCommandState } from "@reintersect/database";
import type { TerminalCodingCommandState } from "#exports/services/agentTasks";
import type { CodingCommandOutputChunk } from "#exports/services/codingSandboxRuntime";
import { Buffer } from "node:buffer";
import { PrismaService } from "@reintersect/database";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Match, Option, pipe } from "effect";
import { markAgentTaskTerminal } from "#exports/services/agentTasks";

export const CODING_SANDBOX_RETENTION = Duration.days(30);
export const CODING_SANDBOX_STOP_DELAY = Duration.minutes(30);
export const CODING_CACHE_SAVE_DELAY = Duration.minutes(5);
export const CODING_COMMAND_OUTPUT_BYTE_LIMIT = 16 * 1024 * 1024;
export const CODING_COMMAND_OUTPUT_LINE_LIMIT = 100_000;
export const CLEARED_SANDBOX_LEASES = {
  previewIdleUntil: null,
  previewGatewayOrigin: null,
  terminalIdleUntil: null,
} as const;

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];
const COMMAND_TASK_SUMMARY_FOOTER =
  "Use CheckCommand or ReadCommandOutput with the command id for the full output.";

export type CodingSandboxRetention = "extend" | "keep";

export interface TouchCodingSandboxTurnOptions {
  readonly conversationId: string;
  readonly retention?: CodingSandboxRetention;
}

export interface MarkCodingCommandTerminalOptions {
  readonly commandId: string;
  readonly state: TerminalCodingCommandState;
  readonly exitCode?: number;
}

export interface AdvanceCodingCommandOutputOptions {
  readonly commandId: string;
  readonly cursor: number;
  readonly chunks: ReadonlyArray<CodingCommandOutputChunk>;
  readonly sensitiveValues?: ReadonlyArray<string>;
}

interface CommandTaskSummaryOptions {
  readonly exitCode: number | null | undefined;
  readonly firstDiagnostic: string | null | undefined;
  readonly state: TerminalCodingCommandState;
}

const commandTaskState = (state: TerminalCodingCommandState) =>
  Match.value(state).pipe(
    Match.when("Completed", () => "Completed" as const),
    Match.whenOr("Failed", "TimedOut", "OutputLimitExceeded", () => "Failed" as const),
    Match.when("Cancelled", () => "Cancelled" as const),
    Match.when("Lost", () => "Lost" as const),
    Match.exhaustive,
  );

const commandTaskSummary = ({ exitCode, firstDiagnostic, state }: CommandTaskSummaryOptions) =>
  pipe(
    [
      Option.some(
        Option.match(Option.fromNullable(exitCode), {
          onNone: () => `Command finished with state ${state}.`,
          onSome: (code) => `Command exited with code ${code}.`,
        }),
      ),
      Option.map(
        Option.fromNullable(firstDiagnostic),
        (diagnostic) => `First diagnostic: ${diagnostic}.`,
      ),
      Option.some(COMMAND_TASK_SUMMARY_FOOTER),
    ],
    Array.getSomes,
    Array.join(" "),
  );

export const touchCodingSandboxTurn = Effect.fn("codingRuntime.touchSandboxTurn")(function* ({
  conversationId,
  retention = "extend",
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
      expiresAt: retention === "extend" ? expiresAt : undefined,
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
      content: redactSecrets(chunk.content, sensitiveValues),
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

export const markCodingCommandTerminal = Effect.fn("codingRuntime.markCommandTerminal")(function* ({
  commandId,
  state,
  exitCode,
}: MarkCodingCommandTerminalOptions) {
  const db = yield* PrismaService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);

  return yield* db.$transaction(
    Effect.gen(function* () {
      const transitioned = yield* db.memberAgentConversationCodingCommand.updateMany({
        where: {
          id: commandId,
          state: {
            in:
              state === "Cancelled" ? [...ACTIVE_COMMAND_STATES, "Failed"] : ACTIVE_COMMAND_STATES,
          },
        },
        data: { state, exitCode, finishedAt, nextWatchAt: null },
      });

      if (transitioned.count === 0) return false;

      const command = yield* db.memberAgentConversationCodingCommand.findUniqueOrThrow({
        where: { id: commandId },
        select: { firstDiagnostic: true, task: { select: { id: true } } },
      });

      yield* db.memberAgentConversationCodingCommandEnvironment.deleteMany({
        where: { commandId },
      });
      yield* Option.match(Option.fromNullable(command.task), {
        onNone: () => Effect.void,
        onSome: ({ id }) =>
          markAgentTaskTerminal({
            taskId: id,
            state: commandTaskState(state),
            summary: commandTaskSummary({
              exitCode,
              firstDiagnostic: command.firstDiagnostic,
              state,
            }),
          }),
      });

      return true;
    }),
  );
});
