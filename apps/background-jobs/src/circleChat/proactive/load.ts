import type { Prisma } from "@reintersect/database";
import type { ProactiveCard } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { CARD_SELECT, toConversationCard } from "#circleChat/load/cards";

const PROACTIVE_CARD_SELECT = {
  ...CARD_SELECT,
  phaseChangedAt: true,
  revision: true,
  agreedMessageId: true,
  agreedAt: true,
  agreedStatement: true,
  post: { select: { ...CARD_SELECT.post.select, currentDecisionId: true } },
} satisfies Prisma.ConversationCardSelect;

export interface LoadProactiveCardOptions {
  readonly teamId: string;
  readonly postId: string;
}

export const loadProactiveCard = Effect.fn("circleChat.proactive.loadCard")(function* ({
  teamId,
  postId,
}: LoadProactiveCardOptions) {
  const db = yield* PrismaService;

  const row = yield* db.conversationCard.findFirst({
    where: { id: postId, teamId, post: { mergedIntoPostId: null } },
    select: PROACTIVE_CARD_SELECT,
  });

  return Option.map(Option.fromNullable(row), (found) => ({
    conversation: toConversationCard(found).card,
    card: {
      postId: found.id,
      teamId,
      titleText: found.titleText,
      phase: found.phase,
      phaseChangedAtMs: found.phaseChangedAt.getTime(),
      lastMessageAtMs: found.lastMessageAt.getTime(),
      revision: found.revision,
      decided: found.post.currentDecisionId !== null,
      agreedMessageId: found.agreedMessageId,
      agreedAtMs: Option.getOrNull(
        Option.map(Option.fromNullable(found.agreedAt), (at) => at.getTime()),
      ),
      agreedStatement: found.agreedStatement,
    } satisfies ProactiveCard,
  }));
});
