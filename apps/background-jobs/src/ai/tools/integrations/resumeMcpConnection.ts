import type { McpConnectionResumeOutcome } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { resumeAfterConnection } from "#ai/clientTools/createConnectionResume";
import { ResumeMcpConnectionDefinition } from "#jobDefinitions/resumeMcpConnection";
import { implementJob } from "#lib/jobs/index";

const connectionOutput = (connectorId: string, { outcome, reason }: McpConnectionResumeOutcome) =>
  Match.value(outcome).pipe(
    Match.when("connected", () => ({ connectorId, outcome: "connected" as const })),
    Match.when("cancelled", () => ({ connectorId, outcome: "cancelled" as const })),
    Match.when("failed", () => ({
      connectorId,
      outcome: "failed" as const,
      reason: `Connecting did not finish (${reason ?? "failed"}).`,
    })),
    Match.exhaustive,
  );

export const ResumeMcpConnection = implementJob(ResumeMcpConnectionDefinition, {
  run: Effect.fn("ResumeMcpConnectionJob.run")(function* ({
    memberId,
    connectorId,
    conversationId,
    toolCallId,
    ...result
  }) {
    const db = yield* PrismaService;

    const pending = yield* db.memberAgentConversationAssistantItem
      .findFirst({
        where: {
          conversationId,
          toolCallId,
          type: "tool-createConnection",
          assistantMessage: {
            OR: [{ triggeredById: memberId }, { conversation: { memberId } }],
          },
        },
        select: { assistantMessageId: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(pending)) {
      return yield* Effect.logInfo("Skipped resuming a turn without its connection prompt", {
        conversationId,
        toolCallId,
      });
    }

    yield* resumeAfterConnection({
      memberId,
      chatId: conversationId,
      messageId: pending.value.assistantMessageId,
      toolCallId,
      output: connectionOutput(connectorId, result),
    });
  }),
});
