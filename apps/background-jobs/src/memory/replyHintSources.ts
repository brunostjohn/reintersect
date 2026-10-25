import type { PermalinkTarget, PostReplyHintCitation } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { parsePermalinkHash } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Match, Option, pipe } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const RELATIVE_BASE = "https://hint.invalid";

const parseUrl = Option.liftThrowable((href: string) => new URL(href, RELATIVE_BASE));

const targetMessageId = (target: PermalinkTarget) =>
  Match.value(target).pipe(
    Match.discriminators("kind")({
      chatMessage: ({ messageId }) => Option.some(messageId),
      reply: ({ replyId }) => Option.some(replyId),
      subreply: ({ replyId }) => Option.some(replyId),
    }),
    Match.orElse(() => Option.none<string>()),
  );

const citedMessageLinks = (citations: ReadonlyArray<PostReplyHintCitation>) =>
  Array.filterMap(citations, (citation) =>
    citation.kind === "memory"
      ? pipe(
          Option.fromNullable(citation.permalink),
          Option.flatMap(parseUrl),
          Option.flatMapNullable(({ hash }) => parsePermalinkHash(hash)),
          Option.flatMap(targetMessageId),
          Option.map((messageId) => ({ memoryId: citation.memoryId, messageId })),
        )
      : Option.none(),
  );

export const replyHintSources = Effect.fn("memory.replyHintSources")(function* (
  citations: ReadonlyArray<PostReplyHintCitation>,
) {
  const db = yield* PrismaService;
  const links = citedMessageLinks(citations);

  if (!Array.isNonEmptyArray(links)) return [];

  const existing = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      id: { in: Array.dedupe(Array.map(links, ({ messageId }) => messageId)) },
    },
    select: { id: true },
  });
  const present = HashSet.fromIterable(Array.map(existing, ({ id }) => id));

  return Array.filter(links, ({ messageId }) => HashSet.has(present, messageId));
});
