import type { AgentCodingCommandState } from "@reintersect/database";
import type { CommandOutputPage, CommandResult } from "#ai/tools/coding/schemas";
import { Buffer } from "node:buffer";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { disableAgentTaskContinuationForCommand } from "#exports/services/agentTaskContinuations";
import { markCodingCommandTerminal } from "#exports/services/codingRuntime";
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
import { command, commandStatus } from "./codingWorkspaceCommands";

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];
const MODEL_OUTPUT_HEAD_LIMIT = 4 * 1024;
const MODEL_OUTPUT_TAIL_LIMIT = 12 * 1024;
const COMMAND_OUTPUT_PAGE_LIMIT = 32 * 1024;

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
    taskId: found.task?.id,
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

  if (!ACTIVE_COMMAND_STATES.includes(found.state)) return yield* commandResult(commandId);

  yield* disableAgentTaskContinuationForCommand(commandId);
  yield* runtime.stopCommand({
    sandboxName: found.sandbox.vercelSandboxName,
    commandId: found.vercelCommandId,
  });
  yield* markCodingCommandTerminal({ commandId, state: "Cancelled" });

  return yield* commandResult(commandId);
});
