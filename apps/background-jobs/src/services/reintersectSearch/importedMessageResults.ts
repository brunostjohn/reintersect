import type { PrismaService } from "@reintersect/database";
import type { ImportedMessageProvider } from "@reintersect/effect/types";
import type { IndexedSearchHit } from "#services/reintersectSearch/results";
import type {
  ReintersectImportedMessageSearchResult,
  ReintersectSearchCircle,
  ReintersectSearchSubject,
} from "#services/reintersectSearch/types";
import {
  formatMessagePermalinkHash,
  getCirclePermalink,
  getConversationPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Tuple } from "effect";
import { byId, circleContext, excerpt } from "#services/reintersectSearch/format";

interface HydrateImportedMessagesOptions {
  readonly circles: ReadonlyArray<ReintersectSearchCircle>;
  readonly hits: ReadonlyArray<IndexedSearchHit>;
  readonly subject: ReintersectSearchSubject;
}

interface ArchiveUrlOptions {
  readonly provider: ImportedMessageProvider;
  readonly teamSlug: string;
  readonly messageId: string;
}

const archiveUrl = ({ provider, teamSlug, messageId }: ArchiveUrlOptions) =>
  `${getCirclePermalink({ origin: appUrl, teamSlug })}/${provider}${formatMessagePermalinkHash(messageId)}`;

export const makeImportedMessageResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateImportedMessages")(function* ({
    circles,
    hits,
    subject,
  }: HydrateImportedMessagesOptions) {
    const importedHits = Array.filter(
      hits,
      (hit) => hit._federation.indexUid === "importedMessages",
    );

    if (!Array.isNonEmptyReadonlyArray(importedHits)) {
      return HashMap.empty<string, ReintersectImportedMessageSearchResult>();
    }

    const messages = yield* db.chatArchiveMessage.findMany({
      where: {
        id: { in: Array.map(importedHits, ({ id }) => id) },
        organizationId: subject.orgId,
        teamId: { in: Array.map(circles, ({ id }) => id) },
        materializedAt: null,
      },
      select: {
        id: true,
        teamId: true,
        sourceChannelName: true,
        kind: true,
        plainText: true,
        replyCount: true,
        postId: true,
        createdAt: true,
        author: { select: { displayName: true, realName: true } },
        import: { select: { provider: true } },
      },
    });
    const circlesById = byId(circles);
    const hitsById = byId(importedHits);

    return HashMap.fromIterable(
      Array.filterMap(messages, (message) =>
        Option.map(HashMap.get(circlesById, message.teamId), (circle) => {
          const hit = HashMap.get(hitsById, message.id);
          const formatted = Option.flatMapNullable(hit, ({ _formatted }) => _formatted);
          const { provider } = message.import;

          return Tuple.make(message.id, {
            kind: "importedMessage" as const,
            provider,
            authorName: excerpt(message.author?.displayName, message.author?.realName),
            channelName: message.sourceChannelName,
            circle: circleContext(circle),
            ...(message.postId === null ? {} : { conversationId: message.postId }),
            createdAt: message.createdAt,
            excerpt: excerpt(
              pipe(
                formatted,
                Option.flatMapNullable(({ text }) => text),
                Option.getOrUndefined,
              ),
              pipe(
                formatted,
                Option.flatMapNullable(({ threadText }) => threadText),
                Option.getOrUndefined,
              ),
              message.plainText,
            ),
            id: message.id,
            messageKind: message.kind,
            replyCount: message.replyCount,
            url:
              message.postId === null
                ? archiveUrl({ provider, teamSlug: circle.slug, messageId: message.id })
                : getConversationPermalink({
                    origin: appUrl,
                    postId: message.postId,
                    teamSlug: circle.slug,
                  }),
          } satisfies ReintersectImportedMessageSearchResult);
        }),
      ),
    );
  });
