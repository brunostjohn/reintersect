import type {
  ReintersectSearchKind,
  SearchReintersectOptions,
} from "#services/reintersectSearch/types";
import { PrismaService } from "@reintersect/database";
import { isCircleAgentReader } from "@reintersect/database/circleAgent";
import { dev } from "@reintersect/effect";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { Audience, readableCircleWhere, ToolAudience } from "#ai/tools/audience";
import { makeSearchAppInstallsLoader } from "#services/reintersectSearch/appObjectResults";
import { buildSearchQueries } from "#services/reintersectSearch/queries";
import {
  decodeIndexedSearchHits,
  makeSearchResultHydrator,
} from "#services/reintersectSearch/results";
import {
  DirectMessageReach,
  InvalidReintersectSearchCursorError,
} from "#services/reintersectSearch/types";

const DEFAULT_SEARCH_KINDS: ReadonlyArray<ReintersectSearchKind> = [
  "conversation",
  "reply",
  "decision",
  "file",
  "circle",
  "person",
  "importedMessage",
  "call",
  "directMessage",
  "appObject",
];
const DEFAULT_SEARCH_LIMIT = 20;

const decodeCursor = (cursor: string | undefined) => {
  const offset = Number(cursor ?? 0);

  return Number.isSafeInteger(offset) && offset >= 0
    ? Effect.succeed(offset)
    : Effect.fail(
        new InvalidReintersectSearchCursorError({
          cursor: cursor ?? "",
          message: "The search cursor is invalid. Use nextCursor from the previous search page.",
        }),
      );
};

export class ReintersectSearch extends Effect.Service<ReintersectSearch>()(
  "@reintersect/background-jobs/ReintersectSearch",
  {
    dependencies: [MeilisearchService.Default, PrismaService.Default],
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const meilisearch = yield* MeilisearchService;

      const hydrateSearchResults = makeSearchResultHydrator(db);
      const loadAppInstalls = makeSearchAppInstallsLoader(db);

      return {
        search: Effect.fn("ai.reintersectSearch.search")(function* ({
          input,
          subject,
        }: SearchReintersectOptions) {
          const audience = yield* ToolAudience;
          const reach = yield* Effect.serviceOption(DirectMessageReach);

          const offset = yield* decodeCursor(input.cursor);
          const pageSize = input.limit ?? DEFAULT_SEARCH_LIMIT;

          const activeCaller = yield* Effect.if(isCircleAgentReader(subject), {
            onTrue: () => Effect.succeed(true),
            onFalse: () =>
              db.member
                .findFirst({
                  where: {
                    id: subject.memberId,
                    deactivated: false,
                    organizationId: subject.orgId,
                    userId: subject.userId,
                  },
                  select: { id: true },
                })
                .pipe(Effect.map((caller) => caller !== null)),
          });

          if (!activeCaller) return { hasMore: false, results: [] };

          const circleWhere = yield* readableCircleWhere(subject);
          const accessibleCircles = yield* db.team.findMany({
            where: circleWhere,
            select: {
              id: true,
              name: true,
              description: true,
              emoji: true,
              slug: true,
            },
          });

          const requestedCircleIds = pipe(
            input.circleIds,
            Option.fromNullable,
            Option.filter(Array.isNonEmptyReadonlyArray),
            Option.map(HashSet.fromIterable),
          );
          const circles = pipe(
            accessibleCircles,
            Array.filter((circle) =>
              pipe(
                requestedCircleIds,
                Option.match({
                  onNone: () => true,
                  onSome: HashSet.has(circle.id),
                }),
              ),
            ),
          );
          const circleIds = pipe(
            circles,
            Array.map(({ id }) => id),
          );
          const askerReach = pipe(
            reach,
            Option.filter(() => input.includeDirectMessages === true),
            Option.filter(() => Audience.$is("Circle")(audience)),
            Option.filter(({ askerMemberId }) => askerMemberId === subject.memberId),
          );
          const kinds = pipe(
            input.kinds,
            Option.fromNullable,
            Option.filter(Array.isNonEmptyReadonlyArray),
            Option.getOrElse(() => DEFAULT_SEARCH_KINDS),
            Array.appendAll(
              Option.match(askerReach, {
                onNone: () => Array.empty<ReintersectSearchKind>(),
                onSome: () => Array.of<ReintersectSearchKind>("directMessage"),
              }),
            ),
            Array.dedupe,
          );
          const appInstalls = yield* Effect.if(Array.contains(kinds, "appObject"), {
            onTrue: () => loadAppInstalls(subject),
            onFalse: () => Effect.succeed([]),
          });
          const queries = buildSearchQueries({
            appInstallIds: Array.map(appInstalls, ({ installId }) => installId),
            circleIds,
            directMessageParticipants: Audience.$match(audience, {
              Caller: () => undefined,
              Circle: () =>
                Option.match(askerReach, {
                  onNone: () => undefined,
                  onSome: ({ askerMemberId }) => [askerMemberId],
                }),
              Pair: ({ memberIds }) =>
                Array.contains(memberIds, subject.memberId) ? memberIds : undefined,
            }),
            keywordOnly: dev,
            kinds,
            memberFiles: Audience.$is("Caller")(audience),
            memberId: subject.memberId,
            orgId: subject.orgId,
            query: input.query,
          });

          if (queries.length === 0) return { hasMore: false, results: [] };

          const response = yield* meilisearch.federatedSearch<Record<string, unknown>>({
            federation: { limit: pageSize + 1, offset },
            queries,
          });
          const hits = yield* decodeIndexedSearchHits(response.hits);
          const hasMore = hits.length > pageSize;
          const results = yield* hydrateSearchResults({
            appInstalls,
            circles,
            hits: hits.slice(0, pageSize),
            subject,
          });

          return {
            results,
            hasMore,
            ...(hasMore && { nextCursor: String(offset + pageSize) }),
          };
        }),
      };
    }),
  },
) {}
