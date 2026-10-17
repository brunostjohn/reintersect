import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { JSONContent } from "@tiptap/core";
import type { CircleSummary, ReplySummary } from "./recentActivityOutput";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option } from "effect";

const SNIPPET_LENGTH = 200;

export const circleSelect = { select: { id: true, name: true, slug: true, emoji: true } } as const;

export const conversationSelect = {
  id: true,
  title: true,
  aiGeneratedTitle: true,
  fromChat: true,
  card: { select: { titleText: true, phase: true } },
  team: circleSelect,
} as const;

export type ConversationRef = ReplySummary["post"];

export interface ConversationRow {
  readonly id: string;
  readonly title: unknown;
  readonly aiGeneratedTitle: string | null;
  readonly fromChat: boolean;
  readonly card: { readonly titleText: string; readonly phase: ConversationPhase } | null;
  readonly team: CircleSummary;
}

export const snippetOf = (text: string) =>
  text.length > SNIPPET_LENGTH ? `${text.slice(0, SNIPPET_LENGTH).trimEnd()}…` : text;

export const whenAny = <A, E, R>(
  ids: ReadonlyArray<string>,
  query: (ids: Array<string>) => Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.if(Array.isNonEmptyReadonlyArray(ids), {
    onTrue: () => query([...ids]),
    onFalse: () => Effect.succeed<ReadonlyArray<A>>([]),
  });

export const conversationRefOf = Effect.fn("ai.GetRecentActivity.conversationRef")(function* (
  post: ConversationRow,
) {
  const cardTitle = Option.fromNullable(post.card).pipe(
    Option.map(({ titleText }) => titleText),
    Option.filter((titleText) => post.fromChat && titleText.length > 0),
  );
  const title = yield* Option.match(cardTitle, {
    onSome: (titleText) => Effect.succeed(titleText),
    onNone: () =>
      conversationTitlePlainText({
        title: post.title as JSONContent,
        aiGeneratedTitle: post.aiGeneratedTitle,
      }),
  });

  return {
    postId: post.id,
    title,
    phase: post.card?.phase ?? null,
    url: getConversationPermalink({ origin: appUrl, postId: post.id, teamSlug: post.team.slug }),
    circle: post.team,
  };
});
