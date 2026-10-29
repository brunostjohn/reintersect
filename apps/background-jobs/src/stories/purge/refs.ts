import type { StoryBriefSourceKind, StoryCitationRef } from "@reintersect/effect/schema";
import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { PurgeWriteIdOptions, StoryEvidenceRefKind } from "./types.ts";
import { createHash } from "node:crypto";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order, pipe } from "effect";

const PURGE_WRITE_DIGEST_LENGTH = 32;

const CITATION_KINDS = {
  chatMessage: ["chatMessage", "reply", "message"],
  dmMessage: ["dmMessage", "message"],
  conversation: ["conversation"],
  agentChat: [],
  agentMessage: ["agentMessage"],
  call: ["call"],
  decision: ["decision"],
  codingSession: ["codingSession"],
} as const satisfies Record<StoryEvidenceRefKind, ReadonlyArray<StoryCitationRef["kind"]>>;

const BRIEF_SOURCE_KINDS = {
  chatMessage: [],
  dmMessage: [],
  conversation: ["conversation"],
  agentChat: ["agentChat"],
  agentMessage: [],
  call: ["call"],
  decision: ["decision"],
  codingSession: [],
} as const satisfies Record<StoryEvidenceRefKind, ReadonlyArray<StoryBriefSourceKind>>;

const byRef = Order.combine(
  Order.mapInput(Order.string, (ref: StoryEvidenceRef) => ref.kind),
  Order.mapInput(Order.string, (ref: StoryEvidenceRef) => ref.id),
);

export const sameEvidenceRef = (left: StoryEvidenceRef, right: StoryEvidenceRef) =>
  left.kind === right.kind && left.id === right.id;

export const normalizeEvidenceRefs = (refs: ReadonlyArray<StoryEvidenceRef>) =>
  pipe(
    refs,
    Array.filter(({ id }) => id.length > 0),
    Array.dedupeWith(sameEvidenceRef),
    Array.sort(byRef),
  );

export const idsOfKind = (refs: ReadonlyArray<StoryEvidenceRef>, kind: StoryEvidenceRefKind) =>
  Array.filterMap(refs, (ref) => Option.liftPredicate(ref.id, () => ref.kind === kind));

export const purgeWriteId = ({ storyId, refs, restartKey }: PurgeWriteIdOptions) => {
  const digest = createHash("sha256")
    .update(
      Array.join(
        [
          ...Array.map(normalizeEvidenceRefs(refs), ({ kind, id }) => `${kind}:${id}`),
          ...Array.fromNullable(restartKey),
        ],
        "\n",
      ),
    )
    .digest("hex");

  return `purge:${storyId}:${digest.slice(0, PURGE_WRITE_DIGEST_LENGTH)}`;
};

export const memoryProvenanceFrom = (refs: ReadonlyArray<StoryEvidenceRef>) => {
  const agentMessageIds = idsOfKind(refs, "agentMessage");

  return [
    { postId: { in: idsOfKind(refs, "conversation") } },
    { replyId: { in: idsOfKind(refs, "chatMessage") } },
    { memberChatMessageId: { in: idsOfKind(refs, "dmMessage") } },
    { conversationId: { in: idsOfKind(refs, "agentChat") } },
    { assistantMessageId: { in: agentMessageIds } },
    { eventId: { in: agentMessageIds } },
    { callId: { in: idsOfKind(refs, "call") } },
    { decisionId: { in: idsOfKind(refs, "decision") } },
    { codingSessionId: { in: idsOfKind(refs, "codingSession") } },
  ] satisfies ReadonlyArray<Prisma.AgentMemoryProvenanceWhereInput>;
};

export const citationPairsOf = (refs: ReadonlyArray<StoryEvidenceRef>) =>
  Array.flatMap(refs, ({ kind, id }) =>
    Array.map(CITATION_KINDS[kind], (each) => ({ kind: each, id })),
  );

export const briefPairsOf = (refs: ReadonlyArray<StoryEvidenceRef>) =>
  Array.flatMap(refs, ({ kind, id }) =>
    Array.map(BRIEF_SOURCE_KINDS[kind], (each) => ({ kind: each, id })),
  );

export const expandAgentChats = Effect.fn("stories.purge.expandAgentChats")(function* (
  refs: ReadonlyArray<StoryEvidenceRef>,
) {
  const db = yield* PrismaService;

  const chatIds = idsOfKind(refs, "agentChat");

  if (!Array.isNonEmptyReadonlyArray(chatIds)) return normalizeEvidenceRefs(refs);

  const answers = yield* db.memberAgentConversationAssistantMessage.findMany({
    where: { conversationId: { in: [...chatIds] } },
    select: { id: true },
  });
  const events = yield* db.memberAgentConversationEvent.findMany({
    where: { conversationId: { in: [...chatIds] }, parentId: null },
    select: { id: true },
  });

  yield* Effect.annotateCurrentSpan({
    "stories.purge.agent_chats": chatIds.length,
    "stories.purge.agent_messages": answers.length + events.length,
  });

  return normalizeEvidenceRefs([
    ...refs,
    ...Array.map(
      [...answers, ...events],
      ({ id }): StoryEvidenceRef => ({ kind: "agentMessage", id }),
    ),
  ]);
});
