import type {
  ConnectPeerKind,
  ConnectPeerStatus,
  Prisma,
  TeamConnectionStatus,
} from "@reintersect/database/generatedClient";
import type { ViewVisibility } from "./viewVisibility";
import { PrismaService } from "@reintersect/database";
import { ConnectLinkInvalidError } from "@reintersect/effect/errors";
import { CONNECT_CHAT_PEER_KINDS, CONNECT_ENDED_PEER_STATUSES } from "@reintersect/effect/schema";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Duration, Effect, Match, Option, Order } from "effect";
import { DbError } from "#errors/index";
import { verifyReadOnlyKey } from "./link";
import { consumeConnectBudget } from "./rateLimit";
import { connectViewLinks } from "./viewPaths";

export interface ConnectViewTarget {
  readonly connectionId: string;
  readonly key: string;
}

export const CONNECT_VIEW_RATE_LIMIT = 1200;

export const CONNECT_VIEW_OPENED_RATE_LIMIT = 300;

const CONNECT_VIEW_RATE_WINDOW = Duration.minutes(1);

const CONNECT_VIEW_BUDGETS = {
  read: { scope: "view", limit: CONNECT_VIEW_RATE_LIMIT },
  opened: { scope: "view-opened", limit: CONNECT_VIEW_OPENED_RATE_LIMIT },
} as const;

export type ConnectViewBudget = keyof typeof CONNECT_VIEW_BUDGETS;

export interface LoadViewContextOptions extends ConnectViewTarget {
  readonly budget?: ConnectViewBudget;
}

export const consumeViewBudget = ({ connectionId, key, budget = "read" }: LoadViewContextOptions) =>
  consumeConnectBudget({
    key: `connect::${CONNECT_VIEW_BUDGETS[budget].scope}::${connectionId}::${hashSecret(key)}`,
    limit: CONNECT_VIEW_BUDGETS[budget].limit,
    window: CONNECT_VIEW_RATE_WINDOW,
  });

export const CONNECT_VIEW_INVALID_KEY_RATE_LIMIT = 60;

const CONNECT_VIEW_INVALID_KEY_RATE_WINDOW = Duration.minutes(1);

export const VIEW_CONTEXT_CIRCLE_SELECT = {
  id: true,
  name: true,
  emoji: true,
  slug: true,
  description: true,
  image: true,
  imageTransformedAt: true,
  orgId: true,
  org: { select: { name: true, logo: true } },
} satisfies Prisma.TeamSelect;

export const VIEW_LINK_PEERS = {
  where: { role: "peer" },
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: {
    id: true,
    organizationId: true,
    kind: true,
    status: true,
    displayName: true,
    avatarUrl: true,
    disconnectedAt: true,
  },
} satisfies Prisma.TeamConnection$peersArgs;

interface ViewLinkSide {
  readonly status: ConnectPeerStatus;
  readonly disconnectedAt: Date | null;
}

interface ViewLinkPeer extends ViewLinkSide {
  readonly kind: ConnectPeerKind;
}

interface ViewLinkConnection {
  readonly status: TeamConnectionStatus;
  readonly revokedAt: Date | null;
}

export interface ViewLinkStateOptions {
  readonly connection: ViewLinkConnection;
  readonly host: ViewLinkSide;
  readonly peers: ReadonlyArray<ViewLinkPeer>;
}

const hasEnded = ({ status }: ViewLinkSide) => Array.contains(CONNECT_ENDED_PEER_STATUSES, status);

const latestEnd = (sides: ReadonlyArray<ViewLinkSide>) =>
  Array.match(
    Array.filterMap(sides, ({ disconnectedAt }) => Option.fromNullable(disconnectedAt)),
    {
      onEmpty: Option.none<Date>,
      onNonEmpty: (dates) => Option.some(Array.max(dates, Order.Date)),
    },
  );

export const viewLinkState = ({ connection, host, peers }: ViewLinkStateOptions) => {
  const chatPeers = Array.filter(peers, ({ kind }) =>
    Array.contains<string>(CONNECT_CHAT_PEER_KINDS, kind),
  );
  const hostEnded = hasEnded(host);
  const chatEnded = Array.isNonEmptyReadonlyArray(chatPeers) && Array.every(chatPeers, hasEnded);
  const ends = Array.getSomes([
    Option.filter(Option.fromNullable(connection.revokedAt), () => connection.status === "revoked"),
    Option.filter(Option.fromNullable(host.disconnectedAt), () => hostEnded),
    Option.flatMap(
      Option.liftPredicate(chatPeers, () => chatEnded),
      latestEnd,
    ),
  ]);

  return {
    status: Match.value(connection.status).pipe(
      Match.when("revoked", () => "revoked" as const),
      Match.when("paused", () => "paused" as const),
      Match.orElse(() =>
        hostEnded || chatEnded ? ("disconnected" as const) : ("active" as const),
      ),
    ),
    endedAt: Array.match(ends, {
      onEmpty: Option.none<Date>,
      onNonEmpty: (dates) => Option.some(Array.min(dates, Order.Date)),
    }),
  };
};

export const consumeInvalidViewKeyBudget = (connectionId: string) =>
  consumeConnectBudget({
    key: `connect::view-invalid::${connectionId}`,
    limit: CONNECT_VIEW_INVALID_KEY_RATE_LIMIT,
    window: CONNECT_VIEW_INVALID_KEY_RATE_WINDOW,
  });

export const rejectInvalidViewKey = Effect.fn("connect.view.rejectInvalidKey")(function* (
  connectionId: string,
) {
  yield* consumeInvalidViewKeyBudget(connectionId);

  return yield* new ConnectLinkInvalidError();
});

export const loadViewContext = Effect.fn("connect.view.loadContext")(function* ({
  connectionId,
  key,
  budget,
}: LoadViewContextOptions) {
  const db = yield* PrismaService;

  const valid = yield* verifyReadOnlyKey({ connectionId, key });

  if (!valid) return yield* rejectInvalidViewKey(connectionId);

  yield* consumeViewBudget({ connectionId, key, budget });

  const hostPeer = yield* db.teamConnectionPeer
    .findFirst({
      where: { connectionId, role: "host" },
      select: {
        status: true,
        disconnectedAt: true,
        team: { select: VIEW_CONTEXT_CIRCLE_SELECT },
        connection: {
          select: {
            status: true,
            revokedAt: true,
            createdByMemberId: true,
            secret: { select: { linkNonce: true } },
            peers: VIEW_LINK_PEERS,
          },
        },
      },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the shared circle" })));

  const host = yield* Option.fromNullable(hostPeer).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectLinkInvalidError()),
  );
  const { connection } = host;
  const circle = yield* Option.fromNullable(host.team).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectLinkInvalidError()),
  );
  const { linkNonce } = yield* Option.fromNullable(connection.secret).pipe(
    Effect.catchTag("NoSuchElementException", () => new ConnectLinkInvalidError()),
  );

  yield* Effect.annotateCurrentSpan({ "connect.connectionId": connectionId, "team.id": circle.id });

  const { status, endedAt } = viewLinkState({ connection, host, peers: connection.peers });

  return {
    connectionId,
    key,
    links: connectViewLinks({ connectionId, key, linkNonce }),
    circle,
    peers: connection.peers,
    createdByMemberId: connection.createdByMemberId,
    status,
    endedAt,
    visibility: {
      teamId: circle.id,
      until: endedAt,
      publicPostId: Option.none<string>(),
    } satisfies ViewVisibility,
  };
});

export type ViewContext = Effect.Effect.Success<ReturnType<typeof loadViewContext>>;
