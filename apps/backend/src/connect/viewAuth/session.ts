import type { ConnectViewSession } from "@reintersect/effect/schema";
import type { ConnectViewBudget, ConnectViewTarget } from "#connect/viewContext";
import type { ViewerChatPeer, ViewerIdentity } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  ConnectViewNotOnRosterError,
  ConnectViewSignInRequiredError,
} from "@reintersect/effect/errors";
import { isOnRoster } from "@reintersect/effect/services/connect";
import { constantTimeEquals, mintConnectToken, verifyConnectKey } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Clock, DateTime, Duration, Effect, Option, pipe, String } from "effect";
import { READ_ONLY_LINK_CONNECTION_WHERE } from "#connect/link";
import { consumeViewBudget, rejectInvalidViewKey } from "#connect/viewContext";
import { DbError } from "#errors/index";
import { SIGN_IN_LINK_PEERS, signInChatPeer } from "./signInLink";

export const CONNECT_VIEWER_SESSION_TTL = Duration.days(30);

export const CONNECT_VIEWER_ROSTER_RECHECK = Duration.hours(24);

const BEARER_PREFIX = "Bearer ";

const dbFailure = (message: string) => () => new DbError({ message });

const bearerToken = (authorization: string | undefined) =>
  pipe(
    Option.fromNullable(authorization),
    Option.filter(String.startsWith(BEARER_PREFIX)),
    Option.map((header) => header.slice(BEARER_PREFIX.length).trim()),
    Option.filter(String.isNonEmpty),
  );

export interface CreateViewerSessionOptions {
  readonly connectionId: string;
  readonly linkNonce: string;
  readonly peer: ViewerChatPeer;
  readonly identity: ViewerIdentity;
}

export const createViewerSession = Effect.fn("connect.viewAuth.createSession")(function* ({
  connectionId,
  linkNonce,
  peer,
  identity,
}: CreateViewerSessionOptions) {
  const db = yield* PrismaService;

  const token = mintConnectToken();
  const now = yield* Clock.currentTimeMillis;

  const expiresAt = new Date(now + Duration.toMillis(CONNECT_VIEWER_SESSION_TTL));
  yield* db.connectViewerSession
    .create({
      data: {
        tokenHash: hashSecret(token),
        connectionId,
        peerId: peer.id,
        provider: peer.provider,
        externalUserId: identity.externalUserId,
        displayName: identity.displayName,
        avatarUrl: identity.avatarUrl,
        linkNonceHash: hashSecret(linkNonce),
        checkedAt: new Date(now),
        expiresAt,
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to create the viewer session")));

  return {
    token,
    expiresAt: DateTime.unsafeMake(expiresAt),
    displayName: identity.displayName,
    avatarUrl: identity.avatarUrl,
    provider: peer.provider,
  } satisfies ConnectViewSession;
});

interface RecheckRosterOptions {
  readonly session: {
    readonly id: string;
    readonly peerId: string;
    readonly externalUserId: string;
    readonly displayName: string;
  };
  readonly now: number;
}

const recheckRoster = Effect.fn("connect.viewAuth.recheckRoster")(function* ({
  session,
  now,
}: RecheckRosterOptions) {
  const db = yield* PrismaService;

  const onRoster = yield* isOnRoster({
    peerId: session.peerId,
    externalUserId: session.externalUserId,
  }).pipe(Effect.mapError(dbFailure("Failed to check the channel roster")));

  yield* db.connectViewerSession
    .update({
      where: { id: session.id },
      data: onRoster ? { checkedAt: new Date(now) } : { revokedAt: new Date(now) },
    })
    .pipe(Effect.mapError(dbFailure("Failed to update the viewer session")));

  if (!onRoster)
    return yield* new ConnectViewNotOnRosterError({ displayName: session.displayName });
});

export interface ViewerSessionRequest extends ConnectViewTarget {
  readonly authorization: string | undefined;
  readonly budget?: ConnectViewBudget;
}

export const requireViewerSession = Effect.fn("connect.viewAuth.requireSession")(function* ({
  connectionId,
  key,
  authorization,
  budget,
}: ViewerSessionRequest) {
  const db = yield* PrismaService;

  const link = yield* db.teamConnectionSecret
    .findFirst({
      where: { connectionId, connection: READ_ONLY_LINK_CONNECTION_WHERE },
      select: { linkNonce: true, connection: { select: { peers: SIGN_IN_LINK_PEERS } } },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the read-only link")),
      Effect.map((found) =>
        Option.filter(Option.fromNullable(found), ({ linkNonce }) =>
          verifyConnectKey({ nonce: linkNonce, connectionId, key }),
        ),
      ),
    );

  if (Option.isNone(link)) return yield* rejectInvalidViewKey(connectionId);

  const signInRequired = consumeViewBudget({ connectionId, key, budget }).pipe(
    Effect.zipRight(Effect.fail(new ConnectViewSignInRequiredError())),
  );
  const tokenHash = yield* Option.match(Option.map(bearerToken(authorization), hashSecret), {
    onNone: () => signInRequired,
    onSome: Effect.succeed,
  });
  const session = yield* db.connectViewerSession
    .findUnique({
      where: { tokenHash },
      select: {
        id: true,
        connectionId: true,
        peerId: true,
        externalUserId: true,
        displayName: true,
        linkNonceHash: true,
        checkedAt: true,
        expiresAt: true,
        revokedAt: true,
      },
    })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the viewer session")),
      Effect.flatMap((found) =>
        Option.match(Option.fromNullable(found), {
          onNone: () => signInRequired,
          onSome: Effect.succeed,
        }),
      ),
    );
  const now = yield* Clock.currentTimeMillis;

  const live =
    session.connectionId === connectionId &&
    Option.exists(signInChatPeer(link.value.connection.peers), ({ id }) => id === session.peerId) &&
    constantTimeEquals(session.linkNonceHash, hashSecret(link.value.linkNonce)) &&
    session.revokedAt === null &&
    session.expiresAt.getTime() > now;

  if (!live) return yield* signInRequired;

  yield* Effect.annotateCurrentSpan("connect.viewer_session.id", session.id);
  yield* recheckRoster({ session, now }).pipe(
    Effect.when(
      () => now - session.checkedAt.getTime() >= Duration.toMillis(CONNECT_VIEWER_ROSTER_RECHECK),
    ),
  );
});

export const signOutViewer = Effect.fn("connect.viewAuth.signOut")(function* ({
  connectionId,
  authorization,
}: ViewerSessionRequest) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* Effect.transposeMapOption(bearerToken(authorization), (token) =>
    db.connectViewerSession
      .updateMany({
        where: { tokenHash: hashSecret(token), connectionId, revokedAt: null },
        data: { revokedAt: new Date(now) },
      })
      .pipe(Effect.mapError(dbFailure("Failed to sign the viewer out"))),
  );
});
