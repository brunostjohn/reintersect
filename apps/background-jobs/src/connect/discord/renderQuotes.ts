import type { SlackQuoteResource } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { DiscordDeliveryContext } from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { connectViewQuoteKey } from "@reintersect/effect/schema";
import { discordMessageUrl } from "@reintersect/effect/services";
import {
  decodeQuoteAttrs,
  paragraphNode,
  QuoteConversationSourceSchema,
} from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, HashMap, Option, pipe, Record, Schema } from "effect";
import { linkedText, rewriteNodes } from "#connect/chat/standInNodes";
import { discordMessageChannelId } from "#connect/discord/threads";

export interface DiscordMessageLinksOptions {
  readonly context: DiscordDeliveryContext;
  readonly rowIds: ReadonlyArray<string>;
}

export const loadDiscordMessageLinks = Effect.fn("connect.discord.messageLinks")(function* ({
  context,
  rowIds,
}: DiscordMessageLinksOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(rowIds)) return HashMap.empty<string, string>();

  const sources = yield* db.connectReplica.findMany({
    where: {
      peerId: context.sourcePeer.id,
      OR: [{ postId: { in: [...rowIds] } }, { commentId: { in: [...rowIds] } }],
      object: { retractedAt: null },
    },
    select: { objectId: true, postId: true, commentId: true },
  });
  const targets = yield* db.connectReplica.findMany({
    where: {
      peerId: context.targetPeer.id,
      state: "live",
      chatMessageId: { not: null },
      objectId: { in: Array.map(sources, ({ objectId }) => objectId) },
    },
    select: { objectId: true, chatMessageId: true, chatThreadId: true },
  });

  const byObject = HashMap.fromIterable(
    Array.filterMap(targets, ({ objectId, chatMessageId, chatThreadId }) =>
      Option.map(Option.fromNullable(chatMessageId), (messageId) => {
        const channelId = discordMessageChannelId(context, {
          chatMessageId: messageId,
          chatThreadId,
        });

        return [
          objectId,
          discordMessageUrl({ guildId: context.guildId, channelId, messageId }),
        ] as const;
      }),
    ),
  );

  return HashMap.fromIterable(
    Array.filterMap(sources, ({ objectId, postId, commentId }) =>
      Option.all([
        Option.orElse(Option.fromNullable(postId), () => Option.fromNullable(commentId)),
        HashMap.get(byObject, objectId),
      ]),
    ),
  );
});

const authoredQuoteKey = (node: JSONContent) =>
  pipe(
    Option.liftPredicate(node, ({ type }) => type === "quote"),
    Option.flatMap(({ attrs }) => Either.getRight(decodeQuoteAttrs(attrs))),
    Option.map(({ source }) => source),
    Option.filter(Schema.is(QuoteConversationSourceSchema)),
    Option.map(connectViewQuoteKey),
  );

export interface QuoteAuthorsOptions {
  readonly document: JSONContent;
  readonly quotes: Readonly<Record<string, Pick<SlackQuoteResource, "authorName" | "url">>>;
}

export const withQuoteAuthors = ({ document, quotes }: QuoteAuthorsOptions) =>
  rewriteNodes(document, (node) =>
    Option.map(
      Option.flatMap(authoredQuoteKey(node), (key) => Record.get(quotes, key)),
      ({ authorName, url }) => [
        {
          type: "blockquote",
          content: [paragraphNode([linkedText(authorName, url)]), ...(node.content ?? [])],
        },
      ],
    ),
  );
