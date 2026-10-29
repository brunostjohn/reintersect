import type { EvidenceDraft, EvidenceLoadOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  assistantTextInclude,
  assistantTextParts,
} from "@reintersect/database/agentTranscript/prisma";
import { Array, DateTime, Effect, HashMap, Option, String } from "effect";
import { createdAfter, keysOf, provenanceGate, sourcesBy } from "./draft.ts";
import { markdownExcerpt } from "./excerpt.ts";

export const AGENT_ANSWERS_PER_SOURCE = 3;

export const loadAgentAnswers = Effect.fn("stories.write.evidence.agentAnswers")(function* ({
  organizationId,
  sources,
  since,
}: EvidenceLoadOptions) {
  const db = yield* PrismaService;

  const byChat = sourcesBy(
    Array.filter(sources, ({ kind }) => kind === "agentChat"),
    ({ agentConversationId }) => agentConversationId,
  );
  const chatIds = keysOf(byChat);

  if (!Array.isNonEmptyReadonlyArray(chatIds)) return Array.empty<EvidenceDraft>();

  const chats = yield* db.memberAgentConversation.findMany({
    where: { id: { in: chatIds }, organizationId, deletedAt: null },
    select: {
      id: true,
      assistantMessages: {
        where: { completedAt: { not: null }, ...createdAfter(since) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: AGENT_ANSWERS_PER_SOURCE,
        select: { id: true, createdAt: true, ...assistantTextInclude },
      },
    },
  });

  return Array.flatMap(chats, (chat) =>
    Option.match(HashMap.get(byChat, chat.id), {
      onNone: () => Array.empty<EvidenceDraft>(),
      onSome: (source) =>
        Array.filterMap(chat.assistantMessages, (message) =>
          Option.map(
            Option.liftPredicate(
              markdownExcerpt(
                Array.join(
                  Array.map(assistantTextParts(message), ({ text }) => text),
                  " ",
                ),
              ),
              String.isNonEmpty,
            ),
            (excerpt): EvidenceDraft => ({
              id: `agentAnswer:${message.id}`,
              kind: "agentAnswer",
              provenance: {
                kind: "agent_message",
                ref: message.id,
                quote: null,
                ...provenanceGate(source.gate),
              },
              gate: source.gate,
              at: DateTime.unsafeFromDate(message.createdAt),
              authorMemberId: null,
              sourceKey: source.sourceKey,
              excerpt,
              phase: null,
            }),
          ),
        ),
    }),
  );
});
