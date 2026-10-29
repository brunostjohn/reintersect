import type { EvidenceDraft, EvidenceLoadOptions, WaitingOnMember } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, DateTime, Effect, HashMap, Option, pipe } from "effect";
import { isAfterSince, keysOf, provenanceGate, sourcesBy } from "./draft.ts";
import { cutExcerpt, joinSentences } from "./excerpt.ts";
import { storyPhaseOfConversation } from "./phase.ts";

const CARD_SELECT = {
  id: true,
  titleText: true,
  phase: true,
  phaseChangedAt: true,
  whereStands: true,
  waitingWhy: true,
  waitingOnRoom: true,
  updatedAt: true,
  members: {
    where: { waitingOn: true },
    orderBy: { memberId: "asc" },
    select: {
      memberId: true,
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
    },
  },
} satisfies Prisma.ConversationCardSelect;

type CardRow = Prisma.ConversationCardGetPayload<{ select: typeof CARD_SELECT }>;

const waitingOnLine = ({ members, waitingOnRoom }: CardRow) =>
  pipe(
    Option.liftPredicate(
      Array.map(members, ({ member }) => userDisplayName(member.user)),
      Array.isNonEmptyReadonlyArray,
    ),
    Option.map((names) => Array.join(names, ", ")),
    Option.orElse(() => Option.liftPredicate("everyone in the conversation", () => waitingOnRoom)),
    Option.map((who) => `Waiting on ${who}`),
  );

const cardLine = (card: CardRow) =>
  joinSentences([
    card.titleText,
    `Phase: ${card.phase}`,
    ...Option.toArray(
      Option.map(Option.fromNullable(card.whereStands), (line) => `Where it stands: ${line}`),
    ),
    ...Option.toArray(waitingOnLine(card)),
    ...Option.toArray(Option.fromNullable(card.waitingWhy)),
  ]);

export const loadCardEvidence = Effect.fn("stories.write.evidence.cards")(function* ({
  organizationId,
  sources,
  since,
}: EvidenceLoadOptions) {
  const db = yield* PrismaService;

  const byPost = sourcesBy(
    Array.filter(sources, ({ kind }) => kind === "conversation"),
    ({ postId }) => postId,
  );
  const postIds = keysOf(byPost);

  if (!Array.isNonEmptyReadonlyArray(postIds))
    return { drafts: Array.empty<EvidenceDraft>(), waitingOn: Array.empty<WaitingOnMember>() };

  const cards = yield* db.conversationCard.findMany({
    where: { id: { in: postIds }, team: { orgId: organizationId } },
    select: CARD_SELECT,
  });

  const sourced = Array.filterMap(cards, (card) =>
    Option.map(HashMap.get(byPost, card.id), (source) => ({ card, source })),
  );
  const changed = Array.filter(sourced, ({ card }) => isAfterSince(since, card.updatedAt));

  return {
    drafts: Array.map(changed, ({ card, source }) => ({
      id: `cardLine:${card.id}`,
      kind: "cardLine" as const,
      provenance: {
        kind: "post" as const,
        ref: card.id,
        quote: null,
        ...provenanceGate(source.gate),
      },
      gate: source.gate,
      at: DateTime.unsafeFromDate(card.phaseChangedAt),
      authorMemberId: null,
      sourceKey: source.sourceKey,
      excerpt: cutExcerpt(cardLine(card)),
      phase: storyPhaseOfConversation(card.phase),
    })),
    waitingOn: Array.flatMap(sourced, ({ card }) =>
      Array.map(card.members, ({ memberId }) => ({ postId: card.id, memberId })),
    ),
  };
});
