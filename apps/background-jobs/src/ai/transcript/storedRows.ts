import type { LoadAssistantTranscriptRowsOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { transcriptRowFingerprints } from "@reintersect/database/agentTranscript";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import { Effect } from "effect";

export const storedFingerprints = Effect.fn("ai.transcript.storedFingerprints")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  const segments = yield* db.memberAgentConversationAssistantSegment.findMany({
    where: { assistantMessageId: messageId },
    omit: { createdAt: true, updatedAt: true },
  });
  const items = yield* db.memberAgentConversationAssistantItem.findMany({
    where: { assistantMessageId: messageId },
  });
  const details = yield* db.memberAgentConversationAssistantItemDetail.findMany({
    where: { item: { assistantMessageId: messageId } },
  });

  return transcriptRowFingerprints({ segments, events: [], items, details });
});

export const loadAssistantTranscriptRows = Effect.fn("ai.transcript.loadRows")(function* ({
  conversationId,
  messageId,
}: LoadAssistantTranscriptRowsOptions) {
  const db = yield* PrismaService;

  const row = yield* db.memberAgentConversationAssistantMessage.findFirstOrThrow({
    where: { id: messageId, conversationId },
    include: assistantTranscriptInclude,
  });
  const message = yield* assembleAssistantMessageRow(row);

  return { message, fingerprints: yield* storedFingerprints(messageId) };
});
