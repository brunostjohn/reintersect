import type { Prisma, PrismaService } from "@reintersect/database";
import type { IndexedSearchHit } from "#services/reintersectSearch/results";
import type {
  DirectMessagePair,
  DirectMessageReachValue,
  ReintersectDirectMessageSearchResult,
  ReintersectSearchSubject,
} from "#services/reintersectSearch/types";
import { getMessagePermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Tuple } from "effect";
import { personLabel } from "#ai/execute/text";
import { Audience, pairMessageWhere, ToolAudience } from "#ai/tools/audience";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { byId, excerpt } from "#services/reintersectSearch/format";
import { DirectMessageReach } from "#services/reintersectSearch/types";

interface HydrateDirectMessagesOptions {
  readonly hits: ReadonlyArray<IndexedSearchHit>;
  readonly subject: ReintersectSearchSubject;
}

interface DirectMessageScope {
  readonly where: Prisma.MemberChatMessageWhereInput;
  readonly reach: Option.Option<DirectMessageReachValue>;
}

interface DirectMessageScopeOptions {
  readonly audience: Audience;
  readonly reach: Option.Option<DirectMessageReachValue>;
  readonly memberId: string;
}

const noDirectMessages = HashMap.empty<string, ReintersectDirectMessageSearchResult>();

const directMessageScope = ({ audience, reach, memberId }: DirectMessageScopeOptions) => {
  const pairScope = pipe(
    Option.liftPredicate(audience, Audience.$is("Pair")),
    Option.filter(({ memberIds }) => Array.contains(memberIds, memberId)),
    Option.map(
      (pair): DirectMessageScope => ({ where: pairMessageWhere(pair), reach: Option.none() }),
    ),
  );
  const askerScope = pipe(
    reach,
    Option.filter(() => Audience.$is("Circle")(audience)),
    Option.filter(({ askerMemberId }) => askerMemberId === memberId),
    Option.map(
      (asker): DirectMessageScope => ({
        where: { OR: [{ fromMemberId: memberId }, { toMemberId: memberId }] },
        reach: Option.some(asker),
      }),
    ),
  );

  return Option.orElse(pairScope, () => askerScope);
};

interface PairedMessage {
  readonly fromMemberId: string;
  readonly toMemberId: string;
}

export const directMessagePartner = (
  memberId: string,
  { fromMemberId, toMemberId }: PairedMessage,
) => (fromMemberId === memberId ? toMemberId : fromMemberId);

export const directMessagePair = ({
  fromMemberId,
  toMemberId,
}: PairedMessage): DirectMessagePair =>
  fromMemberId <= toMemberId ? [fromMemberId, toMemberId] : [toMemberId, fromMemberId];

export const distinctDirectMessagePairs = (messages: ReadonlyArray<PairedMessage>) =>
  pipe(
    Array.map(messages, directMessagePair),
    Array.dedupeWith((left, right) => left[0] === right[0] && left[1] === right[1]),
  );

export const makeDirectMessageResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrateDirectMessages")(function* ({
    hits,
    subject,
  }: HydrateDirectMessagesOptions) {
    const audience = yield* ToolAudience;
    const reach = yield* Effect.serviceOption(DirectMessageReach);

    const messageHits = Array.filter(hits, (hit) => hit._federation.indexUid === "directMessages");
    const scope = directMessageScope({ audience, reach, memberId: subject.memberId });

    if (Option.isNone(scope) || !Array.isNonEmptyReadonlyArray(messageHits)) {
      return noDirectMessages;
    }

    const messages = yield* db.memberChatMessage.findMany({
      where: {
        ...PUBLISHED_DM,
        id: { in: Array.map(messageHits, ({ id }) => id) },
        kind: "message",
        fromMember: { organizationId: subject.orgId },
        ...scope.value.where,
      },
      select: {
        id: true,
        createdAt: true,
        fromMemberId: true,
        toMemberId: true,
        fromMember: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    });
    const hitsById = byId(messageHits);

    yield* Option.match(scope.value.reach, {
      onNone: () => Effect.void,
      onSome: ({ recordPairs }) => recordPairs(distinctDirectMessagePairs(messages)),
    });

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
            personId: directMessagePartner(subject.memberId, message),
            messageId: message.id,
          }),
        } satisfies ReintersectDirectMessageSearchResult),
      ),
    );
  });
