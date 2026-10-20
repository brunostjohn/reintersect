import type { JSONContent } from "@tiptap/core";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Effect, Option, pipe } from "effect";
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

export const conversationNotFound = (conversationId: string) => {
  const guidance = `Conversation ${conversationId} was not found or is not accessible. Check the ID with SearchReintersect or GetConversations.`;

  return Effect.fail(
    new ConversationNotFoundError({ conversationId, guidance, message: guidance }),
  );
};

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

export const mergedConversation = Effect.fn("ai.ReadConversation.merged")(function* ({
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
  const guidance = `Conversation ${conversationId} was merged into ${target.id}${named}, so it has no messages of its own any more. Read ${target.id} with ReadConversation instead.`;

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
