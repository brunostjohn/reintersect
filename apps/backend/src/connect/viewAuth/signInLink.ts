import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewTarget } from "#connect/viewContext";
import type { ViewerChatPeer } from "./types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_LIVE_PEER_STATUSES, isConnectChatProvider } from "@reintersect/effect/schema";
import { verifyConnectKey } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { READ_ONLY_LINK_CONNECTION_WHERE } from "#connect/link";
import { consumeConnectBudget } from "#connect/rateLimit";
import { rejectInvalidViewKey, viewLinkState } from "#connect/viewContext";
import { DbError } from "#errors/index";

const ENDED_LINK_STATUSES: ReadonlyArray<ReturnType<typeof viewLinkState>["status"]> = [
  "revoked",
  "disconnected",
];

export const SIGN_IN_LINK_PEERS = {
  where: { role: "peer" },
  orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  select: { id: true, kind: true, status: true, disconnectedAt: true, rosterSyncedAt: true },
} satisfies Prisma.TeamConnection$peersArgs;

type SignInLinkPeer = Prisma.TeamConnectionPeerGetPayload<{
  select: (typeof SIGN_IN_LINK_PEERS)["select"];
}>;

export const signInChatPeer = (peers: ReadonlyArray<SignInLinkPeer>) => {
  const chatPeers = Array.filterMap(peers, ({ id, kind, status, rosterSyncedAt }) =>
    Option.map(Option.liftPredicate(kind, isConnectChatProvider), (provider) => ({
      status,
      peer: { id, provider, rosterSyncedAt } satisfies ViewerChatPeer,
    })),
  );

  return pipe(
    Array.findFirst(chatPeers, ({ status }) => Array.contains(CONNECT_LIVE_PEER_STATUSES, status)),
    Option.orElse(() => Array.last(chatPeers)),
    Option.map(({ peer }) => peer),
  );
};

export const viewerSubject = ({ key }: ConnectViewTarget) => `connect-view:${hashSecret(key)}`;

export const CONNECT_VIEW_SIGN_IN_RATE_LIMIT = 300;

const CONNECT_VIEW_SIGN_IN_RATE_WINDOW = Duration.minutes(1);

export interface SignInBudgetOptions extends ConnectViewTarget {
  readonly step: "begin" | "callback";
}

export const consumeSignInBudget = ({ connectionId, key, step }: SignInBudgetOptions) =>
  consumeConnectBudget({
    key: `connect::view-sign-in-${step}::${connectionId}::${hashSecret(key)}`,
    limit: CONNECT_VIEW_SIGN_IN_RATE_LIMIT,
    window: CONNECT_VIEW_SIGN_IN_RATE_WINDOW,
  });

export const loadSignInLink = Effect.fn("connect.viewAuth.loadLink")(function* (
  connectionId: string,
) {
  const db = yield* PrismaService;

  const host = yield* db.teamConnectionPeer
    .findFirst({
      where: { connectionId, role: "host", connection: READ_ONLY_LINK_CONNECTION_WHERE },
      select: {
        status: true,
        disconnectedAt: true,
        team: { select: { orgId: true, org: { select: { name: true, logo: true } } } },
        connection: {
          select: {
            status: true,
            revokedAt: true,
            secret: { select: { linkNonce: true } },
            peers: SIGN_IN_LINK_PEERS,
          },
        },
      },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the read-only link" })));

  yield* Effect.annotateCurrentSpan("connect.connectionId", connectionId);

  return pipe(
    Option.fromNullable(host),
    Option.flatMap((row) =>
      Option.all({
        team: Option.fromNullable(row.team),
        secret: Option.fromNullable(row.connection.secret),
        chatPeer: signInChatPeer(row.connection.peers),
        ended: Option.some(
          Array.contains(
            ENDED_LINK_STATUSES,
            viewLinkState({ connection: row.connection, host: row, peers: row.connection.peers })
              .status,
          ),
        ),
      }),
    ),
    Option.map(({ team, secret, chatPeer, ended }) => ({
      connectionId,
      hostOrganizationId: team.orgId,
      hostWorkspace: team.org,
      linkNonce: secret.linkNonce,
      chatPeer,
      ended,
    })),
  );
});

export type SignInLink = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadSignInLink>>
>;

export const openSignInLink = Effect.fn("connect.viewAuth.openLink")(function* ({
  connectionId,
  key,
}: ConnectViewTarget) {
  const link = Option.filter(yield* loadSignInLink(connectionId), ({ linkNonce }) =>
    verifyConnectKey({ nonce: linkNonce, connectionId, key }),
  );

  if (Option.isNone(link)) return yield* rejectInvalidViewKey(connectionId);

  return link.value;
});
