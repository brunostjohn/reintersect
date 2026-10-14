import type { Hit } from "meilisearch";
import type { DirectMessageSearchResult } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option, Schema } from "effect";
import { oneLine } from "./importedMessageHits";
import { matchTokens, pickMatchedField } from "./snippet";
import { resultKey } from "./types";

const EPOCH_SECONDS_TO_MS = 1000;

const MeiliDirectMessage = Schema.Struct({
  id: Schema.String,
  authorMemberId: Schema.String,
  recipientMemberId: Schema.String,
  authorName: Schema.optional(Schema.String),
  text: Schema.String,
  createdAt: Schema.Number,
});

const snippetOf = (hit: Hit) => {
  const matched = pickMatchedField(hit, ["text"]);
  const tokens = matched ? matchTokens(matched.text, matched.matches) : [];

  return tokens.length > 0 ? tokens : undefined;
};

export const toDirectMessage = (hit: Hit, memberId: string | undefined) =>
  Option.all({
    message: Schema.decodeUnknownOption(MeiliDirectMessage)(hit),
    viewerId: Option.fromNullable(memberId),
  }).pipe(
    Option.filter(
      ({ message, viewerId }) =>
        message.authorMemberId === viewerId || message.recipientMemberId === viewerId,
    ),
    Option.map(({ message, viewerId }): DirectMessageSearchResult => {
      const mine = message.authorMemberId === viewerId;

      return {
        key: resultKey("directMessage", message.id),
        kind: "directMessage",
        id: message.id,
        title: oneLine(message.text) || m.palette_row_direct_message_fallback(),
        context: message.authorName?.trim() ?? "",
        partnerId: mine ? message.recipientMemberId : message.authorMemberId,
        mine,
        createdAt: message.createdAt * EPOCH_SECONDS_TO_MS,
        meiliScore: hit._federation?.weightedRankingScore ?? hit._rankingScore,
        snippet: snippetOf(hit),
      };
    }),
  );
