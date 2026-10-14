import type { Hit } from "meilisearch";
import type { ImportedMessageSearchResult } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option, Schema } from "effect";
import { matchTokens, pickMatchedField } from "./snippet";
import { resultKey } from "./types";

const IMPORTED_TITLE_MAX_CHARS = 140;

const EPOCH_SECONDS_TO_MS = 1000;

const MeiliImportedMessage = Schema.Struct({
  id: Schema.String,
  provider: Schema.Literal("slack", "discord"),
  sourceChannelName: Schema.String,
  authorName: Schema.optional(Schema.String),
  authorAvatarUrl: Schema.optional(Schema.String),
  text: Schema.String,
  postId: Schema.optional(Schema.String),
  createdAt: Schema.Number,
  circle: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    slug: Schema.String,
    emoji: Schema.optional(Schema.NullOr(Schema.String)),
  }),
});

export const oneLine = (text: string) => {
  const collapsed = text.replace(/\s+/gu, " ").trim();

  return collapsed.length > IMPORTED_TITLE_MAX_CHARS
    ? `${collapsed.slice(0, IMPORTED_TITLE_MAX_CHARS - 1)}…`
    : collapsed;
};

const snippetOf = (hit: Hit) => {
  const matched = pickMatchedField(hit, ["text"]);
  const tokens = matched ? matchTokens(matched.text, matched.matches) : [];

  return tokens.length > 0 ? tokens : undefined;
};

export const toImportedMessage = (hit: Hit) =>
  Schema.decodeUnknownOption(MeiliImportedMessage)(hit).pipe(
    Option.map((message): ImportedMessageSearchResult => {
      const authorName = message.authorName?.trim();

      return {
        key: resultKey("importedMessage", message.id),
        kind: "importedMessage",
        id: message.id,
        provider: message.provider,
        title: oneLine(message.text) || m.palette_row_slack_message_fallback(),
        context: message.circle.name,
        channelName: message.sourceChannelName,
        circleSlug: message.circle.slug,
        circleEmoji: message.circle.emoji ?? null,
        circleName: message.circle.name,
        author: authorName
          ? { kind: "imported", name: authorName, avatarUrl: message.authorAvatarUrl ?? null }
          : null,
        createdAt: message.createdAt * EPOCH_SECONDS_TO_MS,
        postId: message.postId,
        meiliScore: hit._federation?.weightedRankingScore ?? hit._rankingScore,
        snippet: snippetOf(hit),
      };
    }),
  );
