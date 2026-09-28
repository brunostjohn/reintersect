import type { PrismaService } from "@reintersect/database";
import type { IndexedSearchHit } from "#services/reintersectSearch/results";
import type {
  ReintersectSearchCircle,
  ReintersectSearchSubject,
  ReintersectSlackMessageSearchResult,
} from "#services/reintersectSearch/types";
import {
  formatMessagePermalinkHash,
  getCirclePermalink,
  getConversationPermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Tuple } from "effect";
import { byId, circleContext, excerpt } from "#services/reintersectSearch/format";

interface HydrateSlackMessagesOptions {
  readonly circles: ReadonlyArray<ReintersectSearchCircle>;
  readonly hits: ReadonlyArray<IndexedSearchHit>;
  readonly subject: ReintersectSearchSubject;
}

const archiveUrl = (teamSlug: string, messageId: string) =>
  `${getCirclePermalink({ origin: appUrl, teamSlug })}/slack${formatMessagePermalinkHash(messageId)}`;

export const makeSlackMessageResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateSlackMessages")(function* ({
    circles,
    hits,
    subject,
  }: HydrateSlackMessagesOptions) {
    const slackHits = Array.filter(hits, (hit) => hit._federation.indexUid === "slackMessages");

    if (!Array.isNonEmptyReadonlyArray(slackHits)) {
      return HashMap.empty<string, ReintersectSlackMessageSearchResult>();
    }

    const messages = yield* db.slackArchiveMessage.findMany({
      where: {
        id: { in: Array.map(slackHits, ({ id }) => id) },
        organizationId: subject.orgId,
        teamId: { in: Array.map(circles, ({ id }) => id) },
      },
      select: {
        id: true,
        teamId: true,
        slackChannelName: true,
        kind: true,
        plainText: true,
        replyCount: true,
        postId: true,
        createdAt: true,
        author: { select: { displayName: true, realName: true } },
      },
    });
    const circlesById = byId(circles);
    const hitsById = byId(slackHits);

    return HashMap.fromIterable(
      Array.filterMap(messages, (message) =>
        Option.map(HashMap.get(circlesById, message.teamId), (circle) => {
          const hit = HashMap.get(hitsById, message.id);
          const formatted = Option.flatMapNullable(hit, ({ _formatted }) => _formatted);

          return Tuple.make(message.id, {
            kind: "slackMessage" as const,
            authorName: excerpt(message.author?.displayName, message.author?.realName),
            channelName: message.slackChannelName,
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
                ? archiveUrl(circle.slug, message.id)
                : getConversationPermalink({
                    origin: appUrl,
                    postId: message.postId,
                    teamSlug: circle.slug,
                  }),
          } satisfies ReintersectSlackMessageSearchResult);
        }),
      ),
    );
  });
