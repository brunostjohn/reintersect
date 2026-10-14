import type { Prisma } from "@reintersect/database/generatedClient";
import type { ViewStreamScope } from "./viewVisibility";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { ConnectViewItemNotFoundError } from "@reintersect/effect/errors";
import { Array, Effect, Match, Option } from "effect";
import { DbError } from "#errors/index";
import { VIEW_REPLICA_SELECT } from "./viewChat";
import { viewReactionsArgs } from "./viewReactions";
import { visibleStreamWhere } from "./viewVisibility";
import {
  aroundWindow,
  directionalWindow,
  headWindow,
  type ViewWindowDirection,
  ViewWindowRequest,
} from "./viewWindow";

const viewStreamEntrySelect = (until: Option.Option<Date>) =>
  ({
    id: true,
    kind: true,
    createdAt: true,
    postId: true,
    callId: true,
    call: { select: { postId: true } },
    message: {
      select: {
        id: true,
        content: true,
        createdAt: true,
        saidAt: true,
        editedAt: true,
        postId: true,
        replyToMessageId: true,
        repliesToId: true,
        author: { select: ACTOR_IDENTITY_SELECT },
        reactions: viewReactionsArgs(until),
        connectReplica: { select: VIEW_REPLICA_SELECT },
      },
    },
  }) satisfies Prisma.CircleStreamEntrySelect;

export type ViewStreamEntry = Prisma.CircleStreamEntryGetPayload<{
  select: ReturnType<typeof viewStreamEntrySelect>;
}>;

export type ViewStreamMessage = NonNullable<ViewStreamEntry["message"]>;

interface StreamQuery {
  readonly where: Prisma.CircleStreamEntryWhereInput;
  readonly select: ReturnType<typeof viewStreamEntrySelect>;
}

const streamFailure = () => new DbError({ message: "Failed to load the shared chat" });

interface StreamQueryOptions {
  readonly query: StreamQuery;
  readonly order: Prisma.SortOrder;
  readonly take: number;
}

const queryStream = Effect.fn("connect.view.streamRows")(function* ({
  query,
  order,
  take,
}: StreamQueryOptions) {
  const db = yield* PrismaService;

  return yield* db.circleStreamEntry
    .findMany({ where: query.where, orderBy: { id: order }, take, select: query.select })
    .pipe(Effect.mapError(streamFailure));
});

interface StreamSideOptions {
  readonly query: StreamQuery;
  readonly entryId: string;
  readonly direction: ViewWindowDirection;
  readonly take: number;
}

const streamSide = ({ query, entryId, direction, take }: StreamSideOptions) =>
  Match.value(direction).pipe(
    Match.when("forward", () =>
      queryStream({
        query: { ...query, where: { AND: [query.where, { id: { gt: entryId } }] } },
        order: "asc",
        take,
      }),
    ),
    Match.when("backward", () =>
      queryStream({
        query: { ...query, where: { AND: [query.where, { id: { lt: entryId } }] } },
        order: "desc",
        take,
      }),
    ),
    Match.exhaustive,
  );

export const encodeStreamCursor = ({ id }: ViewStreamEntry) => id;

interface StreamAroundOptions {
  readonly query: StreamQuery;
  readonly id: string;
  readonly limit: number;
}

const streamAround = Effect.fn("connect.view.streamAround")(function* ({
  query,
  id,
  limit,
}: StreamAroundOptions) {
  const db = yield* PrismaService;

  const anchor = yield* db.circleStreamEntry
    .findFirst({
      where: { AND: [query.where, { OR: [{ id }, { messageId: id }] }] },
      select: query.select,
    })
    .pipe(
      Effect.mapError(streamFailure),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new ConnectViewItemNotFoundError({ kind: "reply" })),
      ),
    );

  const [previous, next] = yield* Effect.all(
    [
      streamSide({ query, entryId: anchor.id, direction: "backward", take: limit }),
      streamSide({ query, entryId: anchor.id, direction: "forward", take: limit }),
    ],
    { concurrency: 2 },
  );

  return aroundWindow({ anchor, previous, next, limit });
});

const streamTail = ({ query, limit }: Pick<StreamAroundOptions, "query" | "limit">) =>
  Effect.map(queryStream({ query, order: "desc", take: limit + 1 }), (rows) => ({
    items: Array.reverse(Array.take(rows, limit)),
    hasPrevious: rows.length > limit,
    hasNext: false,
  }));

const streamHead = ({ query, limit }: Pick<StreamAroundOptions, "query" | "limit">) =>
  Effect.map(queryStream({ query, order: "asc", take: limit + 1 }), (rows) =>
    headWindow({ rows, limit }),
  );

export interface LoadStreamWindowOptions {
  readonly scope: ViewStreamScope;
  readonly request: ViewWindowRequest;
  readonly limit: number;
}

export const loadStreamWindow = ({ scope, request, limit }: LoadStreamWindowOptions) => {
  const query = {
    where: visibleStreamWhere(scope),
    select: viewStreamEntrySelect(scope.visibility.until),
  };

  return ViewWindowRequest.$match(request, {
    Head: () =>
      Option.match(scope.conversationId, {
        onNone: () => streamTail({ query, limit }),
        onSome: () => streamHead({ query, limit }),
      }),
    From: ({ cursor, direction }) =>
      Effect.map(streamSide({ query, entryId: cursor, direction, take: limit + 1 }), (rows) =>
        directionalWindow({ rows, limit, direction }),
      ),
    Around: ({ id }) => streamAround({ query, id, limit }),
  });
};
