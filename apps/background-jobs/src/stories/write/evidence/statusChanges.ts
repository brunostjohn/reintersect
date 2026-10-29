import type { EvidenceDraft, EvidenceLoadOptions, EvidenceMoment } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, HashMap, Option, pipe } from "effect";
import { commentProvenanceKind, createdAfter, keysOf, provenanceGate, sourcesBy } from "./draft.ts";
import { cutExcerpt, joinSentences } from "./excerpt.ts";
import { storyPhaseOfConversation } from "./phase.ts";

export const STATUS_CHANGES_PER_SOURCE = 8;

const STATUS_CHANGE_SELECT = {
  id: true,
  fromPhase: true,
  toPhase: true,
  actorMemberId: true,
  why: true,
  whyMessage: { select: { id: true, streamEntry: { select: { id: true } } } },
  evidenceMessageIds: true,
  createdAt: true,
} satisfies Prisma.ConversationStatusChangeSelect;

type StatusChangeRow = Prisma.ConversationStatusChangeGetPayload<{
  select: typeof STATUS_CHANGE_SELECT;
}>;

const changeLine = ({ fromPhase, toPhase, why }: StatusChangeRow) =>
  joinSentences([
    fromPhase === null
      ? `Status set to ${toPhase}`
      : `Status moved from ${fromPhase} to ${toPhase}`,
    ...Option.toArray(Option.map(Option.fromNullable(why), (reason) => `Why: ${reason}`)),
  ]);

export const loadStatusChangeEvidence = Effect.fn("stories.write.evidence.statusChanges")(
  function* ({ organizationId, sources, since }: EvidenceLoadOptions) {
    const db = yield* PrismaService;

    const byPost = sourcesBy(
      Array.filter(sources, ({ kind }) => kind === "conversation"),
      ({ postId }) => postId,
    );
    const postIds = keysOf(byPost);

    if (!Array.isNonEmptyReadonlyArray(postIds))
      return { drafts: Array.empty<EvidenceDraft>(), moments: Array.empty<EvidenceMoment>() };

    const cards = yield* db.conversationCard.findMany({
      where: { id: { in: postIds }, team: { orgId: organizationId } },
      select: {
        id: true,
        statusChanges: {
          where: createdAfter(since),
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: STATUS_CHANGES_PER_SOURCE,
          select: STATUS_CHANGE_SELECT,
        },
      },
    });

    const changes = Array.flatMap(cards, (card) =>
      pipe(
        HashMap.get(byPost, card.id),
        Option.match({
          onNone: () => [],
          onSome: (source) =>
            Array.map(card.statusChanges, (change) => ({ postId: card.id, source, change })),
        }),
      ),
    );

    return {
      drafts: Array.map(changes, ({ postId, source, change }) => ({
        id: `statusChange:${change.id}`,
        kind: "statusChange" as const,
        provenance: Option.match(Option.fromNullable(change.whyMessage), {
          onNone: () => ({
            kind: "post" as const,
            ref: postId,
            quote: null,
            ...provenanceGate(source.gate),
          }),
          onSome: ({ id, streamEntry }) => ({
            kind: commentProvenanceKind(streamEntry),
            ref: id,
            quote: null,
            ...provenanceGate(source.gate),
          }),
        }),
        gate: source.gate,
        at: DateTime.unsafeFromDate(change.createdAt),
        authorMemberId: change.actorMemberId,
        sourceKey: source.sourceKey,
        excerpt: cutExcerpt(changeLine(change)),
        phase: storyPhaseOfConversation(change.toPhase),
      })),
      moments: Array.map(changes, ({ postId, change }) => ({
        postId,
        at: DateTime.unsafeFromDate(change.createdAt),
        messageIds: [
          ...Option.toArray(Option.map(Option.fromNullable(change.whyMessage), ({ id }) => id)),
          ...change.evidenceMessageIds,
        ],
      })),
    };
  },
);
