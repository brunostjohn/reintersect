import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { transcriptMessageData } from "@reintersect/database/agentTranscript/prisma";
import { Array, Effect, Option } from "effect";
import {
  insertSubagentConversation,
  newSubagentConversationRef,
  SUBAGENT_TASK_SELECT,
  subagentMessage,
} from "#ai/harness/activity/harnessSubagentConversation";
import { appendSubagentPart } from "#ai/harness/activity/harnessSubagentParts";
import { workspaceFilter } from "./mediaDiscovery";

const SUBAGENT_TRANSACTION_TIMEOUT_MS = 60_000;

export const processSubagentConversation = Effect.fn("backfills.subagentConversations.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("taskId", request.target.id);

    return yield* db
      .$transaction(
        Effect.gen(function* () {
          const found = yield* db.memberAgentConversationTask
            .findFirst({
              where: {
                id: request.target.id,
                kind: "Subagent",
                createdAt: { lte: request.cutoff },
                conversation: { organizationId: workspaceFilter(request.scope) },
              },
              select: {
                ...SUBAGENT_TASK_SELECT,
                state: true,
                finishedAt: true,
                updatedAt: true,
                partChunks: { select: { parts: true }, orderBy: { cursor: "asc" } },
              },
            })
            .pipe(Effect.map(Option.fromNullable));

          if (Option.isNone(found))
            return { status: "skipped", reason: "missing_or_out_of_scope" } as const;

          const task = found.value;

          if (task.subagentConversationId !== null)
            return { status: "skipped", reason: "already_converted" } as const;
          if (task.state === "Running")
            return { status: "skipped", reason: "still_running" } as const;

          const parts = Array.reduce(
            Array.flatMap(task.partChunks, ({ parts: chunk }) => chunk),
            Array.empty(),
            appendSubagentPart,
          );

          if (parts.length === 0) return { status: "skipped", reason: "no_parts" } as const;

          const ref = newSubagentConversationRef(task.startedAt);
          const finishedAt = task.finishedAt ?? task.updatedAt;
          const message = subagentMessage({
            conversation: ref,
            parts,
            finishedAt: Option.some(finishedAt.getTime()),
          });
          const rows = transcriptRows({
            conversationId: ref.conversationId,
            parentEvent: ref.parentEvent,
            message,
            settled: true,
          });

          yield* insertSubagentConversation({
            task,
            ref,
            rows,
            message: transcriptMessageData({ message, rows, seededAt: finishedAt }),
          });

          return {
            status: "succeeded",
            metrics: {
              parts: rows.message.persistedParts,
              steps: rows.message.persistedSteps,
              segments: rows.segments.length,
            },
          } as const;
        }),
        { timeout: SUBAGENT_TRANSACTION_TIMEOUT_MS },
      )
      .pipe(
        Effect.catchTag("SubagentConversationTakenError", () =>
          Effect.succeed({ status: "skipped", reason: "already_converted" } as const),
        ),
      );
  },
);
