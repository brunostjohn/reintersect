import type { PrismaService } from "@reintersect/database";
import type { IndexedSearchHit } from "#services/reintersectSearch/results";
import type {
  ReintersectDirectMessageSearchResult,
  ReintersectSearchSubject,
} from "#services/reintersectSearch/types";
import { getMessagePermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Tuple } from "effect";
import { personLabel } from "#ai/execute/text";
import { Audience, pairMessageWhere, ToolAudience } from "#ai/tools/audience";
import { byId, excerpt } from "#services/reintersectSearch/format";

interface HydrateDirectMessagesOptions {
  readonly hits: ReadonlyArray<IndexedSearchHit>;
  readonly subject: ReintersectSearchSubject;
}

const noDirectMessages = HashMap.empty<string, ReintersectDirectMessageSearchResult>();

export const makeDirectMessageResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateDirectMessages")(function* ({
    hits,
    subject,
  }: HydrateDirectMessagesOptions) {
    const audience = yield* ToolAudience;

    const messageHits = Array.filter(hits, (hit) => hit._federation.indexUid === "directMessages");
    const pair = pipe(
      Option.liftPredicate(audience, Audience.$is("Pair")),
      Option.filter(({ memberIds }) => Array.contains(memberIds, subject.memberId)),
    );
    const partnerId = Option.flatMap(pair, ({ memberIds }) =>
      Array.findFirst(memberIds, (memberId) => memberId !== subject.memberId),
    );

    if (
      Option.isNone(pair) ||
      Option.isNone(partnerId) ||
      !Array.isNonEmptyReadonlyArray(messageHits)
    ) {
      return noDirectMessages;
    }

    const messages = yield* db.memberChatMessage.findMany({
      where: {
        id: { in: Array.map(messageHits, ({ id }) => id) },
        kind: "message",
        fromMember: { organizationId: subject.orgId },
        ...pairMessageWhere(pair.value),
      },
      select: {
        id: true,
        createdAt: true,
        fromMember: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    });
    const hitsById = byId(messageHits);

    return HashMap.fromIterable(
      Array.map(messages, (message) =>
        Tuple.make(message.id, {
          kind: "directMessage" as const,
          authorName: personLabel(message.fromMember.user),
          createdAt: message.createdAt,
          excerpt: excerpt(
            pipe(
              HashMap.get(hitsById, message.id),
              Option.flatMapNullable(({ _formatted }) => _formatted?.text),
              Option.getOrUndefined,
            ),
          ),
          id: message.id,
          url: getMessagePermalink({
            origin: appUrl,
            personId: partnerId.value,
            messageId: message.id,
          }),
        } satisfies ReintersectDirectMessageSearchResult),
      ),
    );
  });
