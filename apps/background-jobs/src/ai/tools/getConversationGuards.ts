import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Effect, Option, pipe } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { agentConversationAccessWhere } from "#ai/tools/conversationAccess";
import { cardTitle } from "#ai/tools/conversationCard";
import { ConversationMergedError, ConversationNotFoundError } from "#ai/tools/conversationReplies";
import { withSafeToolFailure } from "#ai/tools/lib";

export const MERGED_INTO_SELECT = {
  id: true,
  teamId: true,
  title: true,
  aiGeneratedTitle: true,
  team: { select: { slug: true } },
  card: { select: { titleText: true } },
} as const;

export const conversationNotFound = Effect.fn("ai.GetConversation.notFound")(function* (
  conversationId: string,
) {
  const audience = yield* ToolAudience;
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const ownAgentChat = withSafeToolFailure(
    db.memberAgentConversation.findFirst({
      where: { id: conversationId, ...agentConversationAccessWhere(currentUser) },
      select: { id: true },
    }),
  );
  const agentChat = yield* Audience.$match(audience, {
    Caller: () => ownAgentChat,
    Circle: () => ownAgentChat,
    Pair: () => Effect.succeed(null),
  });
  const guidance =
    agentChat === null
      ? `Conversation ${conversationId} was not found or is not accessible. Use an id returned by SearchReintersect or GetConversations.`
      : `${conversationId} is an agent chat, not a circle conversation, so GetConversation can't open it. Read it with ReadConversation using the same conversationId. If you don't have ReadConversation, this chat isn't readable from here.`;

  return yield* new ConversationNotFoundError({ conversationId, guidance, message: guidance });
});

interface MergedTarget {
  readonly id: string;
  readonly teamId: string;
  readonly title: unknown;
  readonly aiGeneratedTitle: string | null;
  readonly team: { readonly slug: string };
  readonly card: { readonly titleText: string } | null;
}

interface MergedConversationOptions {
  readonly circleId: string;
  readonly conversationId: string;
  readonly target: MergedTarget;
}

export const mergedConversation = Effect.fn("ai.GetConversation.merged")(function* ({
  circleId,
  conversationId,
  target,
}: MergedConversationOptions) {
  const sameCircle = Option.liftPredicate(target, ({ teamId }) => teamId === circleId);
  const title = yield* Effect.transposeMapOption(sameCircle, (readable) =>
    Option.match(Option.flatMap(Option.fromNullable(readable.card), cardTitle), {
      onSome: Effect.succeed,
      onNone: () =>
        conversationTitlePlainText({
          title: readable.title as JSONContent,
          aiGeneratedTitle: readable.aiGeneratedTitle,
        }),
    }),
  ).pipe(withSafeToolFailure);
  const named = pipe(
    title,
    Option.map((text) => ` ("${text}")`),
    Option.getOrElse(() => ""),
  );
  const guidance = `Conversation ${conversationId} was merged into ${target.id}${named}, so it has no messages of its own any more. Read ${target.id} with GetConversation instead.`;

  return yield* new ConversationMergedError({
    conversationId,
    mergedIntoId: target.id,
    mergedIntoTitle: Option.getOrNull(title),
    url: pipe(
      sameCircle,
      Option.map(({ id, team }) =>
        getConversationPermalink({ origin: appUrl, postId: id, teamSlug: team.slug }),
      ),
      Option.getOrNull,
    ),
    guidance,
    message: guidance,
  });
});
