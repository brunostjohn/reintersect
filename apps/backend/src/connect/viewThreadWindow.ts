import type { Prisma } from "@reintersect/database/generatedClient";
import type { ViewConversationScope } from "./viewVisibility";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { ConnectViewItemNotFoundError } from "@reintersect/effect/errors";
import { Effect, Match, Option } from "effect";
import { DbError } from "#errors/index";
import { VIEW_REACTIONS_ARGS, viewReactionsArgs } from "./viewReactions";
import { VIEW_REPLICA_SELECT } from "./viewSlack";
import { visibleThreadWhere } from "./viewVisibility";
import {
  aroundWindow,
  directionalWindow,
  headWindow,
  type ViewWindowDirection,
  ViewWindowRequest,
} from "./viewWindow";

const VIEW_THREAD_EVENT_SELECT = {
  id: true,
  kind: true,
  sortPath: true,
  decisionId: true,
  sourceCommentId: true,
  callId: true,
  callScheduledFor: true,
  callMirror: { select: { originCallId: true } },
  actor: { select: ACTOR_IDENTITY_SELECT },
  actorMember: { select: { actor: { select: ACTOR_IDENTITY_SELECT } } },
  sourcePost: { select: { id: true, title: true, aiGeneratedTitle: true } },
  reply: {
    select: {
      id: true,
      content: true,
      createdAt: true,
      editedAt: true,
      repliesToId: true,
      author: { select: ACTOR_IDENTITY_SELECT },
      reactions: VIEW_REACTIONS_ARGS,
      connectReplica: { select: VIEW_REPLICA_SELECT },
    },
  },
} satisfies Prisma.TeamMessageBoardPostEventSelect;

export type ViewThreadEvent = Prisma.TeamMessageBoardPostEventGetPayload<{
  select: typeof VIEW_THREAD_EVENT_SELECT;
}>;

const viewThreadEventSelect = (until: Option.Option<Date>) =>
  ({
    ...VIEW_THREAD_EVENT_SELECT,
    reply: {
      select: { ...VIEW_THREAD_EVENT_SELECT.reply.select, reactions: viewReactionsArgs(until) },
    },
  }) satisfies Prisma.TeamMessageBoardPostEventSelect;

interface ThreadQuery {
  readonly where: Prisma.TeamMessageBoardPostEventWhereInput;
  readonly select: ReturnType<typeof viewThreadEventSelect>;
}

const threadFailure = () => new DbError({ message: "Failed to load the shared replies" });

interface ThreadQueryOptions {
  readonly query: ThreadQuery;
  readonly order: Prisma.SortOrder;
  readonly take: number;
}

const queryThread = Effect.fn("connect.view.threadRows")(function* ({
  query,
  order,
  take,
}: ThreadQueryOptions) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostEvent
    .findMany({
      where: query.where,
      orderBy: [{ sortPath: order }, { id: order }],
      take,
      select: query.select,
    })
    .pipe(Effect.mapError(threadFailure));
});

interface ThreadSideOptions {
  readonly query: ThreadQuery;
  readonly sortPath: string;
  readonly direction: ViewWindowDirection;
  readonly take: number;
}

const threadSide = ({ query, sortPath, direction, take }: ThreadSideOptions) =>
  Match.value(direction).pipe(
    Match.when("forward", () =>
      queryThread({
        query: { ...query, where: { ...query.where, sortPath: { gt: sortPath } } },
        order: "asc",
        take,
      }),
    ),
    Match.when("backward", () =>
      queryThread({
        query: { ...query, where: { ...query.where, sortPath: { lt: sortPath } } },
        order: "desc",
        take,
      }),
    ),
    Match.exhaustive,
  );

export const encodeThreadCursor = ({ sortPath }: ViewThreadEvent) => sortPath;

interface ThreadAroundOptions {
  readonly query: ThreadQuery;
  readonly id: string;
  readonly limit: number;
}

const threadAround = Effect.fn("connect.view.threadAround")(function* ({
  query,
  id,
  limit,
}: ThreadAroundOptions) {
  const db = yield* PrismaService;

  const anchor = yield* db.teamMessageBoardPostEvent
    .findFirst({
      where: { ...query.where, AND: [{ OR: [{ id }, { replyId: id }] }] },
      select: query.select,
    })
    .pipe(
      Effect.mapError(threadFailure),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new ConnectViewItemNotFoundError({ kind: "reply" })),
      ),
    );

  const [previous, next] = yield* Effect.all(
    [
      threadSide({ query, sortPath: anchor.sortPath, direction: "backward", take: limit }),
      threadSide({ query, sortPath: anchor.sortPath, direction: "forward", take: limit }),
    ],
    { concurrency: 2 },
  );

  return aroundWindow({ anchor, previous, next, limit });
});

export interface LoadThreadWindowOptions {
  readonly scope: ViewConversationScope;
  readonly request: ViewWindowRequest;
  readonly limit: number;
}

export const loadThreadWindow = ({ scope, request, limit }: LoadThreadWindowOptions) => {
  const query = {
    where: visibleThreadWhere(scope),
    select: viewThreadEventSelect(scope.visibility.until),
  };

  return ViewWindowRequest.$match(request, {
    Head: () =>
      Effect.map(queryThread({ query, order: "asc", take: limit + 1 }), (rows) =>
        headWindow({ rows, limit }),
      ),
    From: ({ cursor, direction }) =>
      Effect.map(threadSide({ query, sortPath: cursor, direction, take: limit + 1 }), (rows) =>
        directionalWindow({ rows, limit, direction }),
      ),
    Around: ({ id }) => threadAround({ query, id, limit }),
  });
};
